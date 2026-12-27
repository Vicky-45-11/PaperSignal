"""Shared read-side helpers used by several routers."""
from __future__ import annotations

from collections import defaultdict

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .engine.history import P, Q
from .jobs.pipeline import MONTH_INDEX, paper_label
from .models import (
    AnalysisVersion,
    EvidenceRecord,
    ExamAttempt,
    ExamPaper,
    ExtractedQuestion,
    Flashcard,
    MasteryRecord,
    MockExam,
    QuestionTopic,
    StudyPlan,
    StudyTask,
    Subject,
    TopicCluster,
    User,
)


def get_subject(db: Session, subject_id: str, user: User | None, write: bool = False) -> Subject:
    """Owner has full access. Demo subjects are readable by anyone and writable by no one."""
    s = db.get(Subject, subject_id)
    if not s:
        raise HTTPException(404, "Subject not found.")
    if user and s.owner_id == user.id:
        return s
    if s.is_demo and not write:
        return s
    if not user:
        raise HTTPException(401, "Sign in to access this subject.")
    raise HTTPException(404, "Subject not found.")  # never confirm existence of others' data


def latest_analysis(db: Session, subject_id: str, required: bool = True) -> AnalysisVersion | None:
    av = db.scalar(select(AnalysisVersion).where(AnalysisVersion.subject_id == subject_id).order_by(AnalysisVersion.version.desc()))
    if not av and required:
        raise HTTPException(409, "No analysis yet. Upload at least one paper and let processing finish.")
    return av


def topics_of(db: Session, av: AnalysisVersion) -> list[TopicCluster]:
    return db.scalars(select(TopicCluster).where(TopicCluster.analysis_id == av.id, TopicCluster.level == "topic")).all()


def families_of(db: Session, av: AnalysisVersion) -> list[TopicCluster]:
    return db.scalars(select(TopicCluster).where(TopicCluster.analysis_id == av.id, TopicCluster.level == "family")).all()


def question_rows(db: Session, av: AnalysisVersion) -> list[dict]:
    """Every analysed question joined with paper metadata and its topic assignments."""
    topics = {t.id: t for t in topics_of(db, av)}
    fams = {f.id: f for f in families_of(db, av)}
    qts = db.scalars(select(QuestionTopic).where(QuestionTopic.analysis_id == av.id)).all()
    by_q: dict[str, list[QuestionTopic]] = defaultdict(list)
    for qt in qts:
        by_q[qt.question_id].append(qt)
    papers = {p.id: p for p in db.scalars(select(ExamPaper).where(ExamPaper.id.in_(av.paper_ids)))} if av.paper_ids else {}
    # Every analysed question, including ones the engine could not map to a topic: hiding
    # unmapped questions would make the archive look more complete than it is.
    cand = db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id.in_(av.paper_ids or [""]), ExtractedQuestion.excluded.is_(False))).all()
    parents = {q.parent_id for q in cand if q.parent_id}
    qs = [q for q in cand if q.id in by_q or (q.id not in parents and "container" not in (q.flags or []) and q.text.strip())]
    out = []
    for q in qs:
        p = papers.get(q.paper_id)
        asg = sorted(by_q.get(q.id, []), key=lambda x: not x.is_primary)
        prim = asg[0] if asg else None
        out.append({
            "id": q.id, "paper_id": q.paper_id, "paper_label": paper_label(p) if p else "", "year": p.year if p else None,
            "month_index": MONTH_INDEX.get(((p.month or "").split("/")[-1]).lower()[:3], 1) if p else 1,
            "session": p.session if p else None, "section": q.section, "number": q.number, "alternative": q.alternative,
            "sub_label": q.sub_label, "text": q.text, "marks": q.marks, "intent": q.intent, "page_number": q.page_number,
            "group_key": q.group_id, "topic": topics[prim.topic_id].key if prim else None,
            "topic_label": topics[prim.topic_id].label if prim else None,
            "unit": topics[prim.topic_id].unit if prim else None, "unit_position": topics[prim.topic_id].unit_position if prim else None,
            "family": fams[prim.family_id].key if prim and prim.family_id in fams else None,
            "topics": [{"key": topics[a.topic_id].key, "label": topics[a.topic_id].label, "weight": a.weight, "confidence": a.confidence,
                        "method": a.method, "primary": a.is_primary} for a in asg],
            "confidence": q.confidence, "flags": q.flags,
        })
    out.sort(key=lambda r: ((r["year"] or 0) + (r["month_index"] - 1) / 12, r["paper_id"], r["section"] or "", int(r["number"]) if r["number"].isdigit() else 0, r["alternative"] or "", r["sub_label"] or ""))
    return out


def history_records(rows: list[dict]) -> list[P]:
    papers: dict[str, P] = {}
    for r in rows:
        p = papers.setdefault(r["paper_id"], P(id=r["paper_id"], t=(r["year"] or 0) + (r["month_index"] - 1) / 12, label=r["paper_label"], session=r["session"]))
        p.questions.append(Q(id=r["id"], paper_id=r["paper_id"], marks=r["marks"] or 0, topics=[(t["key"], t["weight"]) for t in r["topics"]],
                             group_key=r["group_key"], section=r["section"], intent=r["intent"], family=r["family"], alternative=r["alternative"]))
    return sorted(papers.values(), key=lambda p: p.t)


def mastery_map(db: Session, user_id: str | None, subject_id: str) -> dict[str, float]:
    if not user_id:
        return {}
    return {m.topic_key: m.mastery for m in db.scalars(select(MasteryRecord).where(MasteryRecord.owner_id == user_id, MasteryRecord.subject_id == subject_id))}


def recompute_mastery(db: Session, user_id: str, subject_id: str, topic_key: str) -> float:
    """Mastery is evidence-based: flashcard recall, mock-exam performance and finished study tasks."""
    cards = db.scalars(select(Flashcard).where(Flashcard.owner_id == user_id, Flashcard.subject_id == subject_id, Flashcard.topic_key == topic_key)).all()
    card_part = None
    if cards:
        reviewed = [c for c in cards if c.repetitions > 0 or c.lapses > 0]
        if reviewed:
            card_part = sum(min(c.repetitions, 3) / 3 for c in reviewed) / len(cards)
    attempts = db.scalars(select(ExamAttempt).join(MockExam, MockExam.id == ExamAttempt.mock_exam_id).where(
        ExamAttempt.owner_id == user_id, MockExam.subject_id == subject_id, ExamAttempt.status == "submitted")).all()
    got = tot = 0.0
    for a in attempts:
        for item in (a.grading or {}).get("items", []):
            if item.get("topic") == topic_key:
                got += item.get("awarded", 0)
                tot += item.get("max", 0)
    mock_part = got / tot if tot else None
    tasks = db.scalars(select(StudyTask).join(StudyPlan).where(StudyTask.owner_id == user_id, StudyPlan.subject_id == subject_id,
                                                              StudyTask.topic_key == topic_key, StudyTask.kind.in_(["learn", "revise"]))).all()
    task_part = (sum(t.status == "done" for t in tasks) / len(tasks)) if tasks else None
    parts = [(card_part, 0.4), (mock_part, 0.4), (task_part, 0.2)]
    avail = [(v, w) for v, w in parts if v is not None]
    mastery = sum(v * w for v, w in avail) / sum(w for _, w in avail) if avail else 0.0
    rec = db.scalar(select(MasteryRecord).where(MasteryRecord.owner_id == user_id, MasteryRecord.subject_id == subject_id, MasteryRecord.topic_key == topic_key))
    if not rec:
        rec = MasteryRecord(owner_id=user_id, subject_id=subject_id, topic_key=topic_key)
        db.add(rec)
    rec.mastery = round(mastery, 3)
    rec.evidence = {"flashcards": card_part, "mock_exams": mock_part, "study_tasks": task_part, "cards": len(cards), "mock_marks": tot}
    return rec.mastery


def readiness(db: Session, user_id: str, subject_id: str) -> dict:
    """Signal Readiness: explainable preparation indicator from actual activity. Not a score prediction."""
    av = latest_analysis(db, subject_id, required=False)
    m = mastery_map(db, user_id, subject_id)
    comps = {}
    if av:
        ts = topics_of(db, av)
        weights = {t.key: max(t.score.get("score", 0), 1) for t in ts if t.score}
        if weights:
            comps["weighted_mastery"] = sum(m.get(k, 0) * w for k, w in weights.items()) / sum(weights.values())
    plan = db.scalar(select(StudyPlan).where(StudyPlan.owner_id == user_id, StudyPlan.subject_id == subject_id, StudyPlan.status == "active").order_by(StudyPlan.created_at.desc()))
    if plan and plan.tasks:
        work = [t for t in plan.tasks if t.kind != "break"]
        comps["plan_completion"] = sum(t.status == "done" for t in work) / len(work) if work else None
    attempts = db.scalars(select(ExamAttempt).join(MockExam, MockExam.id == ExamAttempt.mock_exam_id).where(
        ExamAttempt.owner_id == user_id, MockExam.subject_id == subject_id, ExamAttempt.status == "submitted").order_by(ExamAttempt.submitted_at.desc()).limit(3)).all()
    if attempts:
        fr = [a.score / a.grading["max"] for a in attempts if a.grading and a.grading.get("max")]
        if fr:
            comps["recent_practice"] = sum(fr) / len(fr)
    W = {"weighted_mastery": 0.45, "plan_completion": 0.25, "recent_practice": 0.30}
    avail = {k: v for k, v in comps.items() if v is not None}
    value = round(100 * sum(W[k] * v for k, v in avail.items()) / sum(W[k] for k in avail), 1) if avail else None
    text = {
        "weighted_mastery": "Mastery from your flashcard reviews, practice and completed tasks, weighted by topic priority.",
        "plan_completion": "Share of study-plan tasks you have completed.",
        "recent_practice": "Average result of your last three practice exams (advisory grading).",
    }
    return {
        "value": value,
        "components": {k: {"value": None if comps.get(k) is None else round(comps[k], 3), "weight": W[k], "explanation": text[k]} for k in W},
        "note": "Readiness reflects the preparation activity recorded in PaperSignal. It is not a predicted exam score.",
        "missing": [k for k in W if comps.get(k) is None],
    }


def assignment_evidence(db: Session, av: AnalysisVersion) -> dict:
    rec = db.scalar(select(EvidenceRecord).where(EvidenceRecord.analysis_id == av.id, EvidenceRecord.kind == "assignments"))
    return rec.payload if rec else {}
