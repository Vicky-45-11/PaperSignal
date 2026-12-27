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


def run_extraction(data: bytes, filename: str, max_pages: int, ocr: bool, lang: str, timeout: int = 180,
                   client_ocr: bytes | None = None) -> dict:
    pkg_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    # The child gets the parent's import path explicitly (serverless hosts install packages
    # outside the standard site-packages) but none of its environment secrets.
    child_path = os.pathsep.join([pkg_root, *[p for p in sys.path if p and os.path.isdir(p)]])
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "PYTHONPATH": child_path, "OMP_THREAD_LIMIT": "1"}
    if "TESSDATA_PREFIX" in os.environ:
        env["TESSDATA_PREFIX"] = os.environ["TESSDATA_PREFIX"]
    args = [sys.executable, "-I", "-c", _CHILD, filename, str(max_pages), "1" if ocr else "0", lang]
    # -I ignores PYTHONPATH, so the child adds the package root itself (argv-free).
    try:
        proc = subprocess.run(
            args,
            # stdin: 10-digit length of the browser-OCR JSON, that JSON, then the document bytes.
            input=f"{len(client_ocr or b''):010d}".encode() + (client_ocr or b"") + data,
            capture_output=True,
            timeout=timeout,
            env=env,
            preexec_fn=_limits if os.name == "posix" and os.environ.get("PAPERSIGNAL_SANDBOX_RLIMITS", "1") == "1" else None,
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
sys.path[:0] = [p for p in os.environ["PYTHONPATH"].split(os.pathsep) if p]
from papersignal.engine.extract import extract_document, DocumentRejected
raw = sys.stdin.buffer.read()
n = int(raw[:10])
client_ocr = None
if n:
    try:
        client_ocr = json.loads(raw[10:10 + n])
    except ValueError:
        client_ocr = None
data = raw[10 + n:]
filename, max_pages, ocr, lang = sys.argv[1], int(sys.argv[2]), sys.argv[3] == "1", sys.argv[4]
try:
    res = extract_document(data, filename, max_pages=max_pages, ocr=ocr, lang=lang,
                           client_ocr=client_ocr if isinstance(client_ocr, dict) else None)
    print(json.dumps({"result": res}))
except DocumentRejected as e:
    print(json.dumps({"error": str(e), "rejected": True}))
except MemoryError:
    print(json.dumps({"error": "The document needed more memory than allowed."}))
except Exception as e:
    print(json.dumps({"error": "Parser failure: " + type(e).__name__}))
"""
