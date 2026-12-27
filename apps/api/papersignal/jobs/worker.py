"""Background worker: python -m papersignal.jobs.worker  (run N processes for concurrency)."""
from __future__ import annotations

import logging
import os
import signal
import socket
import threading
import time

from ..config import get_settings
from ..db import SessionLocal
from . import queue
from .pipeline import run_job

log = logging.getLogger("papersignal.worker")
_stop = threading.Event()
HEARTBEAT_FILE_KEY = "worker_heartbeat"
last_beat: dict[str, float] = {}


def run_once(worker_id: str) -> bool:
    db = SessionLocal()
    try:
        job = queue.claim(db, worker_id)
        if not job:
            return False
        log.info("claimed job %s (%s)", job.id, job.kind)
        run_job(db, job)
        return True
    finally:
        db.close()


def run_pending(max_jobs: int = 100) -> int:
    """Drain the queue synchronously (tests, CLI)."""
    n = 0
    while n < max_jobs and run_once("inline"):
        n += 1
    return n


def loop(worker_id: str | None = None) -> None:
    s = get_settings()
    worker_id = worker_id or f"{socket.gethostname()}:{os.getpid()}"
    log.info("worker %s started", worker_id)
    last_recover = 0.0
    while not _stop.is_set():
        last_beat[worker_id] = time.time()
        if time.time() - last_recover > 30:
            db = SessionLocal()
            try:
                n = queue.recover_stale(db)
                if n:
                    log.warning("recovered %d interrupted job(s)", n)
            finally:
                db.close()
            last_recover = time.time()
        try:
            worked = run_once(worker_id)
        except Exception:  # pragma: no cover
            log.exception("worker iteration failed")
            worked = False
        if not worked:
            _stop.wait(s.worker_poll_s)


def start_inline_thread() -> threading.Thread:
    t = threading.Thread(target=loop, args=("inline-thread",), daemon=True)
    t.start()
    return t


def main():  # pragma: no cover
    logging.basicConfig(level=logging.INFO, format='{"t":"%(asctime)s","lvl":"%(levelname)s","log":"%(name)s","msg":"%(message)s"}')
    signal.signal(signal.SIGTERM, lambda *_: _stop.set())
    signal.signal(signal.SIGINT, lambda *_: _stop.set())
    loop()


if __name__ == "__main__":  # pragma: no cover
    main()
