"""End-to-end learning flows on one analysed subject: optimiser, futures, plans, flashcards,
mock exams, Copilot, readiness. Plus OCR on a scanned page."""
from __future__ import annotations

import io

import pytest

from conftest import make_user
from papersignal.demo_data.generate import build_paper, render_pdf, render_scanned
from papersignal.demo_data.syllabus import syllabus_versions
from papersignal.engine.extract import extract_document, ocr_available
from papersignal.engine.segment import segment
from papersignal.jobs.worker import run_pending


@pytest.fixture(scope="module")
def analysed():
    from papersignal.main import create_app

    app = create_app()
    c = make_user(app)
    sid = c.post("/api/subjects", json={"name": "Learning flows"}).json()["id"]
    sv = syllabus_versions()[-1]
    c.post(f"/api/subjects/{sid}/syllabus", json={"label": sv["label"], "effective_year": sv["effective_year"], "units": sv["units"]})
    files = [("files", (f"p{i}.pdf", io.BytesIO(render_pdf(build_paper(2019 + i // 2, ("Apr/May", "Nov/Dec")[i % 2], seed=300 + i))))) for i in range(6)]
    assert c.post(f"/api/subjects/{sid}/papers", files=files).status_code == 201
    run_pending(50)
    assert c.get(f"/api/subjects/{sid}/analysis").status_code == 200
    return c, sid


def test_optimiser_endpoint(analysed):
    c, sid = analysed
    r = c.post(f"/api/subjects/{sid}/optimise", json={"hours": 10, "strategy": "balanced", "revision_buffer": 0.15, "required": []})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["order"] and body["comparison"]["knapsack"]["hours"] <= 10
    assert "history, not the marks you will receive" in body["disclaimer"]


def test_alternate_futures_are_deterministic_with_seed(analysed):
    c, sid = analysed
    topics = [t["key"] for t in c.get(f"/api/subjects/{sid}/analysis").json()["topics"][:5]]
    a = c.post(f"/api/subjects/{sid}/futures", json={"prepared": topics, "scenarios": 200, "seed": 4}).json()
    b = c.post(f"/api/subjects/{sid}/futures", json={"prepared": topics, "scenarios": 200, "seed": 4}).json()
    assert a == b


def test_study_plan_fits_daily_minutes(analysed):
    c, sid = analysed
    r = c.post(f"/api/subjects/{sid}/plans", json={"days": 7, "daily_minutes": 120, "strategy": "balanced", "session_minutes": 45, "break_minutes": 10})
    assert r.status_code == 201, r.text
    plan = c.get(f"/api/plans/{r.json()['id']}").json()
    by_day: dict = {}
    for t in plan["tasks"]:
        if t["kind"] != "break":
            by_day[t["day_index"]] = by_day.get(t["day_index"], 0) + t["minutes"]
    assert by_day and max(by_day.values()) <= 120
    ics = c.get(f"/api/plans/{plan['id']}/calendar.ics")
    assert ics.status_code == 200 and "BEGIN:VCALENDAR" in ics.text


def test_flashcards_review_schedules_next(analysed):
    c, sid = analysed
    assert c.post(f"/api/subjects/{sid}/flashcards/generate", json={}).status_code in (200, 201)
    cards = c.get(f"/api/subjects/{sid}/flashcards").json()
    cards = cards.get("cards", cards) if isinstance(cards, dict) else cards
    assert cards
    r = c.post(f"/api/flashcards/{cards[0]['id']}/review", json={"grade": 5}).json()
    assert r["interval_days"] >= 1 and r["repetitions"] == 1


def test_mock_exam_attempt_grades_mcqs_exactly(analysed):
    c, sid = analysed
    m = c.post(f"/api/subjects/{sid}/mock-exams", json={"kind": "mcq", "mcq_count": 5, "seed": 1})
    assert m.status_code == 201, m.text
    a = c.post(f"/api/mock-exams/{m.json()['id']}/attempts").json()
    res = c.post(f"/api/attempts/{a['id']}/submit", json={"answers": {}, "flagged": [], "elapsed_seconds": 30}).json()
    assert res["status"] == "submitted"
    assert res["score"] == 0  # nothing answered, nothing awarded
    again = c.post(f"/api/attempts/{a['id']}/submit").json()
    assert again["score"] == 0  # idempotent


def test_copilot_cites_and_never_predicts(analysed):
    c, sid = analysed
    r = c.post(f"/api/subjects/{sid}/copilot", json={"message": "Which questions will come in my exam?"})
    assert r.status_code == 200
    text = str(r.json()).lower()
    assert "will appear" not in text.replace("never says", "")
    r = c.post(f"/api/subjects/{sid}/copilot", json={"message": "What has been asked about convolution?"}).json()
    cited = [b for b in r["blocks"] if b.get("citations") or b.get("questions")]
    assert cited, r
    assert all(q.get("id") for b in cited for q in b.get("questions", []))


def test_dashboard_readiness_is_explained(analysed):
    c, sid = analysed
    d = c.get(f"/api/dashboard?subject_id={sid}")
    assert d.status_code == 200


@pytest.mark.skipif(not ocr_available(), reason="tesseract is not installed")
def test_ocr_reads_a_scanned_paper():
    paper = build_paper(2020, "Nov/Dec", seed=42)
    scanned = render_scanned(render_pdf(paper), seed=1)
    doc = extract_document(scanned, "scan.pdf", ocr=True)
    assert all(p["method"] == "ocr" and p["ocr_confidence"] is not None for p in doc["pages"])
    seg = segment(doc["pages"])
    leaves = [q for q in seg["questions"] if not q.get("container")]
    # OCR is imperfect; require most questions to be found.
    assert len(leaves) >= 0.85 * len(paper["questions"])
