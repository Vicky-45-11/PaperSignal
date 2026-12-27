"""Study Studio: flashcards, mock exams, Answer Architect, references, Focus Room, Copilot, progress."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import storage
from ..config import get_settings
from ..db import get_db
from ..engine.extract import DocumentRejected, sniff_mime
from ..engine.learning import assemble_mock, concept_mcqs, days_until, extractive_answer, grade_descriptive, sm2
from ..engine.llm import LLMUnavailable, get_llm
from ..engine.retrieval import Doc, hybrid_search, split_passages
from ..engine.sandbox import SandboxError, run_extraction
from ..models import (
    AnswerDraft,
    ExamAttempt,
    ExamPaper,
    Feedback,
    Flashcard,
    FocusSession,
    MasteryRecord,
    MockExam,
    Notification,
    ReferenceDocument,
    RevisionEvent,
    StudyPlan,
    StudyTask,
    Subject,
    UsageRecord,
    User,
)
from ..security import current_user, current_user_optional, limiter
from ..services import get_subject, latest_analysis, question_rows, readiness, recompute_mastery, topics_of

router = APIRouter(prefix="/api", tags=["study"])
now = lambda: datetime.now(timezone.utc)  # noqa: E731


def _aware(dt):
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


# ------------------------------------------------------------------ flashcards
def card_out(c: Flashcard) -> dict:
    return {"id": c.id, "topic_key": c.topic_key, "topic_label": c.topic_label, "front": c.front, "back": c.back, "origin": c.origin,
            "ease": c.ease, "interval_days": c.interval_days, "repetitions": c.repetitions, "lapses": c.lapses, "due_at": c.due_at,
            "suspended": c.suspended, "source_question_id": c.source_question_id}


@router.post("/subjects/{subject_id}/flashcards/generate")
def generate_flashcards(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Cards from the student's own short questions (definitions/recall), answers grounded in uploaded references when available."""
    s = get_subject(db, subject_id, user, write=True)
    av = latest_analysis(db, s.id)
    rows = question_rows(db, av)
    existing = {c.source_question_id for c in db.scalars(select(Flashcard).where(Flashcard.owner_id == user.id, Flashcard.subject_id == s.id))}
    passages = _passages(db, user.id, s.id)
    seen_text, made = set(), 0
    for r in sorted(rows, key=lambda r: -(r["year"] or 0)):
        if (r["marks"] or 0) > 3 or r["id"] in existing or r["text"].lower() in seen_text or not r["topic"]:
            continue
        seen_text.add(r["text"].lower())
        back = ""
        if passages:
            hits = hybrid_search(r["text"], passages, k=1)
            if hits and hits[0][2]["bm25"] > 1.5:
                d = hits[0][0]
                back = f"{d.text[:400]} — {d.meta['title']}, p.{d.meta['page']}"
        db.add(Flashcard(owner_id=user.id, subject_id=s.id, topic_key=r["topic"], topic_label=r["topic_label"], front=r["text"], back=back,
                         source_question_id=r["id"], origin="generated"))
        made += 1
    db.commit()
    return {"created": made, "note": None if passages else "Upload reference notes to auto-fill answers; otherwise write the back of each card yourself."}


class CardIn(BaseModel):
    front: str = Field(min_length=2, max_length=2000)
    back: str = Field(default="", max_length=4000)
    topic_key: str | None = None


@router.post("/subjects/{subject_id}/flashcards", status_code=201)
def create_card(subject_id: str, body: CardIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    label = None
    av = latest_analysis(db, s.id, required=False)
    if av and body.topic_key:
        label = next((t.label for t in topics_of(db, av) if t.key == body.topic_key), None)
    c = Flashcard(owner_id=user.id, subject_id=s.id, front=body.front, back=body.back, topic_key=body.topic_key, topic_label=label, origin="manual")
    db.add(c)
    db.commit()
    return card_out(c)


@router.get("/subjects/{subject_id}/flashcards")
def list_cards(subject_id: str, due: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    q = select(Flashcard).where(Flashcard.owner_id == user.id, Flashcard.subject_id == s.id)
    if due:
        q = q.where(Flashcard.due_at <= now(), Flashcard.suspended.is_(False))
    cards = db.scalars(q.order_by(Flashcard.due_at)).all()
    return {"cards": [card_out(c) for c in cards], "due": sum(1 for c in cards if _aware(c.due_at) <= now() and not c.suspended),
            "total": len(cards)}


class CardPatch(BaseModel):
    front: str | None = Field(default=None, max_length=2000)
    back: str | None = Field(default=None, max_length=4000)
    suspended: bool | None = None


def _card(db, cid, user) -> Flashcard:
    c = db.get(Flashcard, cid)
    if not c or c.owner_id != user.id:
        raise HTTPException(404, "Card not found.")
    return c


@router.patch("/flashcards/{card_id}")
def patch_card(card_id: str, body: CardPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _card(db, card_id, user)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(c, k, v)
    db.commit()
    return card_out(c)


@router.delete("/flashcards/{card_id}")
def delete_card(card_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(_card(db, card_id, user))
    db.commit()
    return {"deleted": True}


class ReviewIn(BaseModel):
    grade: int = Field(ge=0, le=5)
    confidence: int | None = Field(default=None, ge=1, le=5)


@router.post("/flashcards/{card_id}/review")
def review_card(card_id: str, body: ReviewIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _card(db, card_id, user)
    s = db.get(Subject, c.subject_id)
    before = c.interval_days
    c.ease, c.interval_days, c.repetitions, lapse = sm2(c.ease, c.interval_days, c.repetitions, body.grade, days_until(s.exam_date))
    if lapse:
        c.lapses += 1
    c.due_at = now() + timedelta(days=c.interval_days)
    db.add(RevisionEvent(owner_id=user.id, flashcard_id=c.id, grade=body.grade, confidence=body.confidence, interval_before=before,
                         interval_after=c.interval_days))
    mastery = recompute_mastery(db, user.id, c.subject_id, c.topic_key) if c.topic_key else None
    db.commit()
    return {**card_out(c), "topic_mastery": mastery}


# ------------------------------------------------------------------ mock exams
class MockIn(BaseModel):
    kind: str = Field(default="full", pattern="^(full|unit|topic|weak|mcq|mixed)$")
    topics: list[str] = []
    units: list[int] = []
    mcq_count: int = Field(default=0, ge=0, le=40)
    duration_minutes: int | None = Field(default=None, ge=5, le=240)
    seed: int | None = None


@router.post("/subjects/{subject_id}/mock-exams", status_code=201)
def create_mock(subject_id: str, body: MockIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    av = latest_analysis(db, s.id)
    ts = topics_of(db, av)
    rows = question_rows(db, av)
    unit_of = {t.key: t.unit_position for t in ts}
    current = {t.key for t in ts if not any("Not in the latest official syllabus" in n for n in (t.score or {}).get("notes", []))}
    rows = [r for r in rows if r["topic"] in current]
    topics = set(body.topics) or None
    if body.kind == "weak":
        mastery = {m.topic_key: m.mastery for m in db.scalars(select(MasteryRecord).where(MasteryRecord.owner_id == user.id, MasteryRecord.subject_id == s.id))}
        ranked = sorted(current, key=lambda k: mastery.get(k, 0))
        topics = set(ranked[: max(4, len(ranked) // 3)])
    seed = body.seed if body.seed is not None else int(now().timestamp())
    items = []
    if body.kind != "mcq":
        sc = 10 if body.kind in ("full", "mixed") else 5
        lc = 5 if body.kind in ("full", "mixed") else 2
        items = assemble_mock(rows, unit_of, "full" if body.kind == "full" else "partial", topics, set(body.units) or None, seed, sc, lc)
    mcqs = []
    if body.kind in ("mcq", "mixed") or body.mcq_count:
        pool = [{"key": t.key, "name": t.label, "keywords": t.keywords} for t in ts if t.key in current and (not topics or t.key in topics)]
        mcqs = concept_mcqs(pool or [{"key": t.key, "name": t.label, "keywords": t.keywords} for t in ts], body.mcq_count or 10, seed)
    for i, m in enumerate(mcqs):
        items.append({"number": f"M{i + 1}", "section": "MCQ", "marks": 1, "type": "mcq", "alternatives": [{"text": m["text"], "topic": m["topic"],
                      "options": m["options"], "_answer": m["answer"]}]})
    if not items:
        raise HTTPException(409, "Not enough historical questions match these filters to build a practice paper.")
    total = sum(i["marks"] for i in items)
    duration = body.duration_minutes or max(15, int(total * 1.8))
    m = MockExam(owner_id=user.id, subject_id=s.id, title=f"Practice paper — {body.kind.replace('_', ' ')}", kind=body.kind,
                 duration_minutes=duration, total_marks=total, spec=body.model_dump() | {"seed": seed}, items=items)
    db.add(m)
    db.commit()
    return mock_out(m)


def mock_out(m: MockExam, reveal: bool = False) -> dict:
    items = []
    for it in m.items:
        alts = []
        for a in it["alternatives"]:
            a = dict(a)
            if not reveal:
                a.pop("_answer", None)
            alts.append(a)
        items.append({**it, "alternatives": alts})
    return {"id": m.id, "subject_id": m.subject_id, "title": m.title, "kind": m.kind, "duration_minutes": m.duration_minutes,
            "total_marks": m.total_marks, "items": items, "created_at": m.created_at,
            "label": "Practice paper assembled from your historical questions and concept MCQs. It is not a prediction of your exam."}


@router.get("/subjects/{subject_id}/mock-exams")
def list_mocks(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    mocks = db.scalars(select(MockExam).where(MockExam.owner_id == user.id, MockExam.subject_id == s.id).order_by(MockExam.created_at.desc())).all()
    attempts = db.scalars(select(ExamAttempt).where(ExamAttempt.owner_id == user.id, ExamAttempt.mock_exam_id.in_([m.id for m in mocks] or [""]))).all()
    by = defaultdict(list)
    for a in attempts:
        by[a.mock_exam_id].append({"id": a.id, "status": a.status, "score": a.score, "submitted_at": a.submitted_at})
    return [{"id": m.id, "title": m.title, "kind": m.kind, "total_marks": m.total_marks, "duration_minutes": m.duration_minutes,
             "created_at": m.created_at, "attempts": by[m.id]} for m in mocks]


def _mock(db, mid, user) -> MockExam:
    m = db.get(MockExam, mid)
    if not m or m.owner_id != user.id:
        raise HTTPException(404, "Practice paper not found.")
    return m


@router.get("/mock-exams/{mock_id}")
def get_mock(mock_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return mock_out(_mock(db, mock_id, user))


@router.get("/mock-exams/{mock_id}/print", response_class=__import__("fastapi").responses.HTMLResponse)
def print_mock(mock_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    import html as h

    m = _mock(db, mock_id, user)
    body = []
    sec = None
    for it in m.items:
        if it["section"] != sec:
            sec = it["section"]
            body.append(f"<h3>{'PART ' + sec if sec != 'MCQ' else 'Multiple choice'}</h3>")
        alts = it["alternatives"]
        if it.get("either_or"):
            body.append(f"<p><b>{it['number']}.</b> (a) {h.escape(alts[0]['text'])} <span>({it['marks']})</span></p><p class=or>Or</p>"
                        f"<p>&nbsp;&nbsp;&nbsp;(b) {h.escape(alts[1]['text'])} <span>({it['marks']})</span></p>")
        elif it["type"] == "mcq":
            opts = "".join(f"<li>{h.escape(o)}</li>" for o in alts[0]["options"])
            body.append(f"<p><b>{it['number']}.</b> {h.escape(alts[0]['text'])}</p><ol type=a>{opts}</ol>")
        else:
            body.append(f"<p><b>{it['number']}.</b> {h.escape(alts[0]['text'])} <span>({it['marks']})</span></p>")
    return f"""<!doctype html><meta charset=utf-8><title>{h.escape(m.title)}</title><meta name=robots content=noindex>
<style>body{{font:15px/1.55 Georgia,serif;max-width:760px;margin:40px auto;color:#141916}}span{{float:right;font-family:monospace}}.or{{text-align:center;font-style:italic}}
h1{{font-weight:400}}small{{font-family:monospace;color:#555}}</style><small>PaperSignal practice paper · not a prediction of your exam</small>
<h1>{h.escape(m.title)}</h1><p>Time: {m.duration_minutes} minutes · Maximum: {m.total_marks:g} marks</p>{''.join(body)}"""


@router.post("/mock-exams/{mock_id}/attempts", status_code=201)
def start_attempt(mock_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = _mock(db, mock_id, user)
    open_ = db.scalar(select(ExamAttempt).where(ExamAttempt.mock_exam_id == m.id, ExamAttempt.owner_id == user.id, ExamAttempt.status == "in_progress"))
    a = open_ or ExamAttempt(owner_id=user.id, mock_exam_id=m.id)
    if not open_:
        db.add(a)
        db.commit()
    return attempt_out(a, m)


def attempt_out(a: ExamAttempt, m: MockExam) -> dict:
    return {"id": a.id, "mock_exam": mock_out(m, reveal=a.status == "submitted"), "status": a.status, "started_at": a.started_at,
            "submitted_at": a.submitted_at, "elapsed_seconds": a.elapsed_seconds, "answers": a.answers, "flagged": a.flagged,
            "grading": a.grading, "score": a.score}


def _attempt(db, aid, user) -> tuple[ExamAttempt, MockExam]:
    a = db.get(ExamAttempt, aid)
    if not a or a.owner_id != user.id:
        raise HTTPException(404, "Attempt not found.")
    return a, db.get(MockExam, a.mock_exam_id)


@router.get("/attempts/{attempt_id}")
def get_attempt(attempt_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a, m = _attempt(db, attempt_id, user)
    return attempt_out(a, m)


class AutosaveIn(BaseModel):
    answers: dict[str, dict] = {}
    flagged: list[str] = []
    elapsed_seconds: int = Field(ge=0, le=6 * 3600)


@router.patch("/attempts/{attempt_id}")
def autosave(attempt_id: str, body: AutosaveIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a, m = _attempt(db, attempt_id, user)
    if a.status != "in_progress":
        raise HTTPException(409, "This attempt has already been submitted.")
    for k, v in body.answers.items():
        if len(str(v)) > 20_000:
            raise HTTPException(413, "Answer is too long.")
    a.answers = body.answers
    a.flagged = body.flagged
    a.elapsed_seconds = body.elapsed_seconds
    db.commit()
    return {"saved_at": now(), "elapsed_seconds": a.elapsed_seconds}


@router.post("/attempts/{attempt_id}/submit")
def submit(attempt_id: str, body: AutosaveIn | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a, m = _attempt(db, attempt_id, user)
    if a.status == "submitted":
        return attempt_out(a, m)
    if body:
        a.answers, a.flagged, a.elapsed_seconds = body.answers, body.flagged, body.elapsed_seconds
    av = latest_analysis(db, m.subject_id, required=False)
    kw = {t.key: t.keywords for t in topics_of(db, av)} if av else {}
    graded, got, total, by_topic = [], 0.0, 0.0, defaultdict(lambda: [0.0, 0.0])
    for it in m.items:
        ans = a.answers.get(it["number"], {})
        total += it["marks"]
        if it["type"] == "mcq":
            alt = it["alternatives"][0]
            ok = ans.get("choice") == alt["_answer"]
            score = it["marks"] if ok else 0
            graded.append({"number": it["number"], "type": "mcq", "awarded": score, "max": it["marks"], "correct": ok,
                           "correct_option": alt["options"][alt["_answer"]], "topic": alt["topic"]})
        else:
            idx = int(ans.get("alternative", 0)) if len(it["alternatives"]) > 1 else 0
            alt = it["alternatives"][min(idx, len(it["alternatives"]) - 1)]
            text = (ans.get("text") or "").strip()
            if text:
                g = grade_descriptive(text, alt["text"], alt.get("intent"), it["marks"], kw.get(alt["topic"], []))
            else:
                g = {"awarded": 0, "max": it["marks"], "deductions": ["Not attempted."], "advisory": True, "rubric": None}
            score = g["awarded"]
            graded.append({"number": it["number"], "type": "descriptive", "topic": alt["topic"], "question_id": alt.get("question_id"), **g})
        got += score
        by_topic[graded[-1]["topic"]][0] += score
        by_topic[graded[-1]["topic"]][1] += it["marks"]
    a.grading = {"items": graded, "max": total, "by_topic": {k: {"awarded": v[0], "max": v[1]} for k, v in by_topic.items()},
                 "note": "MCQs are graded exactly. Descriptive answers receive advisory rubric feedback, not an examiner's mark."}
    a.score = got
    a.status = "submitted"
    a.submitted_at = now()
    # mistakes become flashcards (incorrect-answer revision)
    for g in graded:
        if g["max"] and g["awarded"] / g["max"] < 0.5:
            it = next(i for i in m.items if i["number"] == g["number"])
            front = it["alternatives"][0]["text"]
            if not db.scalar(select(Flashcard).where(Flashcard.owner_id == user.id, Flashcard.subject_id == m.subject_id, Flashcard.front == front)):
                db.add(Flashcard(owner_id=user.id, subject_id=m.subject_id, topic_key=g["topic"], front=front,
                                 back=g.get("correct_option", "") if g["type"] == "mcq" else "", origin="mistake"))
    db.flush()
    for k in by_topic:
        if k:
            recompute_mastery(db, user.id, m.subject_id, k)
    db.commit()
    return attempt_out(a, m)


@router.get("/subjects/{subject_id}/mistakes")
def mistakes(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    attempts = db.scalars(select(ExamAttempt).join(MockExam, MockExam.id == ExamAttempt.mock_exam_id).where(
        ExamAttempt.owner_id == user.id, MockExam.subject_id == s.id, ExamAttempt.status == "submitted").order_by(ExamAttempt.submitted_at.desc())).all()
    out = []
    for a in attempts:
        for g in (a.grading or {}).get("items", []):
            if g["max"] and g["awarded"] / g["max"] < 0.5:
                out.append({"attempt_id": a.id, "at": a.submitted_at, **{k: g.get(k) for k in ("number", "topic", "awarded", "max", "deductions", "type")}})
    return out


# ------------------------------------------------------------------ references + Answer Architect
def _passages(db, user_id, subject_id) -> list[Doc]:
    docs = []
    for r in db.scalars(select(ReferenceDocument).where(ReferenceDocument.owner_id == user_id, ReferenceDocument.subject_id == subject_id)):
        for i, p in enumerate(r.passages):
            docs.append(Doc(f"{r.id}:{i}", p["text"], "passage", {"title": r.filename, "page": p["page"], "reference_id": r.id}))
    return docs


@router.post("/subjects/{subject_id}/references", status_code=201)
async def upload_reference(subject_id: str, file: UploadFile = File(...), user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    st = get_settings()
    data = await file.read(st.max_upload_mb * 1024 * 1024 + 1)
    if len(data) > st.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File is larger than {st.max_upload_mb} MB.")
    try:
        sniff_mime(data, file.filename or "")
        ex = run_extraction(data, file.filename or "reference", st.max_pages_per_document * 3, st.ocr_enabled, st.ocr_language)
    except (DocumentRejected, SandboxError) as exc:
        raise HTTPException(400, str(exc)) from exc
    passages = split_passages(ex["pages"])
    if not passages:
        raise HTTPException(400, "No readable text was found in this document.")
    name = re.sub(r"[^\w.\- ()]+", "_", file.filename or "reference")[:200]
    r = ReferenceDocument(owner_id=user.id, subject_id=s.id, filename=name, checksum=storage.checksum(data),
                          storage_key=storage.put(user.id, data, ".ref"), passages=passages)
    db.add(r)
    db.commit()
    return {"id": r.id, "filename": r.filename, "passages": len(passages)}


@router.get("/subjects/{subject_id}/references")
def list_references(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    return [{"id": r.id, "filename": r.filename, "passages": len(r.passages), "created_at": r.created_at}
            for r in db.scalars(select(ReferenceDocument).where(ReferenceDocument.owner_id == user.id, ReferenceDocument.subject_id == s.id))]


@router.delete("/references/{ref_id}")
def delete_reference(ref_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    r = db.get(ReferenceDocument, ref_id)
    if not r or r.owner_id != user.id:
        raise HTTPException(404, "Reference not found.")
    storage.delete(r.storage_key)
    db.delete(r)
    db.commit()
    return {"deleted": True}


class AnswerIn(BaseModel):
    question_id: str | None = None
    prompt: str | None = Field(default=None, max_length=2000)
    marks: int = Field(default=13, ge=1, le=20)
    mode: str = Field(default="exam", pattern="^(concise|detailed|exam|quick_revision|diagram)$")


MODE_TEXT = {"concise": "Write a concise answer.", "detailed": "Write a detailed answer.",
             "exam": "Write an examination-ready answer with clear headings sized to the marks.",
             "quick_revision": "Write a quick-revision bullet summary.", "diagram": "Focus on describing a labelled diagram, as structured Mermaid or a component list."}


@router.post("/subjects/{subject_id}/answers", status_code=201)
def architect(subject_id: str, body: AnswerIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    st = get_settings()
    av = latest_analysis(db, s.id, required=False)
    prompt, topic_kw = body.prompt, []
    if body.question_id:
        rows = {r["id"]: r for r in question_rows(db, av)} if av else {}
        r = rows.get(body.question_id)
        if not r:
            raise HTTPException(404, "Question not found in the latest analysis.")
        prompt = r["text"]
        topic_kw = next((t.keywords for t in topics_of(db, av) if t.key == r["topic"]), [])
    if not prompt:
        raise HTTPException(400, "Choose a question or type one.")
    passages = _passages(db, user.id, s.id)
    hits = hybrid_search(prompt + " " + " ".join(topic_kw[:4]), passages, k=8) if passages else []
    sources = [{"title": f"{h[0].meta['title']} p.{h[0].meta['page']}", "text": h[0].text, "reference_id": h[0].meta["reference_id"],
                "page": h[0].meta["page"]} for h in hits]
    citations = [{"id": f"S{i + 1}", "title": src["title"], "page": src["page"], "reference_id": src["reference_id"], "excerpt": src["text"][:240]}
                 for i, src in enumerate(sources)]
    generator, content, notice = "extractive-v1", None, None
    llm = None
    try:
        llm = get_llm(st)
    except LLMUnavailable as exc:
        notice = f"AI writing unavailable ({exc}); showing an extractive outline."
    used = db.scalar(select(func.coalesce(func.sum(UsageRecord.quantity), 0)).where(UsageRecord.owner_id == user.id, UsageRecord.kind == "llm_tokens",
                                                                                 UsageRecord.created_at >= now() - timedelta(days=30))) or 0
    if llm and sources and used < st.llm_monthly_token_budget and limiter.check(f"llm:{user.id}", 10):
        from ..engine.learning import template_for

        try:
            res = llm.generate(f"Question ({body.marks} marks): {prompt}\n{MODE_TEXT[body.mode]} Use these sections where relevant: "
                               f"{', '.join(template_for(body.marks))}. Include revision keywords and common mistakes at the end.", sources)
            content, generator = res.text, f"llm:{res.model}"
            db.add(UsageRecord(owner_id=user.id, kind="llm_tokens", quantity=res.input_tokens + res.output_tokens, detail={"feature": "answer"}))
        except LLMUnavailable as exc:
            notice = f"AI writing failed ({exc}); showing an extractive outline instead."
    elif llm and not sources:
        notice = "Upload authorised reference material to get a grounded answer. PaperSignal does not write answers without sources."
    if content is None:
        ex = extractive_answer(prompt, body.marks, body.mode, [{"text": src["text"]} for src in sources], topic_kw)
        content = "\n\n".join(f"## {sec['heading']}\n" + "\n".join(f"- {ln}" for ln in sec["lines"]) for sec in ex["sections"])
        content += "\n\n## Revision keywords\n" + ", ".join(ex["revision_keywords"])
        notice = notice or ex["coverage_note"]
    d = AnswerDraft(owner_id=user.id, subject_id=s.id, question_id=body.question_id, prompt=prompt, marks=body.marks, mode=body.mode,
                    content=content, citations=citations, generator=generator)
    db.add(d)
    db.commit()
    return {**answer_out(d), "notice": notice}


def answer_out(d: AnswerDraft) -> dict:
    return {"id": d.id, "prompt": d.prompt, "marks": d.marks, "mode": d.mode, "content": d.content, "citations": d.citations,
            "generator": d.generator, "question_id": d.question_id, "created_at": d.created_at, "updated_at": d.updated_at}


class AnswerEdit(BaseModel):
    content: str = Field(max_length=50_000)


@router.put("/answers/{answer_id}")
def edit_answer(answer_id: str, body: AnswerEdit, user: User = Depends(current_user), db: Session = Depends(get_db)):
    d = db.get(AnswerDraft, answer_id)
    if not d or d.owner_id != user.id:
        raise HTTPException(404, "Answer not found.")
    d.content = body.content
    db.commit()
    return answer_out(d)


@router.get("/subjects/{subject_id}/answers")
def list_answers(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    return [answer_out(d) for d in db.scalars(select(AnswerDraft).where(AnswerDraft.owner_id == user.id, AnswerDraft.subject_id == s.id).order_by(AnswerDraft.created_at.desc()))]


# ------------------------------------------------------------------ focus room
class FocusIn(BaseModel):
    subject_id: str | None = None
    task_id: str | None = None
    topic_key: str | None = None
    planned_minutes: int = Field(default=25, ge=5, le=180)


@router.post("/focus", status_code=201)
def start_focus(body: FocusIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.subject_id:
        get_subject(db, body.subject_id, user, write=True)
    f = FocusSession(owner_id=user.id, **body.model_dump())
    db.add(f)
    db.commit()
    return {"id": f.id, "planned_minutes": f.planned_minutes}


class FocusPatch(BaseModel):
    notes: str | None = Field(default=None, max_length=20_000)
    actual_minutes: int | None = Field(default=None, ge=0, le=600)
    completed: bool | None = None


@router.patch("/focus/{focus_id}")
def patch_focus(focus_id: str, body: FocusPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    f = db.get(FocusSession, focus_id)
    if not f or f.owner_id != user.id:
        raise HTTPException(404, "Session not found.")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(f, k, v)
    if body.completed and f.task_id:
        t = db.get(StudyTask, f.task_id)
        if t and t.owner_id == user.id:
            t.status = "done"
            t.completed_at = now()
            if t.topic_key and f.subject_id:
                recompute_mastery(db, user.id, f.subject_id, t.topic_key)
    db.commit()
    return {"id": f.id, "completed": f.completed, "actual_minutes": f.actual_minutes}


@router.get("/focus")
def list_focus(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [{"id": f.id, "subject_id": f.subject_id, "topic_key": f.topic_key, "planned_minutes": f.planned_minutes, "actual_minutes": f.actual_minutes,
             "completed": f.completed, "notes": f.notes, "created_at": f.created_at}
            for f in db.scalars(select(FocusSession).where(FocusSession.owner_id == user.id).order_by(FocusSession.created_at.desc()).limit(50))]


# ------------------------------------------------------------------ Signal Copilot
class CopilotIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    topic: str | None = None


@router.post("/subjects/{subject_id}/copilot")
def copilot(subject_id: str, body: CopilotIn, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    """Context-aware assistant. Deterministic tools answer structured requests from the analysis;
    retrieval answers open questions with citations. Facts and suggestions are labelled separately.
    Actions that change data are only *proposed* and require explicit confirmation."""
    s = get_subject(db, subject_id, user)
    key = f"copilot:{user.id if user else 'anon'}"
    if not limiter.check(key, 30):
        raise HTTPException(429, "Too many questions in a minute. Try again shortly.")
    av = latest_analysis(db, s.id)
    ts = {t.key: t for t in topics_of(db, av)}
    rows = question_rows(db, av)
    msg = body.message.strip()
    low = msg.lower()
    blocks: list[dict] = []
    actions: list[dict] = []

    def find_topic(text: str):
        if body.topic and body.topic in ts and not re.search(r"\b(unit|compare)\b", text):
            return ts[body.topic]
        best, score = None, 0
        for t in ts.values():
            cands = [t.label.lower()] + [k.lower() for k in t.keywords]
            sc = max((len(c) for c in cands if c and re.search(rf"\b{re.escape(c)}\b", text)), default=0)
            if sc > score:
                best, score = t, sc
        return best

    topic = find_topic(low)
    marks_m = re.search(r"(\d{1,2})\s*-?\s*marks?", low)
    unit_m = re.findall(r"unit\s*([ivx]+|\d)", low)

    def roman(x):
        return {"i": 1, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6}.get(x, int(x) if x.isdigit() else 0)

    if re.search(r"\bwhy\b.*\b(rank|high|priorit|score)", low) and topic:
        sc = topic.score or {}
        comps = sc.get("components", {})
        parts = [f"{k.replace('_', ' ')}: {v['contribution']:.1f} pts ({v['explanation']})" for k, v in sorted(comps.items(), key=lambda x: -x[1]["contribution"]) if v.get("effective_weight")]
        blocks.append({"kind": "fact", "text": f"{topic.label} has a Signal Score of {sc.get('score', 0):.0f} (rank {sc.get('rank')}). Breakdown: " + "; ".join(parts) + ".",
                       "citations": [{"type": "analysis", "label": f"Analysis v{av.version}", "link": f"/app/topics/{topic.key}"}]})
        blocks.append({"kind": "fact", "text": sc.get("evidence_text", "")})
        for n in sc.get("notes", []):
            blocks.append({"kind": "fact", "text": n})
        blocks.append({"kind": "note", "text": "The Signal Score is a heuristic priority index, not a probability of appearing."})
    elif re.search(r"\b(show|list|find|every|all)\b", low) and (topic or marks_m) and "similar" not in low:
        sel = [r for r in rows if (not topic or any(t["key"] == topic.key for t in r["topics"])) and (not marks_m or (r["marks"] or 0) == float(marks_m.group(1)))]
        blocks.append({"kind": "fact", "text": f"Found {len(sel)} historical question(s)" + (f" on {topic.label}" if topic else "") + (f" worth {marks_m.group(1)} marks" if marks_m else "") + ".",
                       "questions": [{"id": r["id"], "text": r["text"], "marks": r["marks"], "paper": r["paper_label"], "page": r["page_number"], "number": r["number"]} for r in sel[:25]]})
    elif "compare" in low and len(unit_m) >= 2:
        us = [roman(u) for u in unit_m[:2]]
        lines = []
        for u in us:
            uts = [t for t in ts.values() if t.unit_position == u]
            share = sum((t.stats or {}).get("marks_share", 0) for t in uts)
            top = sorted(uts, key=lambda t: -(t.score or {}).get("score", 0))[:3]
            lines.append(f"Unit {u}: {share * 100:.1f}% of historical marks across {len(uts)} topics; highest priority: " + ", ".join(f"{t.label} ({(t.score or {}).get('score', 0):.0f})" for t in top))
        blocks.append({"kind": "fact", "text": " | ".join(lines), "citations": [{"type": "analysis", "label": f"Analysis v{av.version}", "link": "/app/observatory"}]})
    elif "similar" in low and (topic or rows):
        ret = hybrid_search(msg, [Doc(r["id"], r["text"], "question", r) for r in rows], k=8)
        blocks.append({"kind": "fact", "text": "Questions testing similar concepts (by hybrid keyword + embedding search):",
                       "questions": [{"id": d.id, "text": d.text, "marks": d.meta["marks"], "paper": d.meta["paper_label"], "score": sc} for d, sc, _ in ret]})
    elif re.search(r"\b(\d+|one|two|three|five|seven)[- ]day\b", low) and re.search(r"\b(plan|strategy|revision|schedule)\b", low):
        n = {"one": 1, "two": 2, "three": 3, "five": 5, "seven": 7}.get(re.search(r"\b(\d+|one|two|three|five|seven)[- ]day", low).group(1))
        n = n or int(re.search(r"\b(\d+)[- ]day", low).group(1))
        top = sorted(ts.values(), key=lambda t: -(t.score or {}).get("score", 0))[: max(3, n * 2)]
        blocks.append({"kind": "suggestion", "text": f"A {n}-day revision strategy would focus on: " + ", ".join(t.label for t in top) +
                       ". Create it in the Strategy Room to get a time-checked schedule with breaks and spaced revision."})
        actions.append({"type": "create_plan", "label": f"Create a {n}-day plan", "params": {"days": min(n, 90), "strategy": "emergency" if n <= 2 else "balanced"},
                        "requires_confirmation": True})
    elif re.search(r"\badd\b.*\b(plan|study)", low) and topic:
        actions.append({"type": "add_topic_to_plan", "label": f"Add {topic.label} to my active plan", "params": {"topic_key": topic.key}, "requires_confirmation": True})
        blocks.append({"kind": "suggestion", "text": f"I can add a study session for {topic.label} to your active plan. Confirm to apply."})
    elif re.search(r"\b(evidence|source)\b", low) and topic:
        sel = [r for r in rows if any(t["key"] == topic.key for t in r["topics"])]
        blocks.append({"kind": "fact", "text": f"{len(sel)} question(s) support {topic.label}'s statistics. Each links to its paper and page.",
                       "questions": [{"id": r["id"], "text": r["text"], "marks": r["marks"], "paper": r["paper_label"], "page": r["page_number"], "number": r["number"]} for r in sel[:15]],
                       "citations": [{"type": "ledger", "label": "Evidence Ledger", "link": f"/app/evidence?topic={topic.key}"}]})
    else:
        docs = [Doc(r["id"], r["text"], "question", r) for r in rows]
        if user and not s.is_demo:
            docs += _passages(db, user.id, s.id)
        ret = hybrid_search(msg, docs, k=6)
        if not ret:
            blocks.append({"kind": "note", "text": "I couldn't find anything in your papers or references that matches. Try naming a topic, unit or mark value."})
        else:
            qs = [d for d, _, _ in ret if d.kind == "question"]
            ps = [d for d, _, _ in ret if d.kind == "passage"]
            if qs:
                blocks.append({"kind": "fact", "text": "Most relevant historical questions:", "questions": [{"id": d.id, "text": d.text, "marks": d.meta["marks"], "paper": d.meta["paper_label"]} for d in qs]})
            if ps:
                blocks.append({"kind": "fact", "text": "From your reference material:", "passages": [{"text": d.text[:500], "title": d.meta["title"], "page": d.meta["page"]} for d in ps]})
        blocks.append({"kind": "note", "text": "Try: “Why is Transformers ranked highly?”, “Show every 15-mark question about ResNet”, “Compare Unit 3 and Unit 4”, “Create a two-day revision strategy”."})
    return {"blocks": blocks, "actions": actions if (user and not s.is_demo) else [], "context": {"subject": s.name, "analysis_version": av.version,
            "topic": topic.key if topic else None}, "engine": "deterministic-tools+hybrid-retrieval"}


class ActionIn(BaseModel):
    type: str = Field(pattern="^(add_topic_to_plan|create_plan)$")
    params: dict
    confirmed: bool


@router.post("/subjects/{subject_id}/copilot/actions")
def copilot_action(subject_id: str, body: ActionIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    if not body.confirmed:
        raise HTTPException(400, "Actions must be confirmed.")
    if body.type == "add_topic_to_plan":
        plan = db.scalar(select(StudyPlan).where(StudyPlan.owner_id == user.id, StudyPlan.subject_id == s.id, StudyPlan.status == "active"))
        if not plan:
            raise HTTPException(409, "You have no active study plan. Create one first.")
        av = latest_analysis(db, s.id)
        t = next((t for t in topics_of(db, av) if t.key == body.params.get("topic_key")), None)
        if not t:
            raise HTTPException(404, "Topic not found.")
        from .strategy import day_index

        load = defaultdict(int)
        for x in plan.tasks:
            load[x.day_index] += x.minutes
        mins = 45
        day = next((d for d in range(min(day_index(plan), plan.days - 1), plan.days) if load[d] + mins <= plan.daily_minutes), None)
        if day is None:
            raise HTTPException(409, "There is no free time left in your plan for another session.")
        plan.tasks.append(StudyTask(owner_id=user.id, position=len(plan.tasks), day_index=day, kind="learn", topic_key=t.key, topic_label=t.label,
                                    objective=f"Study {t.label} (added via Copilot)", minutes=mins))
        db.commit()
        return {"ok": True, "message": f"Added a {mins}-minute session for {t.label} on day {day + 1}."}
    from .strategy import PlanIn, create_plan

    p = create_plan(s.id, PlanIn(days=int(body.params.get("days", 2)), daily_minutes=int((user.profile.daily_hours if user.profile else 3) * 60),
                                 strategy=body.params.get("strategy", "balanced")), user, db)
    return {"ok": True, "message": f"Created “{p['name']}”.", "plan_id": p["id"]}


# ------------------------------------------------------------------ command centre / progress / passport
@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    subs = db.scalars(select(Subject).where(Subject.owner_id == user.id)).all()
    out = []
    for s in subs:
        av = latest_analysis(db, s.id, required=False)
        plan = db.scalar(select(StudyPlan).where(StudyPlan.owner_id == user.id, StudyPlan.subject_id == s.id, StudyPlan.status == "active"))
        today_tasks = []
        if plan:
            from .strategy import day_index

            di = day_index(plan)
            today_tasks = [{"id": t.id, "objective": t.objective, "minutes": t.minutes, "kind": t.kind, "status": t.status, "topic_key": t.topic_key}
                           for t in sorted(plan.tasks, key=lambda t: t.position) if t.day_index == di and t.kind != "break"]
        due = db.scalar(select(func.count()).select_from(Flashcard).where(Flashcard.owner_id == user.id, Flashcard.subject_id == s.id,
                                                                          Flashcard.due_at <= now(), Flashcard.suspended.is_(False))) or 0
        top = []
        mastery = {m.topic_key: m.mastery for m in db.scalars(select(MasteryRecord).where(MasteryRecord.owner_id == user.id, MasteryRecord.subject_id == s.id))}
        if av:
            top = [{"key": t.key, "label": t.label, "score": (t.score or {}).get("score"), "mastery": mastery.get(t.key, 0), "unit": t.unit_position}
                   for t in sorted(topics_of(db, av), key=lambda t: -(t.score or {}).get("score", 0))]
        attempts = db.scalars(select(ExamAttempt).join(MockExam, MockExam.id == ExamAttempt.mock_exam_id).where(
            ExamAttempt.owner_id == user.id, MockExam.subject_id == s.id, ExamAttempt.status == "submitted").order_by(ExamAttempt.submitted_at)).all()
        nxt = None
        if due:
            nxt = {"text": f"Review {due} due flashcard(s)", "link": "/app/flashcards"}
        elif today_tasks and any(t["status"] == "pending" for t in today_tasks):
            t = next(t for t in today_tasks if t["status"] == "pending")
            nxt = {"text": t["objective"], "link": f"/app/focus?task={t['id']}"}
        elif av and not plan:
            nxt = {"text": "Create a study plan from your analysis", "link": "/app/strategy"}
        elif not av:
            nxt = {"text": "Upload past papers to start the analysis", "link": "/app/upload"}
        from ..engine.history import marks_coverage
        from ..services import history_records

        hist = None
        if av and mastery:
            recs = history_records(question_rows(db, av))
            sel = {k for k, v in mastery.items() if v >= 0.6}
            hist = round(sum(marks_coverage(p, sel) for p in recs) / len(recs), 4) if recs else None
        out.append({
            "subject": {"id": s.id, "name": s.name, "code": s.code, "exam_date": s.exam_date, "color": s.color},
            "days_remaining": None if not s.exam_date else round(days_until(s.exam_date), 1),
            "analysis": {"version": av.version, "papers": av.summary.get("paper_count"), "questions": av.summary.get("question_count"), "created_at": av.created_at} if av else None,
            "today": today_tasks, "plan": {"id": plan.id, "name": plan.name} if plan else None, "flashcards_due": due, "topics": top,
            "practice": [{"at": a.submitted_at, "score": a.score, "max": (a.grading or {}).get("max")} for a in attempts],
            "readiness": readiness(db, user.id, s.id), "next_action": nxt, "historical_coverage_mastered": hist,
        })
    return {"subjects": out, "user": {"display_name": user.profile.display_name if user.profile else None, "onboarded": user.profile.onboarded if user.profile else False}}


@router.get("/passport")
def passport(user: User = Depends(current_user), db: Session = Depends(get_db)):
    subs = db.scalars(select(Subject).where(Subject.owner_id == user.id)).all()
    papers = db.scalar(select(func.count()).select_from(ExamPaper).where(ExamPaper.owner_id == user.id)) or 0
    mastered = db.scalars(select(MasteryRecord).where(MasteryRecord.owner_id == user.id, MasteryRecord.mastery >= 0.7)).all()
    sessions = db.scalars(select(FocusSession).where(FocusSession.owner_id == user.id, FocusSession.completed.is_(True))).all()
    reviews = db.scalars(select(RevisionEvent).where(RevisionEvent.owner_id == user.id)).all()
    attempts = db.scalars(select(ExamAttempt).where(ExamAttempt.owner_id == user.id, ExamAttempt.status == "submitted")).all()
    weekly = defaultdict(lambda: {"reviews": 0, "focus_minutes": 0})
    for r in reviews:
        weekly[_aware(r.reviewed_at).strftime("%G-W%V")]["reviews"] += 1
    for f in sessions:
        weekly[_aware(f.created_at).strftime("%G-W%V")]["focus_minutes"] += f.actual_minutes
    by_topic = defaultdict(list)
    for a in attempts:
        for g in (a.grading or {}).get("items", []):
            if g.get("max"):
                by_topic[g["topic"]].append(g["awarded"] / g["max"])
    perf = {k: sum(v) / len(v) for k, v in by_topic.items() if k}
    return {
        "subjects": [{"id": s.id, "name": s.name} for s in subs], "papers_analysed": papers, "mastered_topics": len(mastered),
        "study_sessions": len(sessions), "focus_minutes": sum(f.actual_minutes for f in sessions), "reviews": len(reviews),
        "mock_attempts": len(attempts), "trend": [{"week": k, **v} for k, v in sorted(weekly.items())][-12:],
        "strengths": sorted([{"topic": k, "score": round(v, 2)} for k, v in perf.items() if v >= 0.6], key=lambda x: -x["score"])[:8],
        "weaknesses": sorted([{"topic": k, "score": round(v, 2)} for k, v in perf.items() if v < 0.5], key=lambda x: x["score"])[:8],
        "privacy": "Private to you. PaperSignal has no public rankings.",
    }


@router.get("/usage")
def usage(user: User = Depends(current_user), db: Session = Depends(get_db)):
    st = get_settings()
    since = now() - timedelta(days=30)
    rows = db.execute(select(UsageRecord.kind, func.sum(UsageRecord.quantity)).where(UsageRecord.owner_id == user.id, UsageRecord.created_at >= since)
                      .group_by(UsageRecord.kind)).all()
    docs = db.scalar(select(func.count()).select_from(ExamPaper).where(ExamPaper.owner_id == user.id)) or 0
    return {"window_days": 30, "usage": {k: float(v) for k, v in rows}, "documents": docs,
            "limits": {"documents": st.max_documents_per_user, "upload_mb": st.max_upload_mb, "files_per_batch": st.max_files_per_batch,
                       "pages_per_document": st.max_pages_per_document, "llm_tokens_per_30_days": st.llm_monthly_token_budget},
            "ai_provider": st.llm_provider}


@router.get("/notifications")
def notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    ns = db.scalars(select(Notification).where(Notification.owner_id == user.id).order_by(Notification.created_at.desc()).limit(30)).all()
    return [{"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "link": n.link, "read": n.read, "created_at": n.created_at} for n in ns]


@router.post("/notifications/read")
def mark_read(user: User = Depends(current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.owner_id == user.id, Notification.read.is_(False))):
        n.read = True
    db.commit()
    return {"ok": True}


class FeedbackIn(BaseModel):
    message: str = Field(min_length=3, max_length=4000)
    page: str | None = Field(default=None, max_length=255)


@router.post("/feedback", status_code=201)
def feedback(body: FeedbackIn, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    if not limiter.check(f"feedback:{user.id if user else 'anon'}", 5):
        raise HTTPException(429, "Thanks! Please wait a minute before sending more feedback.")
    db.add(Feedback(owner_id=user.id if user else None, page=body.page, message=body.message))
    db.commit()
    return {"ok": True}
