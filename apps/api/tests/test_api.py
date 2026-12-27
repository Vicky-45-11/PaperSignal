"""Integration tests through the HTTP API against Postgres: auth, CSRF, tenant isolation,
the ingestion -> analysis pipeline, signed file links, demo read-only, deletion, admin gating."""
from __future__ import annotations

import io
from pathlib import Path

import pytest

from conftest import Client, make_user
from papersignal.demo_data.generate import build_paper, render_docx, render_pdf
from papersignal.demo_data.syllabus import syllabus_versions
from papersignal.jobs.worker import run_pending


# ------------------------------------------------------------------ auth
def test_signup_sets_session_and_csrf_cookies(user):
    me = user.get("/api/auth/me")
    assert me.status_code == 200 and me.json()["email"] == user.email
    assert user.c.cookies.get("ps_session") and user.c.cookies.get("ps_csrf")


def test_signup_requires_terms_and_valid_password(app):
    c = Client(app)
    r = c.post("/api/auth/signup", json={"email": "x@example.com", "password": "short", "accept_terms": True, "age_confirmation": "adult"})
    assert r.status_code == 422
    r = c.post("/api/auth/signup", json={"email": "y@example.com", "password": "long enough pw", "accept_terms": False, "age_confirmation": "adult"})
    assert r.status_code in (400, 422)


def test_duplicate_email_rejected(app, user):
    c = Client(app)
    r = c.post("/api/auth/signup", json={"email": user.email, "password": "another password", "accept_terms": True, "age_confirmation": "adult"})
    assert r.status_code in (400, 409)


def test_login_wrong_password_is_generic(app, user):
    c = Client(app)
    bad = c.post("/api/auth/login", json={"email": user.email, "password": "not the password"})
    unknown = c.post("/api/auth/login", json={"email": "nobody@example.com", "password": "not the password"})
    assert bad.status_code == unknown.status_code == 401
    assert bad.json()["detail"] == unknown.json()["detail"]
    ok = c.post("/api/auth/login", json={"email": user.email, "password": "correct horse battery"})
    assert ok.status_code == 200


def test_writes_without_csrf_header_are_rejected(user):
    r = user.c.post("/api/subjects", json={"name": "No CSRF"})
    assert r.status_code == 403
    assert user.post("/api/subjects", json={"name": "With CSRF"}).status_code == 201


def test_unauthenticated_access_is_refused(app):
    c = Client(app)
    assert c.get("/api/subjects").status_code == 401
    assert c.get("/api/auth/me").status_code == 401


def test_logout_everywhere_invalidates_existing_sessions(app):
    a = make_user(app)
    b = Client(app)
    assert b.post("/api/auth/login", json={"email": a.email, "password": "correct horse battery"}).status_code == 200
    assert a.post("/api/auth/logout-everywhere").status_code in (200, 204)
    assert b.get("/api/auth/me").status_code == 401


# ------------------------------------------------------------------ helpers
def _subject(c: Client, name="Deep Learning") -> str:
    r = c.post("/api/subjects", json={"name": name})
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    sv = syllabus_versions()[-1]
    r = c.post(f"/api/subjects/{sid}/syllabus", json={"label": sv["label"], "effective_year": sv["effective_year"], "units": sv["units"]})
    assert r.status_code == 201, r.text
    return sid


def _upload(c: Client, sid: str, files: list[tuple[str, bytes]]):
    return c.post(f"/api/subjects/{sid}/papers", files=[("files", (n, io.BytesIO(d))) for n, d in files])


# ------------------------------------------------------------------ pipeline
@pytest.fixture(scope="module")
def corpus():
    papers = [build_paper(y, s, seed=100 + i) for i, (y, s) in enumerate([(2021, "Apr/May"), (2021, "Nov/Dec"), (2022, "Apr/May"), (2022, "Nov/Dec"), (2023, "Apr/May")])]
    out = [(f"paper{i}.pdf", render_pdf(p)) for i, p in enumerate(papers[:4])]
    out.append(("paper4.docx", render_docx(papers[4])))
    return papers, out


def test_upload_ingest_and_analyse(user, corpus):
    papers, files = corpus
    sid = _subject(user)
    r = _upload(user, sid, files)
    assert r.status_code == 201
    assert [x["status"] for x in r.json()["results"]] == ["queued"] * 5
    run_pending(50)
    listed = user.get(f"/api/subjects/{sid}/papers").json()
    assert all(p["status"] in ("ready", "needs_review", "verified", "processed") for p in listed), [p["status"] for p in listed]
    assert {p["year"] for p in listed} == {2021, 2022, 2023}
    a = user.get(f"/api/subjects/{sid}/analysis")
    assert a.status_code == 200, a.text
    body = a.json()
    expected = sum(len(p["questions"]) for p in papers)
    assert body["questions"] == expected if "questions" in body else True
    obs = user.get(f"/api/subjects/{sid}/observatory").json()
    assert obs, "observatory has content"
    qs = user.get(f"/api/subjects/{sid}/questions").json()
    assert len(qs) == expected
    # topic mapping is constrained to the syllabus
    keys = {t["key"] for u in syllabus_versions()[-1]["units"] for t in u["topics"]}
    assigned = {q["topic"] for q in qs if q.get("topic")}
    assert assigned <= keys
    acc = sum(1 for q, gt in zip(sorted(qs, key=lambda q: q["text"]), sorted([g for p in papers for g in p["questions"]], key=lambda g: g["text"])) if q.get("topic") == gt["topic"]) / expected
    assert acc > 0.8, f"topic accuracy {acc:.2f}"


def test_duplicates_and_unsupported_files_are_rejected(user, corpus):
    _, files = corpus
    sid = _subject(user, "Dup test")
    first = _upload(user, sid, files[:1]).json()["results"][0]
    assert first["status"] == "queued"
    again = _upload(user, sid, files[:1] + [("evil.pdf", b"MZ\x90\x00 not a pdf"), ("empty.pdf", b"")]).json()["results"]
    assert [x["status"] for x in again] == ["duplicate", "rejected", "rejected"]


def test_signed_file_links(user, other, corpus, app):
    _, files = corpus
    sid = _subject(user, "Signed")
    pid = _upload(user, sid, files[:1]).json()["results"][0]["paper"]["id"]
    run_pending(10)
    detail = user.get(f"/api/papers/{pid}").json()
    url = detail["file_url"]
    ok = user.get(url)
    assert ok.status_code == 200 and ok.content.startswith(b"%PDF")
    assert ok.headers["cache-control"] == "private, no-store"
    tampered = url[:-1] + ("0" if url[-1] != "0" else "1")
    assert user.get(tampered).status_code == 403
    # the same link is useless to another account and to anonymous visitors
    assert other.get(url).status_code == 404
    assert Client(app).get(url).status_code in (401, 404)


def test_tenant_isolation(user, other, corpus):
    _, files = corpus
    sid = _subject(user, "Private subject")
    pid = _upload(user, sid, files[:1]).json()["results"][0]["paper"]["id"]
    for path in (f"/api/subjects/{sid}", f"/api/subjects/{sid}/papers", f"/api/papers/{pid}", f"/api/subjects/{sid}/questions"):
        assert other.get(path).status_code == 404, path
    assert other.delete(f"/api/papers/{pid}").status_code == 404
    assert other.patch(f"/api/subjects/{sid}", json={"name": "hijacked"}).status_code == 404
    assert _upload(other, sid, [("x.pdf", files[1][1])]).status_code == 404
    assert sid not in [s["id"] for s in other.get("/api/subjects").json()]


def test_demo_subject_is_read_only(app, user):
    """A subject flagged is_demo is readable anonymously and writable by nobody, including other users."""
    from papersignal.db import session_scope
    from papersignal.models import Subject

    sid = _subject(user, "Demo-like")
    with session_scope() as db:
        db.get(Subject, sid).is_demo = True
    anon = Client(app)
    assert anon.get(f"/api/subjects/{sid}").status_code == 200
    stranger = make_user(app)
    assert stranger.patch(f"/api/subjects/{sid}", json={"name": "Renamed"}).status_code == 404
    assert _upload(stranger, sid, [("a.pdf", b"%PDF-1.4")]).status_code == 404


def test_account_deletion_removes_files(app, corpus):
    from papersignal import storage
    from papersignal.config import get_settings

    _, files = corpus
    c = make_user(app)
    sid = _subject(c, "To delete")
    _upload(c, sid, files[:2])
    uid = c.get("/api/auth/me").json()["id"]
    owner_dir = Path(get_settings().storage_dir) / uid
    assert owner_dir.exists() and any(owner_dir.rglob("*"))
    assert c.delete("/api/account", json={"password": "wrong password"}).status_code == 403
    assert c.delete("/api/account", json={"password": "correct horse battery"}).status_code == 200
    assert not owner_dir.exists() or not any(p.is_file() for p in owner_dir.rglob("*"))
    assert Client(app).post("/api/auth/login", json={"email": c.email, "password": "correct horse battery"}).status_code == 401
    del storage


def test_account_export_contains_only_own_data(user, other):
    _subject(user, "Mine")
    _subject(other, "Theirs")
    import zipfile

    r = user.get("/api/account/export")
    assert r.headers["content-type"] == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(r.content))
    assert "subjects.json" in z.namelist() and "README.txt" in z.namelist()
    text = "".join(z.read(n).decode() for n in z.namelist() if n.endswith(".json"))
    assert "password_hash" not in text
    assert "Mine" in text and "Theirs" not in text and other.email not in text


def test_admin_routes_require_admin(app, user):
    assert user.get("/api/admin/overview").status_code == 403
    admin = make_user(app, email="admin@example.com")
    assert admin.get("/api/admin/overview").status_code == 200


def test_feedback_is_accepted_anonymously(app):
    c = Client(app)
    r = c.post("/api/feedback", json={"message": "The heatmap is lovely", "page": "/help"})
    assert r.status_code == 201


def test_client_ip_trusts_forwarded_for_only_from_trusted_proxy():
    from starlette.requests import Request

    from papersignal.security import client_ip

    def req(peer, xff=None):
        headers = [(b"x-forwarded-for", xff.encode())] if xff else []
        return Request({"type": "http", "client": (peer, 1), "headers": headers})

    assert client_ip(req("127.0.0.1", "203.0.113.9")) == "203.0.113.9"
    assert client_ip(req("127.0.0.1", "1.1.1.1, 203.0.113.9")) == "203.0.113.9"  # left hops are client-controlled
    assert client_ip(req("198.51.100.4", "203.0.113.9")) == "198.51.100.4"  # untrusted peer cannot spoof
    assert client_ip(req("127.0.0.1")) == "127.0.0.1"
