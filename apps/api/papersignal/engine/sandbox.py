"""Run document parsing in an isolated child process.

Parsers (MuPDF, Pillow, zip) are the most exposed attack surface in the product: they
read untrusted bytes. The worker therefore never parses in-process. The child gets:
  * an isolated interpreter (-I: no user site, no cwd on sys.path),
  * memory, CPU-time and file-size rlimits,
  * no inherited environment secrets,
  * a wall-clock timeout,
and talks to the parent only through stdin (raw bytes) and stdout (JSON).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys

MEM_LIMIT = 1024 * 1024 * 1024  # 1 GiB address space
CPU_LIMIT = 120  # seconds


class SandboxError(RuntimeError):
    pass


def _limits():  # pragma: no cover - runs in the child
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (MEM_LIMIT, MEM_LIMIT))
    resource.setrlimit(resource.RLIMIT_CPU, (CPU_LIMIT, CPU_LIMIT))
    resource.setrlimit(resource.RLIMIT_FSIZE, (50 * 1024 * 1024, 50 * 1024 * 1024))
    os.setsid()


def run_extraction(data: bytes, filename: str, max_pages: int, ocr: bool, lang: str, timeout: int = 180) -> dict:
    pkg_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "PYTHONPATH": pkg_root, "OMP_THREAD_LIMIT": "1"}
    if "TESSDATA_PREFIX" in os.environ:
        env["TESSDATA_PREFIX"] = os.environ["TESSDATA_PREFIX"]
    args = [sys.executable, "-I", "-c", _CHILD, filename, str(max_pages), "1" if ocr else "0", lang]
    # -I ignores PYTHONPATH, so the child adds the package root itself (argv-free).
    try:
        proc = subprocess.run(
            args,
            input=data,
            capture_output=True,
            timeout=timeout,
            env=env,
            preexec_fn=_limits if os.name == "posix" else None,
            cwd="/",
        )
    except subprocess.TimeoutExpired as exc:
        raise SandboxError("Document processing timed out.") from exc
    out = proc.stdout.decode("utf-8", "replace").strip().splitlines()
    if not out:
        raise SandboxError(f"Parser exited with code {proc.returncode}.")
    msg = json.loads(out[-1])
    if msg.get("error"):
        raise SandboxError(msg["error"]) if not msg.get("rejected") else _rejected(msg["error"])
    return msg["result"]


def _rejected(message: str):
    from .extract import DocumentRejected

    return DocumentRejected(message)


_CHILD = r"""
import json, os, sys
sys.path.insert(0, os.environ["PYTHONPATH"])
from papersignal.engine.extract import extract_document, DocumentRejected
data = sys.stdin.buffer.read()
filename, max_pages, ocr, lang = sys.argv[1], int(sys.argv[2]), sys.argv[3] == "1", sys.argv[4]
try:
    res = extract_document(data, filename, max_pages=max_pages, ocr=ocr, lang=lang)
    print(json.dumps({"result": res}))
except DocumentRejected as e:
    print(json.dumps({"error": str(e), "rejected": True}))
except MemoryError:
    print(json.dumps({"error": "The document needed more memory than allowed."}))
except Exception as e:
    print(json.dumps({"error": "Parser failure: " + type(e).__name__}))
"""
