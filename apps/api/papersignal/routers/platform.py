"""Community Archive, administration, health and demo discovery."""
from __future__ import annotations

import re
import time
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..engine.extract import ocr_available
from ..jobs import queue
from ..models import (
    AnalysisJob,
    AuditLog,
    CommunitySubmission,
    ExamPaper,
    ExtractedQuestion,
    FeatureFlag,
    Feedback,
    ModerationRecord,
    Subject,
    UsageRecord,
    User,
)
from ..security import audit, current_user, current_user_optional, require_admin
from .archive import job_out

router = APIRouter(prefix="/api", tags=["platform"])
STARTED = time.time()

PII_PATTERNS = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), "[email removed]"),
    (re.compile(r"(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)"), "[phone removed]"),
    (re.compile(r"\b(?:reg(?:ister)?\.?\s*no\.?|roll\s*no\.?)\s*[:\-]?\s*[A-Z0-9]{6,}\b", re.I), "[register number removed]"),
]


def redact(text_: str) -> tuple[str, list[str]]:
    hits = []
    for pat, rep in PII_PATTERNS:
        if pat.search(text_):
            hits.append(rep.strip("[]"))
            text_ = pat.sub(rep, text_)
    return text_, hits


# ------------------------------------------------------------------ community archive
class ShareIn(BaseModel):
    paper_id: str
    rights_confirmed: bool
    degree: str | None = Field(default=None, max_length=120)
    department: str | None = Field(default=None, max_length=255)
    semester: int | None = Field(default=None, ge=1, le=12)
    attribution: str | None = Field(default=None, max_length=120)


@router.post("/community/submissions", status_code=201)
def share(body: ShareIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = db.get(ExamPaper, body.paper_id)
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Paper not found.")
    if not body.rights_confirmed:
        raise HTTPException(400, "Confirm you are allowed to share this paper.")
    if db.scalar(select(CommunitySubmission).where(CommunitySubmission.checksum == p.checksum, CommunitySubmission.status.in_(["pending", "approved"]))):
        raise HTTPException(409, "This exact paper is already in the community archive or awaiting review.")
    redactions = []
    for q in db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == p.id)):
        _, hits = redact(q.text)
        redactions.extend(hits)
    sub = CommunitySubmission(owner_id=user.id, paper_id=p.id, institution=p.institution, board=p.board, degree=body.degree, department=body.department,
                              semester=body.semester, subject=p.subject_name or "Unknown subject", subject_code=p.subject_code, year=p.year,
                              session=p.session, checksum=p.checksum, attribution=body.attribution, rights_confirmed=True,
                              redactions=sorted(set(redactions)))
    p.shared_to_community = True
    db.add(sub)
    audit(db, user.id, "community.submit", p.id, request)
    db.commit()
    return {"id": sub.id, "status": sub.status, "redactions": sub.redactions,
            "note": "An administrator reviews every submission. Only extracted question text is published, with personal details redacted."}


@router.get("/community")
def library(q: str | None = None, institution: str | None = None, subject_code: str | None = None, year: int | None = None,
            user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    stmt = select(CommunitySubmission).where(CommunitySubmission.status == "approved")
    if institution:
        stmt = stmt.where(CommunitySubmission.institution.ilike(f"%{institution}%"))
    if subject_code:
        stmt = stmt.where(CommunitySubmission.subject_code == subject_code)
    if year:
        stmt = stmt.where(CommunitySubmission.year == year)
    if q:
        stmt = stmt.where(CommunitySubmission.subject.ilike(f"%{q}%") | CommunitySubmission.subject_code.ilike(f"%{q}%"))
    subs = db.scalars(stmt.order_by(CommunitySubmission.year.desc()).limit(100)).all()
    return [{"id": s.id, "institution": s.institution, "board": s.board, "degree": s.degree, "department": s.department, "semester": s.semester,
             "subject": s.subject, "subject_code": s.subject_code, "year": s.year, "session": s.session, "attribution": s.attribution} for s in subs]


@router.get("/community/{submission_id}")
def community_paper(submission_id: str, db: Session = Depends(get_db)):
    s = db.get(CommunitySubmission, submission_id)
    if not s or s.status != "approved":
        raise HTTPException(404, "Not found.")
    qs = db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == s.paper_id).order_by(ExtractedQuestion.position)).all()
    return {"id": s.id, "subject": s.subject, "subject_code": s.subject_code, "year": s.year, "session": s.session, "institution": s.institution,
            "attribution": s.attribution,
            "questions": [{"section": q.section, "number": q.number, "alternative": q.alternative, "sub_label": q.sub_label,
                           "text": redact(q.text)[0], "marks": q.marks} for q in qs if "container" not in (q.flags or [])]}


class ReportIn(BaseModel):
    kind: str = Field(pattern="^(report|copyright)$")
    reason: str = Field(min_length=5, max_length=4000)


@router.post("/community/{submission_id}/report", status_code=201)
def report_submission(submission_id: str, body: ReportIn, request: Request, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = db.get(CommunitySubmission, submission_id)
    if not s:
        raise HTTPException(404, "Not found.")
    db.add(ModerationRecord(submission_id=s.id, actor_id=user.id if user else None, kind=body.kind, reason=body.reason))
    audit(db, user.id if user else None, f"community.{body.kind}", s.id, request)
    db.commit()
    return {"ok": True, "message": "Thank you. An administrator will review this report."}


# ------------------------------------------------------------------ admin
@router.get("/admin/overview")
def admin_overview(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(days=7)
    jobs = dict(db.execute(select(AnalysisJob.state, func.count()).group_by(AnalysisJob.state)).all())
    return {
        "users": db.scalar(select(func.count()).select_from(User)), "subjects": db.scalar(select(func.count()).select_from(Subject)),
        "papers": db.scalar(select(func.count()).select_from(ExamPaper)), "jobs": jobs,
        "pending_moderation": db.scalar(select(func.count()).select_from(CommunitySubmission).where(CommunitySubmission.status == "pending")),
        "open_reports": db.scalar(select(func.count()).select_from(ModerationRecord).where(ModerationRecord.resolved.is_(False), ModerationRecord.kind != "decision")),
        "signups_7d": db.scalar(select(func.count()).select_from(User).where(User.created_at >= since)),
    }


@router.get("/admin/users")
def admin_users(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.scalars(select(User).order_by(User.created_at.desc()).limit(500)).all()
    counts = dict(db.execute(select(ExamPaper.owner_id, func.count()).group_by(ExamPaper.owner_id)).all())
    # deliberately no document content: counts only
    return [{"id": u.id, "email": u.email, "role": u.role, "is_active": u.is_active, "created_at": u.created_at, "last_login_at": u.last_login_at,
             "papers": counts.get(u.id, 0)} for u in users]


class UserPatch(BaseModel):
    is_active: bool | None = None
    role: str | None = Field(default=None, pattern="^(student|educator|admin)$")


@router.patch("/admin/users/{user_id}")
def admin_patch_user(user_id: str, body: UserPatch, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    u = db.get(User, user_id)
    if not u:
        raise HTTPException(404, "User not found.")
    if u.id == admin.id and body.role and body.role != "admin":
        raise HTTPException(400, "You cannot remove your own admin role.")
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(u, k, v)
    if body.is_active is False:
        u.token_version += 1
    audit(db, admin.id, "admin.user_update", u.id, request, **body.model_dump(exclude_unset=True))
    db.commit()
    return {"ok": True}


@router.get("/admin/jobs")
def admin_jobs(state: str | None = None, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    q = select(AnalysisJob)
    if state:
        q = q.where(AnalysisJob.state == state)
    return [job_out(j) | {"owner_id": j.owner_id} for j in db.scalars(q.order_by(AnalysisJob.updated_at.desc()).limit(200))]


@router.post("/admin/jobs/{job_id}/retry")
def admin_retry(job_id: str, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    j = db.get(AnalysisJob, job_id)
    if not j:
        raise HTTPException(404, "Job not found.")
    if j.state not in ("failed", "cancelled"):
        raise HTTPException(409, "Only failed or cancelled jobs can be retried.")
    queue.enqueue(db, j.kind, j.owner_id, j.idempotency_key, j.subject_id, j.paper_id)
    audit(db, admin.id, "admin.job_retry", j.id, request)
    db.commit()
    return job_out(j)


@router.get("/admin/documents")
def admin_documents(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    papers = db.scalars(select(ExamPaper).order_by(ExamPaper.created_at.desc()).limit(300)).all()
    return [{"id": p.id, "owner_id": p.owner_id, "filename": "•••" + p.filename[-8:], "status": p.status, "pages": p.page_count, "size_bytes": p.size_bytes,
             "shared": p.shared_to_community, "created_at": p.created_at} for p in papers]


@router.get("/admin/moderation")
def admin_moderation(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    subs = db.scalars(select(CommunitySubmission).where(CommunitySubmission.status == "pending")).all()
    reports = db.scalars(select(ModerationRecord).where(ModerationRecord.resolved.is_(False), ModerationRecord.kind != "decision")).all()
    return {"pending": [{"id": s.id, "subject": s.subject, "subject_code": s.subject_code, "year": s.year, "institution": s.institution,
                         "redactions": s.redactions, "rights_confirmed": s.rights_confirmed, "created_at": s.created_at} for s in subs],
            "reports": [{"id": r.id, "submission_id": r.submission_id, "kind": r.kind, "reason": r.reason, "created_at": r.created_at} for r in reports]}


class DecisionIn(BaseModel):
    decision: str = Field(pattern="^(approved|rejected|removed)$")
    reason: str = Field(default="", max_length=2000)


@router.post("/admin/moderation/{submission_id}")
def admin_decide(submission_id: str, body: DecisionIn, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    s = db.get(CommunitySubmission, submission_id)
    if not s:
        raise HTTPException(404, "Submission not found.")
    s.status = body.decision
    db.add(ModerationRecord(submission_id=s.id, actor_id=admin.id, kind="decision", reason=body.reason, decision=body.decision, resolved=True))
    if body.decision == "removed":
        for r in db.scalars(select(ModerationRecord).where(ModerationRecord.submission_id == s.id)):
            r.resolved = True
        p = db.get(ExamPaper, s.paper_id)
        if p:
            p.shared_to_community = False
    audit(db, admin.id, "admin.moderation", s.id, request, decision=body.decision)
    db.commit()
    return {"ok": True}


@router.get("/admin/usage")
def admin_usage(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(days=30)
    rows = db.execute(select(UsageRecord.kind, func.sum(UsageRecord.quantity), func.count()).where(UsageRecord.created_at >= since).group_by(UsageRecord.kind)).all()
    st = get_settings()
    tokens = next((float(r[1]) for r in rows if r[0] == "llm_tokens"), 0.0)
    return {"window_days": 30, "usage": [{"kind": k, "total": float(v), "events": n} for k, v, n in rows],
            "llm": {"provider": st.llm_provider, "model": st.anthropic_model if st.llm_provider == "anthropic" else None, "tokens_30d": tokens,
                    "note": "Token counts come from provider responses. Multiply by your provider's current price to estimate cost."}}


@router.get("/admin/system")
def admin_system(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    st = get_settings()
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:  # pragma: no cover
        db_ok = False
    last = db.scalar(select(func.max(AnalysisJob.heartbeat_at)))
    stale = db.scalar(select(func.count()).select_from(AnalysisJob).where(AnalysisJob.state.in_(queue.ACTIVE)))
    dead = db.scalars(select(AnalysisJob).where(AnalysisJob.dead_letter.is_(True)).order_by(AnalysisJob.updated_at.desc()).limit(20)).all()
    return {
        "database": {"ok": db_ok, "dialect": db.bind.dialect.name}, "uptime_s": int(time.time() - STARTED),
        "worker": {"last_heartbeat": last, "active_jobs": stale}, "ocr": {"available": ocr_available(), "language": st.ocr_language},
        "embedding_provider": st.embedding_provider, "llm": {"provider": st.llm_provider, "configured": st.llm_provider != "none" },
        "dead_letter": [job_out(j) for j in dead],
        "recent_audit": [{"action": a.action, "actor": a.actor_id, "target": a.target, "at": a.created_at} for a in db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(30))],
        "feedback": [{"message": f.message[:300], "page": f.page, "at": f.created_at} for f in db.scalars(select(Feedback).order_by(Feedback.created_at.desc()).limit(20))],
    }


@router.get("/admin/flags")
def list_flags(admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    return [{"key": f.key, "enabled": f.enabled, "description": f.description} for f in db.scalars(select(FeatureFlag))]


class FlagIn(BaseModel):
    enabled: bool


@router.put("/admin/flags/{key}")
def set_flag(key: str, body: FlagIn, request: Request, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    f = db.get(FeatureFlag, key)
    if not f:
        raise HTTPException(404, "Unknown flag.")
    f.enabled = body.enabled
    audit(db, admin.id, "admin.flag", key, request, enabled=body.enabled)
    db.commit()
    return {"key": key, "enabled": f.enabled}


@router.get("/flags")
def public_flags(db: Session = Depends(get_db)):
    return {f.key: f.enabled for f in db.scalars(select(FeatureFlag))}


# ------------------------------------------------------------------ health + demo
@router.get("/capabilities")
def capabilities():
    """What this deployment can do, so the browser can fill gaps (e.g. OCR in the browser on hosts without Tesseract)."""
    from ..engine.extract import ocr_available

    s = get_settings()
    return {"server_ocr": bool(s.ocr_enabled and ocr_available()), "job_pump": s.job_pump_enabled, "max_upload_mb": s.max_upload_mb,
            "upload_chunk_mb": s.upload_chunk_mb}


@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/ready")
def ready(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ready", "ocr": ocr_available()}


def _seed_demo_once(db: Session):
    """Serverless hosts have no deploy-time shell: the first visit to the demo seeds it from the
    synthetic corpus shipped with the code. A Postgres advisory lock makes sure only one request
    does it; others are told to retry."""
    from ..db import get_engine
    from ..seed import seed_demo, seed_flags

    with get_engine().connect() as conn:
        if not conn.execute(text("SELECT pg_try_advisory_lock(4242001)")).scalar():
            raise HTTPException(503, "The demo is being prepared. Please try again in a minute.")
        try:
            from ..jobs.worker import run_pending

            if db.scalar(select(Subject).where(Subject.is_demo.is_(True))):
                run_pending(200)  # finish a seed that an interrupted request started
            else:
                seed_flags()
                seed_demo()
        finally:
            conn.execute(text("SELECT pg_advisory_unlock(4242001)"))
            conn.commit()
    db.expire_all()
    return db.scalar(select(Subject).where(Subject.is_demo.is_(True)))


@router.get("/demo")
def demo_subject(db: Session = Depends(get_db)):
    s = db.scalar(select(Subject).where(Subject.is_demo.is_(True)))
    if get_settings().auto_seed_demo and not get_settings().is_sqlite:
        unfinished = s is not None and (db.scalar(select(func.count()).select_from(AnalysisJob).where(
            AnalysisJob.subject_id == s.id, AnalysisJob.state.notin_(("completed", "failed", "cancelled")))) or 0)
        if s is None or unfinished:
            s = _seed_demo_once(db)
    if not s:
        raise HTTPException(404, "The demo has not been seeded on this server.")
    return {"subject_id": s.id, "name": s.name, "code": s.code, "institution": s.institution,
            "notice": "Demonstration data: synthetic papers generated for a fictional institution. Not real examinations."}
