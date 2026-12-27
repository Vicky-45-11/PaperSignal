"""Durable job queue on the primary database.

Postgres: workers claim with SELECT ... FOR UPDATE SKIP LOCKED, so any number of worker
processes can run safely. Jobs carry an idempotency key, attempt counter, exponential
backoff, heartbeat (for recovery of interrupted jobs), cancellation flag and a
dead-letter marker once retries are exhausted. Progress is persisted at each stage.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import AnalysisJob

log = logging.getLogger(__name__)

ACTIVE = {"validating", "extracting", "ocr_processing", "parsing", "embedding", "clustering", "analysing"}
TERMINAL = {"completed", "failed", "cancelled", "awaiting_verification"}
STATES = ["queued", *sorted(ACTIVE), "awaiting_verification", "completed", "failed", "cancelled"]


class Cancelled(Exception):
    pass


def now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt):
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def enqueue(db: Session, kind: str, owner_id: str, idempotency_key: str, subject_id: str | None = None,
            paper_id: str | None = None) -> tuple[AnalysisJob, bool]:
    existing = db.scalar(select(AnalysisJob).where(AnalysisJob.idempotency_key == idempotency_key))
    if existing and existing.state not in ("failed", "cancelled"):
        return existing, False
    if existing:  # re-run of a failed/cancelled job keeps history
        existing.state = "queued"
        existing.attempts = 0
        existing.error = None
        existing.dead_letter = False
        existing.cancel_requested = False
        existing.progress = 0
        existing.run_after = now()
        existing.history = [*existing.history, {"at": now().isoformat(), "state": "queued", "detail": "re-queued"}]
        db.commit()
        return existing, True
    job = AnalysisJob(kind=kind, owner_id=owner_id, subject_id=subject_id, paper_id=paper_id, idempotency_key=idempotency_key,
                      max_attempts=get_settings().job_max_attempts,
                      history=[{"at": now().isoformat(), "state": "queued", "detail": ""}])
    db.add(job)
    db.commit()
    return job, True


def claim(db: Session, worker_id: str) -> AnalysisJob | None:
    q = (
        select(AnalysisJob)
        .where(AnalysisJob.state == "queued", AnalysisJob.run_after <= now(), AnalysisJob.cancel_requested.is_(False))
        .order_by(AnalysisJob.kind.desc(), AnalysisJob.created_at)  # ingest before analyse
        .limit(1)
    )
    if db.bind.dialect.name == "postgresql":
        q = q.with_for_update(skip_locked=True)
    job = db.scalar(q)
    if not job:
        db.rollback()
        return None
    job.state = "validating"
    job.locked_by = worker_id
    job.locked_at = job.heartbeat_at = now()
    job.attempts += 1
    job.history = [*job.history, {"at": now().isoformat(), "state": "validating", "detail": f"attempt {job.attempts} on {worker_id}"}]
    db.commit()
    return job


def update(db: Session, job: AnalysisJob, state: str | None = None, progress: float | None = None, detail: str = "") -> None:
    db.refresh(job)
    if job.cancel_requested:
        raise Cancelled()
    if state and state != job.state:
        job.state = state
        job.history = [*job.history, {"at": now().isoformat(), "state": state, "detail": detail}]
    if progress is not None:
        job.progress = round(progress, 3)
    if detail:
        job.stage_detail = detail[:250]
    job.heartbeat_at = now()
    db.commit()


def finish(db: Session, job: AnalysisJob, state: str = "completed", result: dict | None = None, detail: str = "") -> None:
    job.state = state
    job.progress = 1.0 if state in ("completed", "awaiting_verification") else job.progress
    job.result = result
    job.stage_detail = detail[:250]
    job.locked_by = None
    job.history = [*job.history, {"at": now().isoformat(), "state": state, "detail": detail}]
    db.commit()


def fail(db: Session, job: AnalysisJob, error: str, retryable: bool = True) -> None:
    db.rollback()
    db.refresh(job)
    job.error = error[:2000]
    job.locked_by = None
    if retryable and job.attempts < job.max_attempts:
        delay = 5 * 2 ** (job.attempts - 1)
        job.state = "queued"
        job.run_after = now() + timedelta(seconds=delay)
        job.history = [*job.history, {"at": now().isoformat(), "state": "queued", "detail": f"retry in {delay}s: {error[:120]}"}]
    else:
        job.state = "failed"
        job.dead_letter = retryable  # exhausted retries -> dead letter; non-retryable rejections are plain failures
        job.history = [*job.history, {"at": now().isoformat(), "state": "failed", "detail": error[:200]}]
    db.commit()


def cancel(db: Session, job: AnalysisJob) -> None:
    if job.state in TERMINAL:
        return
    job.cancel_requested = True
    if job.state == "queued":
        job.state = "cancelled"
        job.history = [*job.history, {"at": now().isoformat(), "state": "cancelled", "detail": "cancelled before start"}]
    db.commit()


def recover_stale(db: Session, timeout_s: int | None = None) -> int:
    """Requeue jobs whose worker stopped heart-beating (crash, deploy, OOM)."""
    timeout_s = timeout_s or get_settings().job_timeout_s
    cutoff = now() - timedelta(seconds=timeout_s)
    stale = db.scalars(select(AnalysisJob).where(AnalysisJob.state.in_(ACTIVE), or_(AnalysisJob.heartbeat_at < cutoff, AnalysisJob.heartbeat_at.is_(None)))).all()
    for job in stale:
        if job.attempts >= job.max_attempts:
            job.state = "failed"
            job.dead_letter = True
            job.error = "Worker stopped responding; retries exhausted."
        else:
            job.state = "queued"
            job.run_after = now()
        job.locked_by = None
        job.history = [*job.history, {"at": now().isoformat(), "state": job.state, "detail": "recovered after interrupted worker"}]
    db.commit()
    return len(stale)
