"""Seed the public demonstration workspace (synthetic data) and default feature flags.

    python -m papersignal.seed

Idempotent: re-running replaces the demo subject. The demo user cannot log in
(random unusable password) and the demo subject is read-only through the API.
"""
from __future__ import annotations

import secrets
from pathlib import Path

from sqlalchemy import select

from . import storage
from .db import session_scope
from .demo_data.generate import generate
from .demo_data.syllabus import SUBJECT, syllabus_versions
from .engine.extract import sniff_mime
from .jobs import queue
from .jobs.worker import run_pending
from .models import ExamPaper, FeatureFlag, Subject, SyllabusUnit, SyllabusVersion, User
from .security import hash_password

DEMO_EMAIL = "demo@papersignal.invalid"
FLAGS = {
    "community_archive": (True, "Community Archive submissions and library"),
    "signal_copilot": (True, "Signal Copilot assistant"),
    "answer_architect_llm": (False, "Allow LLM phrasing in Answer Architect when a provider is configured"),
    "alternate_futures": (True, "Alternate Futures simulator"),
}


def seed_flags():
    with session_scope() as db:
        for k, (on, desc) in FLAGS.items():
            if not db.get(FeatureFlag, k):
                db.add(FeatureFlag(key=k, enabled=on, description=desc))


def seed_demo(corpus_dir: Path | None = None) -> str:
    corpus_dir = corpus_dir or Path(__file__).parent / "demo_data" / "corpus"
    if not (corpus_dir / "ground_truth.json").exists():
        generate(corpus_dir)
    with session_scope() as db:
        user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if not user:
            user = User(email=DEMO_EMAIL, password_hash=hash_password(secrets.token_urlsafe(32)), role="student", is_active=False)
            db.add(user)
            db.flush()
        old = db.scalar(select(Subject).where(Subject.owner_id == user.id, Subject.is_demo.is_(True)))
        if old:
            for p in db.scalars(select(ExamPaper).where(ExamPaper.subject_id == old.id)):
                storage.delete(p.storage_key)
                storage.delete(f"{p.storage_key}.ocr.json")
            db.delete(old)
            db.flush()
        s = Subject(owner_id=user.id, name=f"{SUBJECT['name']} (demo)", code=SUBJECT["code"], institution=SUBJECT["institution"], is_demo=True)
        db.add(s)
        db.flush()
        for sv in syllabus_versions():
            v = SyllabusVersion(subject_id=s.id, owner_id=user.id, label=sv["label"], effective_year=sv["effective_year"], source="official")
            for i, u in enumerate(sv["units"]):
                v.units.append(SyllabusUnit(position=i + 1, title=u["title"], topics=u["topics"]))
            db.add(v)
        for f in sorted(corpus_dir.iterdir()):
            if f.suffix not in (".pdf", ".docx"):
                continue
            data = f.read_bytes()
            p = ExamPaper(owner_id=user.id, subject_id=s.id, filename=f.name, mime=sniff_mime(data, f.name), size_bytes=len(data),
                          checksum=storage.checksum(data), storage_key=storage.put(user.id, data, f.suffix))
            db.add(p)
            db.flush()
            queue.enqueue(db, "ingest", user.id, f"ingest:{p.id}", subject_id=s.id, paper_id=p.id)
        sid = s.id
    run_pending(200)
    return sid


if __name__ == "__main__":
    seed_flags()
    sid = seed_demo()
    print("demo subject", sid)
