"""Serverless hosting support: database file storage, browser OCR input, and the job pump."""
from __future__ import annotations

import io
import json

from PIL import Image

from papersignal.config import get_settings
from papersignal.demo_data.generate import build_paper, render_pdf
from papersignal.engine.extract import extract_document
from papersignal.engine.sandbox import run_extraction

from test_api import _subject


def _png(w=800, h=400) -> bytes:
    buf = io.BytesIO()
    Image.new("L", (w, h), 255).save(buf, "PNG")
    return buf.getvalue()


OCR = {"pages": {"1": {"width": 400, "height": 200, "lines": [
    {"text": "1. Define  learning rate.", "bbox": [10, 10, 200, 30], "conf": 0.91},
    {"text": "2. What is gradient clipping?", "bbox": [10, 40, 220, 60], "conf": 0.88},
    {"text": "", "bbox": [0, 0, 1, 1], "conf": 1},
]}}}


def test_browser_ocr_lines_are_used_and_rescaled():
    res = extract_document(_png(), "scan.png", client_ocr=OCR)
    page = res["pages"][0]
    assert page["method"] == "image-ocr"
    texts = [l["text"] for l in page["lines"]]
    assert texts == ["1. Define learning rate.", "2. What is gradient clipping?"]
    assert page["lines"][0]["bbox"] == [20.0, 20.0, 400.0, 60.0]  # 800px image / 400px OCR render


def test_browser_ocr_survives_the_sandbox_and_rejects_junk():
    res = run_extraction(_png(), "scan.png", 10, True, "eng", client_ocr=json.dumps(OCR).encode())
    assert len(res["pages"][0]["lines"]) == 2
    bad = {"pages": {"1": {"width": "x", "lines": [{"text": 5}]}}}
    res = run_extraction(_png(), "scan.png", 10, False, "eng", client_ocr=json.dumps(bad).encode())
    assert not any(l["text"] == "5" for l in res["pages"][0]["lines"])  # junk ignored, falls back to server OCR if any


def test_db_storage_backend_round_trip(monkeypatch):
    from papersignal import storage

    monkeypatch.setattr(get_settings(), "storage_backend", "db")
    key = storage.put("owner123", b"hello", ".pdf")
    assert storage.get(key) == b"hello"
    storage.put_at(f"{key}.ocr.json", b"{}")
    assert storage.get_optional(f"{key}.ocr.json") == b"{}"
    storage.delete(key)
    assert storage.get_optional(key) is None
    storage.delete_owner("owner123")
    assert storage.get_optional(f"{key}.ocr.json") is None


def test_capabilities_and_pump(app, user, monkeypatch):
    caps = user.get("/api/capabilities").json()
    assert set(caps) == {"server_ocr", "job_pump", "max_upload_mb", "upload_chunk_mb"}
    sid = _subject(user)
    assert user.post("/api/jobs/pump").status_code == 404  # off unless configured
    monkeypatch.setattr(get_settings(), "job_pump_enabled", True)
    monkeypatch.setattr(get_settings(), "storage_backend", "db")
    pdf = render_pdf(build_paper(2024, "Apr/May", seed=7))
    r = user.post(f"/api/subjects/{sid}/papers", files=[("files", ("p.pdf", io.BytesIO(pdf)))])
    assert r.status_code == 201, r.text
    out = user.post("/api/jobs/pump").json()
    assert out["ran"] >= 1 and out["pending"] == 0
    papers = user.get(f"/api/subjects/{sid}/papers").json()
    assert papers[0]["status"] in ("ready", "needs_review")


def test_chunked_upload(app, user):
    sid = _subject(user)
    pdf = render_pdf(build_paper(2023, "Nov/Dec", seed=11))
    uid = "ab" * 16
    half = len(pdf) // 2
    for i, part in enumerate([pdf[:half], pdf[half:]]):
        r = user.post("/api/uploads/chunk", data={"upload_id": uid, "index": str(i)}, files={"chunk": ("blob", io.BytesIO(part))})
        assert r.status_code == 201, r.text
    r = user.post(f"/api/subjects/{sid}/papers", data={"upload_id": uid, "upload_name": "big.pdf", "upload_chunks": "2"})
    assert r.status_code == 201, r.text
    assert r.json()["results"][0]["status"] == "queued"
    # parts are consumed; replaying the finish call fails cleanly
    r = user.post(f"/api/subjects/{sid}/papers", data={"upload_id": uid, "upload_name": "big.pdf", "upload_chunks": "2"})
    assert r.status_code == 400
    assert user.post("/api/uploads/chunk", data={"upload_id": "../x", "index": "0"}, files={"chunk": ("b", io.BytesIO(b"x"))}).status_code == 400
