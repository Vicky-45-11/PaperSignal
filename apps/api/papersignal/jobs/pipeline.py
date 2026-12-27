"""Job handlers: paper ingestion and subject analysis. Each stage persists progress."""
from __future__ import annotations

import logging
import time
import traceback

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..engine.analyse import fingerprint_inputs, run_analysis
from ..engine.extract import DocumentRejected
from ..engine.sandbox import SandboxError, run_extraction
from ..engine.segment import segment
from ..engine.text import answer_depth, classify_intent, normalize
from ..models import (
    AnalysisJob,
    AnalysisVersion,
    DocumentPage,
    Embedding,
    EvidenceRecord,
    ExamPaper,
    ExtractedQuestion,
    MasteryRecord,
    Notification,
    QuestionGroup,
    QuestionTopic,
    Subject,
    SyllabusVersion,
    TopicCluster,
    TopicCorrection,
    TopicRelationship,
    UsageRecord,
)
from . import queue

log = logging.getLogger(__name__)
MONTH_INDEX = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}


def run_job(db: Session, job: AnalysisJob) -> None:
    try:
        if job.kind == "ingest":
            ingest(db, job)
        elif job.kind == "analyse":
            analyse(db, job)
        else:
            queue.fail(db, job, f"unknown job kind {job.kind}", retryable=False)
    except queue.Cancelled:
        db.rollback()
        db.refresh(job)
        queue.finish(db, job, "cancelled", detail="Cancelled by user")
        if job.paper_id:
            p = db.get(ExamPaper, job.paper_id)
            if p:
                p.status = "cancelled"
                db.commit()
    except DocumentRejected as exc:
        _paper_status(db, job, "failed", str(exc))
        queue.fail(db, job, str(exc), retryable=False)
    except SandboxError as exc:
        _paper_status(db, job, "failed", str(exc))
        queue.fail(db, job, str(exc), retryable=True)
    except Exception as exc:  # pragma: no cover - logged + retried
        log.error("job %s failed: %s", job.id, traceback.format_exc())
        queue.fail(db, job, f"{type(exc).__name__}: {exc}", retryable=True)


def _paper_status(db, job, status, warning=None):
    db.rollback()
    if job.paper_id:
        p = db.get(ExamPaper, job.paper_id)
        if p:
            p.status = status
            if warning:
                p.warnings = [*p.warnings, warning]
            db.commit()


# ------------------------------------------------------------------ ingestion
def ingest(db: Session, job: AnalysisJob) -> None:
    s = get_settings()
    paper = db.get(ExamPaper, job.paper_id)
    if paper is None:
        queue.finish(db, job, "failed", detail="Paper was deleted")
        return
    from .. import storage

    queue.update(db, job, "validating", 0.05, "Checking file")
    data = storage.get(paper.storage_key)
    if storage.checksum(data) != paper.checksum:
        raise DocumentRejected("Stored file failed its integrity check.")
    paper.status = "processing"
    db.commit()

    queue.update(db, job, "extracting", 0.15, "Extracting text (scanned pages are OCR'd)")
    t0 = time.time()
    client_ocr = storage.get_optional(f"{paper.storage_key}.ocr.json")
    ex = run_extraction(data, paper.filename, s.max_pages_per_document, s.ocr_enabled, s.ocr_language, timeout=s.job_timeout_s,
                        client_ocr=client_ocr)
    pages = ex["pages"]
    ocr_pages = sum(1 for p in pages if p["method"] in ("ocr", "image-ocr"))
    no_ocr = sum(1 for p in pages if p["method"] == "scanned-no-ocr")
    if ocr_pages:
        queue.update(db, job, "ocr_processing", 0.45, f"OCR applied to {ocr_pages} page(s)")

    queue.update(db, job, "parsing", 0.6, "Segmenting questions")
    seg = segment(pages)

    # idempotent: replace any earlier extraction of this paper
    db.execute(delete(ExtractedQuestion).where(ExtractedQuestion.paper_id == paper.id))
    db.execute(delete(QuestionGroup).where(QuestionGroup.paper_id == paper.id))
    db.execute(delete(DocumentPage).where(DocumentPage.paper_id == paper.id))
    for p in pages:
        db.add(DocumentPage(paper_id=paper.id, page_number=p["page_number"], width=p["width"], height=p["height"], method=p["method"],
                            ocr_confidence=p.get("ocr_confidence"), text=p["text"][:100_000], lines=p["lines"][:2000]))
    groups: dict[str, QuestionGroup] = {}
    rows: list[ExtractedQuestion] = []
    for q in seg["questions"]:
        gid = None
        if q["group_key"]:
            if q["group_key"] not in groups:
                g = QuestionGroup(paper_id=paper.id, number=q["number"])
                db.add(g)
                db.flush()
                groups[q["group_key"]] = g
            gid = groups[q["group_key"]].id
        intent, verbs = classify_intent(q["text"]) if q["text"] else (None, [])
        row = ExtractedQuestion(
            owner_id=paper.owner_id, paper_id=paper.id, subject_id=paper.subject_id, group_id=gid,
            parent_id=rows[q["parent_index"]].id if q["parent_index"] is not None else None,
            position=q["position"], section=q["section"], number=q["number"], alternative=q["alternative"], sub_label=q["sub_label"],
            text=q["text"] or "", normalized_text=normalize(q["text"] or ""), marks=q["marks"], marks_source=q["marks_source"],
            page_number=q["page_number"], bbox=q["bbox"], confidence=q["confidence"],
            flags=q["flags"] + (["container"] if q["container"] else []), intent=None if q["container"] else intent,
            command_verbs=verbs, answer_depth=answer_depth(q["marks"]),
        )
        db.add(row)
        db.flush()
        rows.append(row)

    meta, mconf = seg["metadata"], seg["metadata_confidence"]
    for k, v in meta.items():
        if v is not None and k not in (paper.metadata_confidence or {}).get("_user_edited", []):
            setattr(paper, k, v)
    paper.metadata_confidence = {**mconf, "_user_edited": (paper.metadata_confidence or {}).get("_user_edited", [])}
    paper.page_count = len(pages)
    paper.ocr_pages = ocr_pages
    leaves = [r for r in rows if "container" not in r.flags]
    paper.extraction_confidence = round(sum(r.confidence for r in leaves) / len(leaves), 3) if leaves else 0.0
    warnings = []
    if not leaves:
        warnings.append("No questions could be identified. Check the document or add questions manually.")
    if no_ocr:
        warnings.append(f"{no_ocr} scanned page(s) could not be read because OCR is unavailable on this server.")
    for field in ("year", "subject_code", "total_marks"):
        if meta.get(field) is None:
            warnings.append(f"{field.replace('_', ' ').capitalize()} was not found in the document. Please add it.")
    if meta.get("total_marks") and leaves:
        from ..engine.history import P, Q

        pr = P(id=paper.id, t=0, label="", questions=[Q(id=r.id, paper_id=paper.id, marks=r.marks or 0, topics=[],
                                                          group_key=str(r.group_id) if r.group_id else None, alternative=r.alternative) for r in leaves])
        if abs(pr.answerable_marks - meta["total_marks"]) > 0.5:
            warnings.append(f"Extracted marks add up to {pr.answerable_marks:g} but the paper states {meta['total_marks']}. Some marks may be missing.")
    paper.warnings = warnings
    flagged = [r for r in leaves if r.flags]
    paper.status = "needs_review" if (flagged or warnings) else "ready"
    db.add(UsageRecord(owner_id=paper.owner_id, kind="pages", quantity=len(pages), detail={"paper": paper.id}))
    if ocr_pages:
        db.add(UsageRecord(owner_id=paper.owner_id, kind="ocr_pages", quantity=ocr_pages, detail={"paper": paper.id}))
    db.commit()
    result = {"questions": len(leaves), "flagged": len(flagged), "pages": len(pages), "ocr_pages": ocr_pages,
              "seconds": round(time.time() - t0, 2)}
    queue.finish(db, job, "awaiting_verification" if paper.status == "needs_review" else "completed", result,
                 f"{len(leaves)} questions extracted" + (f", {len(flagged)} need review" if flagged else ""))
    # Debounce: when a batch is uploaded, analyse once after the last paper of the batch is ingested.
    pending = db.scalar(select(AnalysisJob.id).where(AnalysisJob.subject_id == paper.subject_id, AnalysisJob.kind == "ingest",
                                                     AnalysisJob.state.in_(["queued", *queue.ACTIVE]), AnalysisJob.id != job.id).limit(1))
    if not pending:
        enqueue_analysis(db, paper.subject_id, paper.owner_id)


# ------------------------------------------------------------------ analysis
def gather_inputs(db: Session, subject_id: str):
    papers = db.scalars(select(ExamPaper).where(ExamPaper.subject_id == subject_id, ExamPaper.status.in_(["ready", "needs_review"]))).all()
    pids = [p.id for p in papers]
    qs = db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id.in_(pids), ExtractedQuestion.excluded.is_(False))).all() if pids else []
    parents = {q.parent_id for q in qs if q.parent_id}
    leaves = [q for q in qs if q.id not in parents and "container" not in (q.flags or []) and q.text.strip()]
    corrections = {c.question_id: c.to_topic_key for c in db.scalars(select(TopicCorrection).where(TopicCorrection.subject_id == subject_id).order_by(TopicCorrection.created_at))}
    qd = [{
        "id": q.id, "paper_id": q.paper_id, "text": q.text, "marks": q.marks, "section": q.section,
        "group_key": q.group_id, "alternative": q.alternative, "intent": q.intent, "forced_topic": corrections.get(q.id),
    } for q in sorted(leaves, key=lambda q: (q.paper_id, q.position))]
    pd = [{"id": p.id, "year": p.year, "month_index": MONTH_INDEX.get((p.month or "").split("/")[-1].lower()[:3], 1),
           "label": paper_label(p), "session": p.session} for p in papers]
    syl = db.scalars(select(SyllabusVersion).where(SyllabusVersion.subject_id == subject_id)).all()
    sd = [{"label": s.label, "effective_year": s.effective_year, "units": [{"title": u.title, "topics": u.topics} for u in s.units]} for s in syl]
    return papers, qd, pd, sd


def paper_label(p: ExamPaper) -> str:
    if p.year:
        return f"{(p.month or '').title()} {p.year}".strip()
    return p.filename


def enqueue_analysis(db: Session, subject_id: str, owner_id: str, force: bool = False) -> AnalysisJob | None:
    subject = db.get(Subject, subject_id)
    _, qd, _, sd = gather_inputs(db, subject_id)
    if not qd:
        return None
    fp = fingerprint_inputs(qd, sd, {"weights": subject.score_weights or {}})
    if not force:
        done = db.scalar(select(AnalysisVersion).where(AnalysisVersion.subject_id == subject_id, AnalysisVersion.input_fingerprint == fp))
        if done:
            return None  # cached: identical inputs already analysed
    job, _ = queue.enqueue(db, "analyse", owner_id, f"analyse:{subject_id}:{fp[:24]}" + (f":{time.time_ns()}" if force else ""), subject_id=subject_id)
    return job


def analyse(db: Session, job: AnalysisJob) -> None:
    s = get_settings()
    subject = db.get(Subject, job.subject_id)
    queue.update(db, job, "embedding", 0.1, "Collecting verified questions")
    papers, qd, pd, sd = gather_inputs(db, subject.id)
    if not qd:
        queue.finish(db, job, "completed", {"skipped": "no questions"}, "Nothing to analyse yet")
        return
    mastery = {m.topic_key: m.mastery for m in db.scalars(select(MasteryRecord).where(MasteryRecord.subject_id == subject.id))}
    fp = fingerprint_inputs(qd, sd, {"weights": subject.score_weights or {}})
    if not job.idempotency_key.count(":") > 2 and db.scalar(select(AnalysisVersion.id).where(
            AnalysisVersion.subject_id == subject.id, AnalysisVersion.input_fingerprint == fp)):
        queue.finish(db, job, "completed", {"cached": True}, "Inputs unchanged since the last analysis; reused it")
        return
    queue.update(db, job, "embedding", 0.25, f"Embedding {len(qd)} questions")
    queue.update(db, job, "clustering", 0.4, "Mapping to topics and grouping question families")
    res = run_analysis(qd, pd, sd, mastery or None, subject.score_weights, s.embedding_provider, s.sbert_model)
    queue.update(db, job, "analysing", 0.7, "Computing history, Signal Scores and backtests")

    last = db.scalar(select(AnalysisVersion).where(AnalysisVersion.subject_id == subject.id).order_by(AnalysisVersion.version.desc()))
    av = AnalysisVersion(
        owner_id=subject.owner_id, subject_id=subject.id, version=(last.version + 1) if last else 1, engine_version=res["engine_version"],
        embedding_provider=res["embedding_provider"], params=res["params"], paper_ids=[p["id"] for p in pd], input_fingerprint=fp,
        summary={"mode": res["mode"], "warnings": res["warnings"], "unmapped": res["unmapped"], "current_syllabus": res["current_syllabus"],
                 "families": res["families"], "neighbours": res["neighbours"], "question_count": len(qd), "paper_count": len(pd)},
        backtest=res["backtest"], drift=res["drift"],
    )
    db.add(av)
    db.flush()
    topic_ids: dict[str, str] = {}
    for key, m in res["topics"].items():
        tc = TopicCluster(analysis_id=av.id, subject_id=subject.id, owner_id=subject.owner_id, level="topic", key=key, label=m["name"],
                          unit=m.get("unit"), unit_position=m.get("unit_position"), keywords=m.get("keywords", []), source=m["source"],
                          confidence=m.get("confidence", 1.0 if m["source"] == "syllabus" else 0.5), learning_hours=m.get("hours"),
                          stats={k: v for k, v in res["stats"].get(key, {}).items()}, score=res["scores"].get(key, {}))
        db.add(tc)
        db.flush()
        topic_ids[key] = tc.id
    fam_ids: dict[str, str] = {}
    for fkey, f in res["families"].items():
        tc = TopicCluster(analysis_id=av.id, subject_id=subject.id, owner_id=subject.owner_id, level="family", key=fkey[:120], label=f["label"][:255],
                          parent_id=topic_ids.get(f["topic"]), confidence=f["confidence"], stats={"members": f["members"], "medoid": f["medoid"]})
        db.add(tc)
        db.flush()
        fam_ids[fkey] = tc.id
    fam_of = {m: fk for fk, f in res["families"].items() for m in f["members"]}
    for q, asg, vec in zip(qd, res["assignments"], res["vectors"]):
        db.add(Embedding(question_id=q["id"], analysis_id=av.id, provider=res["embedding_provider"], vector=vec.tolist()))
        for a in asg:
            db.add(QuestionTopic(analysis_id=av.id, question_id=q["id"], topic_id=topic_ids[a["topic"]],
                                 family_id=fam_ids.get(fam_of.get(q["id"])) if a["primary"] else None, weight=a["weight"],
                                 is_primary=a["primary"], confidence=a["confidence"], method=a["method"]))
    for r in res["relationships"]:
        if r["source"] in topic_ids and r["target"] in topic_ids:
            db.add(TopicRelationship(analysis_id=av.id, source_id=topic_ids[r["source"]], target_id=topic_ids[r["target"]], kind=r["kind"],
                                     verified=r["verified"], weight=r["weight"], evidence=r["evidence"]))
    for key, sc in res["scores"].items():
        db.add(EvidenceRecord(analysis_id=av.id, topic_id=topic_ids[key], kind="signal_score",
                              payload={"score": sc, "stats": {k: v for k, v in res["stats"].get(key, {}).items() if k != "timeline"}}))
    # store per-question assignment evidence for the ledger
    db.add(EvidenceRecord(analysis_id=av.id, kind="assignments", payload={q["id"]: a for q, a in zip(qd, res["assignments"])}))
    for c in db.scalars(select(TopicCorrection).where(TopicCorrection.subject_id == subject.id, TopicCorrection.applied_in_version.is_(None))):
        c.applied_in_version = av.version
    db.add(UsageRecord(owner_id=subject.owner_id, kind="analysis", quantity=1, detail={"subject": subject.id, "questions": len(qd)}))
    db.add(Notification(owner_id=subject.owner_id, kind="analysis_complete", title=f"Analysis v{av.version} ready for {subject.name}",
                        body=f"{len(qd)} questions across {len(pd)} papers.", link=f"/app/subjects/{subject.id}"))
    db.commit()
    queue.finish(db, job, "completed", {"analysis_id": av.id, "version": av.version}, f"Analysis v{av.version} complete")
