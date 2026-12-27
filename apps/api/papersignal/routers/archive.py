"""The Archive: subjects, syllabus, document upload/verification, jobs."""
from __future__ import annotations

import json
import re
from datetime import datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import storage
from ..config import get_settings
from ..db import get_db
from ..engine.extract import DocumentRejected, sniff_mime
from ..engine.text import answer_depth, classify_intent, normalize
from ..jobs import queue
from ..jobs.pipeline import enqueue_analysis, paper_label
from ..models import (
    AnalysisJob,
    AnalysisVersion,
    DocumentPage,
    ExamPaper,
    ExtractedQuestion,
    Subject,
    SyllabusUnit,
    SyllabusVersion,
    UsageRecord,
    User,
)
from ..security import audit, current_user, current_user_optional, limiter, sign, verify_signature
from ..services import get_subject, latest_analysis

router = APIRouter(prefix="/api", tags=["archive"])
SCHEMAS = {
    "part_abc_100": {"label": "Part A/B/C — 10×2 + 5×13 (either-or) + 1×15", "total": 100},
    "unit_wise_either_or": {"label": "Unit-wise either-or (5 units)", "total": 100},
    "board_sections": {"label": "Board exam sections (A–E)", "total": 80},
    "internal_50": {"label": "Internal assessment / cycle test (50 marks)", "total": 50},
    "mcq_only": {"label": "Objective / MCQ (competitive)", "total": None},
    "custom": {"label": "Custom", "total": None},
}


# ------------------------------------------------------------------ subjects
class SubjectIn(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    code: str | None = Field(default=None, max_length=40)
    institution: str | None = Field(default=None, max_length=255)
    exam_schema: str = "part_abc_100"
    exam_date: datetime | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")


class SubjectPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=255)
    code: str | None = Field(default=None, max_length=40)
    institution: str | None = None
    exam_schema: str | None = None
    exam_date: datetime | None = None
    score_weights: dict[str, float] | None = None


def subject_out(db: Session, s: Subject) -> dict:
    papers = db.scalar(select(func.count()).select_from(ExamPaper).where(ExamPaper.subject_id == s.id)) or 0
    av = latest_analysis(db, s.id, required=False)
    return {
        "id": s.id, "name": s.name, "code": s.code, "institution": s.institution, "exam_schema": s.exam_schema,
        "exam_schema_label": SCHEMAS.get(s.exam_schema, {}).get("label"), "exam_date": s.exam_date, "is_demo": s.is_demo,
        "color": s.color, "score_weights": s.score_weights, "papers": papers,
        "analysis": {"id": av.id, "version": av.version, "created_at": av.created_at, "questions": av.summary.get("question_count"),
                     "papers": av.summary.get("paper_count")} if av else None,
    }


@router.get("/exam-schemas")
def exam_schemas():
    return SCHEMAS


@router.get("/subjects")
def list_subjects(user: User = Depends(current_user), db: Session = Depends(get_db)):
    subs = db.scalars(select(Subject).where(Subject.owner_id == user.id).order_by(Subject.created_at)).all()
    return [subject_out(db, s) for s in subs]


@router.post("/subjects", status_code=201)
def create_subject(body: SubjectIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if body.exam_schema not in SCHEMAS:
        raise HTTPException(400, "Unknown exam schema.")
    if db.scalar(select(Subject).where(Subject.owner_id == user.id, Subject.name == body.name)):
        raise HTTPException(409, "You already have a subject with this name.")
    s = Subject(owner_id=user.id, **body.model_dump(exclude_none=True))
    db.add(s)
    db.commit()
    return subject_out(db, s)


@router.get("/subjects/{subject_id}")
def get_subject_route(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    return subject_out(db, get_subject(db, subject_id, user))


@router.patch("/subjects/{subject_id}")
def patch_subject(subject_id: str, body: SubjectPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    data = body.model_dump(exclude_unset=True)
    if "score_weights" in data and data["score_weights"] is not None:
        from ..engine.history import DEFAULT_WEIGHTS

        w = {k: float(v) for k, v in data["score_weights"].items() if k in DEFAULT_WEIGHTS and 0 <= float(v) <= 1}
        if sum(w.values()) <= 0:
            raise HTTPException(400, "At least one weight must be positive.")
        data["score_weights"] = w
    for k, v in data.items():
        setattr(s, k, v)
    db.commit()
    if "score_weights" in data:
        enqueue_analysis(db, s.id, user.id)
    return subject_out(db, s)


@router.delete("/subjects/{subject_id}")
def delete_subject(subject_id: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    for p in db.scalars(select(ExamPaper).where(ExamPaper.subject_id == s.id)):
        storage.delete(p.storage_key)
        storage.delete(f"{p.storage_key}.ocr.json")
    audit(db, user.id, "subject.delete", s.id, request)
    db.delete(s)
    db.commit()
    return {"deleted": True}


# ------------------------------------------------------------------ syllabus
class TopicIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    key: str | None = Field(default=None, max_length=120)
    keywords: list[str] = []
    hours: float | None = Field(default=None, ge=0, le=100)
    prerequisites: list[str] = []


class UnitIn(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    topics: list[TopicIn]


class SyllabusIn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    effective_year: int | None = Field(default=None, ge=1980, le=2100)
    units: list[UnitIn] | None = None
    text: str | None = Field(default=None, max_length=50_000)


UNIT_RE = re.compile(r"^\s*(?:unit|module|chapter)\s*[-–—:]?\s*([ivx]+|\d+)\b[\s:.\-–—]*(.*)$", re.I)
HOURS_RE = re.compile(r"(\d{1,2})\s*(?:hours?|hrs?|periods?|L)\b", re.I)


def parse_syllabus_text(text: str) -> list[dict]:
    """Parse a pasted syllabus: 'UNIT I  TITLE  9' lines followed by topic lists separated by – , ; ."""
    units: list[dict] = []
    cur = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        m = UNIT_RE.match(line)
        if m:
            hrs = HOURS_RE.search(line)
            title = HOURS_RE.sub("", m.group(2)).strip(" -–—:0123456789") or f"Unit {m.group(1).upper()}"
            cur = {"title": f"Unit {m.group(1).upper()} — {title.title() if title.isupper() else title}", "topics": [],
                   "_hours": float(hrs.group(1)) if hrs else None}
            units.append(cur)
            continue
        if cur is None:
            continue
        for part in re.split(r"\s+[–—-]\s+|;|,(?![^()]*\))|\.\s", line):
            part = part.strip(" .")
            if len(part) < 3:
                continue
            kws = [part]
            paren = re.findall(r"\(([^)]+)\)", part)
            name = re.sub(r"\([^)]*\)", "", part).strip()
            for p in paren:
                kws.extend(x.strip() for x in p.split(",") if x.strip())
            cur["topics"].append({"name": name[:200], "keywords": [k.lower() for k in kws if len(k) > 2]})
    for u in units:
        h = u.pop("_hours")
        if h and u["topics"]:
            for t in u["topics"]:
                t["hours"] = round(h / len(u["topics"]), 2)
    return [u for u in units if u["topics"]]


@router.post("/subjects/{subject_id}/syllabus", status_code=201)
def add_syllabus(subject_id: str, body: SyllabusIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    if body.units:
        units = [u.model_dump() for u in body.units]
    elif body.text:
        units = parse_syllabus_text(body.text)
        if not units:
            raise HTTPException(400, "Could not find units in the syllabus text. Use lines like 'UNIT I  Title' followed by topics.")
    else:
        raise HTTPException(400, "Provide units or syllabus text.")
    from ..engine.topics import slug

    sv = SyllabusVersion(subject_id=s.id, owner_id=user.id, label=body.label, effective_year=body.effective_year, raw_text=body.text or "")
    for i, u in enumerate(units):
        topics = []
        for t in u["topics"]:
            t = dict(t)
            t["key"] = t.get("key") or slug(t["name"])
            t["keywords"] = sorted({k.lower() for k in t.get("keywords", []) if k})
            topics.append(t)
        sv.units.append(SyllabusUnit(position=i + 1, title=u["title"], topics=topics))
    db.add(sv)
    db.commit()
    enqueue_analysis(db, s.id, user.id)
    return syllabus_out(sv)


def syllabus_out(sv: SyllabusVersion) -> dict:
    return {"id": sv.id, "label": sv.label, "effective_year": sv.effective_year, "source": sv.source,
            "units": [{"title": u.title, "position": u.position, "topics": u.topics} for u in sv.units]}


@router.get("/subjects/{subject_id}/syllabus")
def list_syllabus(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    return [syllabus_out(sv) for sv in db.scalars(select(SyllabusVersion).where(SyllabusVersion.subject_id == s.id).order_by(SyllabusVersion.effective_year))]


@router.delete("/syllabus/{syllabus_id}")
def delete_syllabus(syllabus_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    sv = db.get(SyllabusVersion, syllabus_id)
    if not sv or sv.owner_id != user.id:
        raise HTTPException(404, "Syllabus not found.")
    sid = sv.subject_id
    db.delete(sv)
    db.commit()
    enqueue_analysis(db, sid, user.id)
    return {"deleted": True}


# ------------------------------------------------------------------ upload
def paper_out(p: ExamPaper, job: AnalysisJob | None = None, detail: bool = False) -> dict:
    d = {
        "id": p.id, "subject_id": p.subject_id, "filename": p.filename, "mime": p.mime, "size_bytes": p.size_bytes, "status": p.status,
        "page_count": p.page_count, "ocr_pages": p.ocr_pages, "extraction_confidence": p.extraction_confidence, "verified": p.verified,
        "label": paper_label(p), "institution": p.institution, "board": p.board, "subject_name": p.subject_name,
        "subject_code": p.subject_code, "year": p.year, "month": p.month, "session": p.session, "duration_minutes": p.duration_minutes,
        "total_marks": p.total_marks, "metadata_confidence": p.metadata_confidence, "warnings": p.warnings, "created_at": p.created_at,
        "shared_to_community": p.shared_to_community,
    }
    if job:
        d["job"] = job_out(job)
    return d


def job_out(j: AnalysisJob) -> dict:
    return {"id": j.id, "kind": j.kind, "state": j.state, "progress": j.progress, "detail": j.stage_detail, "attempts": j.attempts,
            "max_attempts": j.max_attempts, "error": j.error, "dead_letter": j.dead_letter, "history": j.history, "result": j.result,
            "created_at": j.created_at, "updated_at": j.updated_at, "subject_id": j.subject_id, "paper_id": j.paper_id}


@router.post("/subjects/{subject_id}/papers", status_code=201)
async def upload_papers(subject_id: str, request: Request, files: list[UploadFile] = File(default=[]), ocr: str | None = Form(None),
                        upload_id: str | None = Form(None), upload_name: str | None = Form(None), upload_chunks: int | None = Form(None),
                        user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Upload files directly, or finish a chunked upload (upload_id/upload_name/upload_chunks) whose
    parts were sent to /uploads/chunk (serverless hosts cap request bodies at a few MB).
    `ocr` (optional) is JSON {filename: {pages: {"1": {width, height, lines: [{text, bbox, conf}]}}}}
    produced in the browser when the server has no OCR engine. It is untrusted text like the file itself."""
    s = get_settings()
    subject = get_subject(db, subject_id, user, write=True)
    if not limiter.check(f"upload:{user.id}", 30):
        raise HTTPException(429, "Upload limit reached. Try again in a minute.")
    max_bytes = s.max_upload_mb * 1024 * 1024
    items: list[tuple[str, bytes]] = []
    if upload_id:
        if not re.fullmatch(r"[a-f0-9]{32}", upload_id) or not upload_chunks or not (1 <= upload_chunks <= 64):
            raise HTTPException(400, "Invalid chunked upload.")
        parts = []
        for i in range(upload_chunks):
            part = storage.get_optional(f"{user.id}/upload-{upload_id}-{i}")
            if part is None:
                raise HTTPException(400, "A part of this upload is missing. Please upload the file again.")
            parts.append(part)
        for i in range(upload_chunks):
            storage.delete(f"{user.id}/upload-{upload_id}-{i}")
        data = b"".join(parts)
        if len(data) > max_bytes:
            raise HTTPException(400, f"File is larger than {s.max_upload_mb} MB.")
        items.append((upload_name or "document", data))
    if len(files) + len(items) > s.max_files_per_batch:
        raise HTTPException(400, f"Upload at most {s.max_files_per_batch} files at a time.")
    owned = db.scalar(select(func.count()).select_from(ExamPaper).where(ExamPaper.owner_id == user.id)) or 0
    client_ocr: dict = {}
    if ocr:
        if len(ocr) > 8 * 1024 * 1024:
            raise HTTPException(400, "OCR data is too large.")
        try:
            parsed = json.loads(ocr)
            client_ocr = parsed if isinstance(parsed, dict) else {}
        except ValueError:
            raise HTTPException(400, "OCR data is not valid JSON.") from None
    for f in files:
        items.append((f.filename or "document", await f.read(max_bytes + 1)))
    if not items:
        raise HTTPException(400, "No file was sent.")
    results = []
    for original_name, data in items:
        name = re.sub(r"[^\w.\- ()]+", "_", original_name)[:200]
        if len(data) > max_bytes:
            results.append({"filename": name, "status": "rejected", "error": f"File is larger than {s.max_upload_mb} MB."})
            continue
        if not data:
            results.append({"filename": name, "status": "rejected", "error": "File is empty."})
            continue
        try:
            mime = sniff_mime(data, name)
        except DocumentRejected as exc:
            results.append({"filename": name, "status": "rejected", "error": str(exc)})
            continue
        if owned >= s.max_documents_per_user:
            results.append({"filename": name, "status": "rejected", "error": "Document limit reached for your account."})
            continue
        digest = storage.checksum(data)
        dup = db.scalar(select(ExamPaper).where(ExamPaper.owner_id == user.id, ExamPaper.subject_id == subject.id, ExamPaper.checksum == digest))
        if dup:
            results.append({"filename": name, "status": "duplicate", "error": f"Identical to '{dup.filename}' already in this subject.", "paper_id": dup.id})
            continue
        elsewhere = db.scalar(select(ExamPaper).where(ExamPaper.owner_id == user.id, ExamPaper.checksum == digest))
        ext = {"application/pdf": ".pdf", "image/png": ".png", "image/jpeg": ".jpg"}.get(mime, ".docx")
        key = storage.put(user.id, data, ext)
        page_ocr = client_ocr.get(original_name) or client_ocr.get(name)
        if isinstance(page_ocr, dict):
            storage.put_at(f"{key}.ocr.json", json.dumps(page_ocr).encode())
        p = ExamPaper(owner_id=user.id, subject_id=subject.id, filename=name, mime=mime, size_bytes=len(data), checksum=digest, storage_key=key,
                      warnings=[f"The same file is also in another subject ('{elsewhere.filename}')."] if elsewhere else [])
        db.add(p)
        db.flush()
        db.add(UsageRecord(owner_id=user.id, kind="upload_bytes", quantity=len(data), detail={"paper": p.id}))
        db.commit()
        job, _ = queue.enqueue(db, "ingest", user.id, f"ingest:{p.id}", subject_id=subject.id, paper_id=p.id)
        owned += 1
        results.append({"filename": name, "status": "queued", "paper": paper_out(p, job)})
    audit(db, user.id, "papers.upload", subject.id, request, count=len(results))
    db.commit()
    return {"results": results}


@router.post("/uploads/chunk", status_code=201)
async def upload_chunk(upload_id: str = Form(...), index: int = Form(...), chunk: UploadFile = File(...),
                       user: User = Depends(current_user)):
    """One part of a chunked upload. Parts are private to the user and removed when the upload finishes."""
    s = get_settings()
    if not re.fullmatch(r"[a-f0-9]{32}", upload_id) or not (0 <= index < 64):
        raise HTTPException(400, "Invalid chunk.")
    if not limiter.check(f"chunk:{user.id}", 120):
        raise HTTPException(429, "Upload limit reached. Try again in a minute.")
    data = await chunk.read(4 * 1024 * 1024 + 1)
    if not data or len(data) > 4 * 1024 * 1024 or (index + 1) * 4 * 1024 * 1024 > s.max_upload_mb * 1024 * 1024 + 4 * 1024 * 1024:
        raise HTTPException(400, "Chunk is empty or too large.")
    storage.put_at(f"{user.id}/upload-{upload_id}-{index}", data)
    return {"index": index, "bytes": len(data)}


@router.get("/subjects/{subject_id}/papers")
def list_papers(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    papers = db.scalars(select(ExamPaper).where(ExamPaper.subject_id == s.id)).all()
    jobs = {j.paper_id: j for j in db.scalars(select(AnalysisJob).where(AnalysisJob.subject_id == s.id, AnalysisJob.kind == "ingest"))}
    out = [paper_out(p, jobs.get(p.id)) for p in papers]
    out.sort(key=lambda p: (p["year"] or 9999, p["month"] or "", p["filename"]))
    return out


def _paper(db: Session, paper_id: str, user: User | None, write: bool = False) -> ExamPaper:
    p = db.get(ExamPaper, paper_id)
    if not p:
        raise HTTPException(404, "Paper not found.")
    get_subject(db, p.subject_id, user, write)
    return p


@router.get("/papers/{paper_id}")
def get_paper(paper_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user)
    job = db.scalar(select(AnalysisJob).where(AnalysisJob.paper_id == p.id, AnalysisJob.kind == "ingest"))
    pages = db.scalars(select(DocumentPage).where(DocumentPage.paper_id == p.id).order_by(DocumentPage.page_number)).all()
    qs = db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == p.id).order_by(ExtractedQuestion.position)).all()
    d = paper_out(p, job)
    d["pages"] = [{"page_number": pg.page_number, "width": pg.width, "height": pg.height, "method": pg.method,
                   "ocr_confidence": pg.ocr_confidence, "lines": pg.lines} for pg in pages]
    d["questions"] = [question_out(q) for q in qs]
    viewer = user.id if user else "public"
    d["file_url"] = f"/api/papers/{p.id}/file?{sign(p.id, viewer)}"
    return d


def question_out(q: ExtractedQuestion) -> dict:
    return {"id": q.id, "position": q.position, "section": q.section, "number": q.number, "alternative": q.alternative, "sub_label": q.sub_label,
            "text": q.text, "marks": q.marks, "marks_source": q.marks_source, "page_number": q.page_number, "bbox": q.bbox,
            "confidence": q.confidence, "flags": q.flags, "intent": q.intent, "command_verbs": q.command_verbs, "answer_depth": q.answer_depth,
            "unit_hint": q.unit_hint, "confirmed": q.confirmed, "excluded": q.excluded, "user_edited": q.user_edited,
            "parent_id": q.parent_id, "group_id": q.group_id, "container": "container" in (q.flags or [])}


@router.get("/papers/{paper_id}/file")
def paper_file(paper_id: str, exp: int, sig: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user)
    viewer = user.id if user else "public"
    if not verify_signature(p.id, viewer, exp, sig):
        raise HTTPException(403, "This link has expired. Reopen the document.")
    return Response(storage.get(p.storage_key), media_type=p.mime, headers={
        "Content-Disposition": f'inline; filename="{p.filename}"', "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox"})


@router.get("/papers/{paper_id}/pages/{page}.png")
def page_image(paper_id: str, page: int, exp: int, sig: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    """Rasterised page for the verification viewer (rendered in the sandbox would be ideal; PyMuPDF render here is read-only)."""
    p = _paper(db, paper_id, user)
    viewer = user.id if user else "public"
    if not verify_signature(p.id, viewer, exp, sig):
        raise HTTPException(403, "This link has expired. Reopen the document.")
    data = storage.get(p.storage_key)
    if p.mime == "application/pdf":
        import pymupdf

        doc = pymupdf.open(stream=data, filetype="pdf")
        if not 1 <= page <= doc.page_count:
            raise HTTPException(404, "Page not found.")
        png = doc[page - 1].get_pixmap(matrix=pymupdf.Matrix(1.6, 1.6)).tobytes("png")
    elif p.mime.startswith("image/"):
        png = data
    else:
        raise HTTPException(404, "No page image for this document type.")
    return Response(png, media_type="image/png" if p.mime != "image/jpeg" else "image/jpeg", headers={"Cache-Control": "private, max-age=300"})


class PaperPatch(BaseModel):
    institution: str | None = None
    board: str | None = None
    subject_name: str | None = None
    subject_code: str | None = None
    year: int | None = Field(default=None, ge=1950, le=2100)
    month: str | None = None
    session: str | None = None
    duration_minutes: int | None = Field(default=None, ge=10, le=600)
    total_marks: int | None = Field(default=None, ge=1, le=1000)
    verified: bool | None = None


@router.patch("/papers/{paper_id}")
def patch_paper(paper_id: str, body: PaperPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user, write=True)
    data = body.model_dump(exclude_unset=True)
    edited = set((p.metadata_confidence or {}).get("_user_edited", []))
    for k, v in data.items():
        setattr(p, k, v)
        if k != "verified":
            edited.add(k)
    p.metadata_confidence = {**(p.metadata_confidence or {}), "_user_edited": sorted(edited)}
    if data.get("verified"):
        p.status = "ready"
        p.warnings = [w for w in p.warnings if "another subject" in w]
    db.commit()
    enqueue_analysis(db, p.subject_id, user.id)
    return paper_out(p)


@router.delete("/papers/{paper_id}")
def delete_paper(paper_id: str, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user, write=True)
    sid = p.subject_id
    for j in db.scalars(select(AnalysisJob).where(AnalysisJob.paper_id == p.id)):
        queue.cancel(db, j)
    storage.delete(p.storage_key)
    storage.delete(f"{p.storage_key}.ocr.json")
    audit(db, user.id, "paper.delete", p.id, request)
    db.delete(p)
    db.commit()
    enqueue_analysis(db, sid, user.id)
    return {"deleted": True}


@router.post("/papers/{paper_id}/retry")
def retry_paper(paper_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user, write=True)
    job = db.scalar(select(AnalysisJob).where(AnalysisJob.paper_id == p.id, AnalysisJob.kind == "ingest"))
    if job and job.state not in ("failed", "cancelled", "completed", "awaiting_verification"):
        raise HTTPException(409, "This paper is still processing.")
    if job:
        job.state = "failed"  # allow enqueue() to re-run with the same idempotency key
        db.commit()
    p.status = "queued"
    db.commit()
    job, _ = queue.enqueue(db, "ingest", user.id, f"ingest:{p.id}", subject_id=p.subject_id, paper_id=p.id)
    return job_out(job)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    j = db.get(AnalysisJob, job_id)
    if not j or j.owner_id != user.id:
        raise HTTPException(404, "Job not found.")
    queue.cancel(db, j)
    return job_out(j)


@router.post("/jobs/pump")
def pump_jobs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Serverless hosts have no background worker: the browser calls this while the user has
    jobs pending, and the request works through the queue for a bounded time. Jobs are
    claimed with SKIP LOCKED, so overlapping calls never run the same job twice."""
    import time

    from ..jobs.worker import run_once

    s = get_settings()
    if not s.job_pump_enabled:
        raise HTTPException(404, "Not available: a background worker processes jobs on this server.")
    if not limiter.check(f"pump:{user.id}", 30):
        raise HTTPException(429, "Too many requests.")
    queue.recover_stale(db)
    start, ran = time.time(), 0
    while time.time() - start < max(5.0, s.job_pump_budget_s - 90):
        if not run_once(f"pump:{user.id[:8]}"):
            break
        ran += 1
    pending = db.scalar(select(func.count()).select_from(AnalysisJob).where(
        AnalysisJob.owner_id == user.id, AnalysisJob.state.notin_(("completed", "failed", "cancelled")))) or 0
    return {"ran": ran, "pending": pending}


@router.get("/jobs")
def list_jobs(subject_id: str | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(AnalysisJob).where(AnalysisJob.owner_id == user.id)
    if subject_id:
        q = q.where(AnalysisJob.subject_id == subject_id)
    return [job_out(j) for j in db.scalars(q.order_by(AnalysisJob.created_at.desc()).limit(100))]


@router.get("/jobs/{job_id}")
def get_job(job_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    j = db.get(AnalysisJob, job_id)
    if not j or j.owner_id != user.id:
        raise HTTPException(404, "Job not found.")
    return job_out(j)


# ------------------------------------------------------------------ verification edits
class QuestionPatch(BaseModel):
    text: str | None = Field(default=None, min_length=1, max_length=5000)
    marks: float | None = Field(default=None, ge=0, le=100)
    unit_hint: str | None = Field(default=None, max_length=40)
    confirmed: bool | None = None
    excluded: bool | None = None
    section: str | None = Field(default=None, max_length=16)


def _question(db: Session, qid: str, user: User) -> ExtractedQuestion:
    q = db.get(ExtractedQuestion, qid)
    if not q or q.owner_id != user.id:
        raise HTTPException(404, "Question not found.")
    return q


@router.patch("/questions/{question_id}")
def patch_question(question_id: str, body: QuestionPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = _question(db, question_id, user)
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(q, k, v)
    if "text" in data:
        q.normalized_text = normalize(q.text)
        q.intent, q.command_verbs = classify_intent(q.text)
        q.flags = [f for f in q.flags if f not in ("very_short_text", "noisy_text", "low_ocr_confidence")]
    if "marks" in data:
        q.marks_source = "user"
        q.answer_depth = answer_depth(q.marks)
        q.flags = [f for f in q.flags if f != "marks_missing"]
    if {"text", "marks"} & data.keys():
        q.user_edited = True
        q.confidence = 1.0
    if data.get("confirmed"):
        q.flags = [f for f in q.flags if f == "container"]
        q.confidence = max(q.confidence, 0.95)
    db.commit()
    enqueue_analysis(db, q.subject_id, user.id)
    return question_out(q)


@router.post("/questions/{question_id}/merge-next")
def merge_next(question_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = _question(db, question_id, user)
    nxt = db.scalar(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == q.paper_id, ExtractedQuestion.position > q.position)
                    .order_by(ExtractedQuestion.position))
    if not nxt:
        raise HTTPException(400, "There is no following question to merge.")
    q.text = f"{q.text} {nxt.text}".strip()
    q.normalized_text = normalize(q.text)
    if q.marks is not None and nxt.marks is not None:
        q.marks = q.marks + nxt.marks
    q.marks = q.marks if q.marks is not None else nxt.marks
    q.user_edited = True
    q.intent, q.command_verbs = classify_intent(q.text)
    db.delete(nxt)
    db.commit()
    enqueue_analysis(db, q.subject_id, user.id)
    return question_out(q)


class SplitIn(BaseModel):
    at: int = Field(ge=1)
    marks_first: float | None = None
    marks_second: float | None = None


@router.post("/questions/{question_id}/split")
def split_question(question_id: str, body: SplitIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = _question(db, question_id, user)
    if body.at >= len(q.text):
        raise HTTPException(400, "Split point is outside the question text.")
    first, second = q.text[: body.at].strip(), q.text[body.at:].strip()
    if not first or not second:
        raise HTTPException(400, "Both parts must contain text.")
    for other in db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == q.paper_id, ExtractedQuestion.position > q.position)):
        other.position += 1
    q.text, q.normalized_text = first, normalize(first)
    q.intent, q.command_verbs = classify_intent(first)
    q.marks = body.marks_first if body.marks_first is not None else q.marks
    q.user_edited = True
    n = ExtractedQuestion(owner_id=q.owner_id, paper_id=q.paper_id, subject_id=q.subject_id, group_id=q.group_id, parent_id=q.parent_id,
                          position=q.position + 1, section=q.section, number=q.number, alternative=q.alternative,
                          sub_label=(q.sub_label or "") + "·2", text=second, normalized_text=normalize(second), marks=body.marks_second,
                          marks_source="user" if body.marks_second is not None else "missing", page_number=q.page_number,
                          bbox=q.bbox, confidence=1.0, flags=[] if body.marks_second is not None else ["marks_missing"], user_edited=True)
    n.intent, n.command_verbs = classify_intent(second)
    db.add(n)
    db.commit()
    enqueue_analysis(db, q.subject_id, user.id)
    return {"first": question_out(q), "second": question_out(n)}


@router.post("/papers/{paper_id}/confirm-all")
def confirm_all(paper_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _paper(db, paper_id, user, write=True)
    for q in db.scalars(select(ExtractedQuestion).where(ExtractedQuestion.paper_id == p.id)):
        q.confirmed = True
    p.verified = True
    p.status = "ready"
    db.commit()
    enqueue_analysis(db, p.subject_id, user.id)
    return paper_out(p)


@router.post("/subjects/{subject_id}/analyse")
def trigger_analysis(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    job = enqueue_analysis(db, s.id, user.id, force=True)
    if not job:
        raise HTTPException(409, "No extracted questions to analyse yet.")
    return job_out(job)


@router.get("/subjects/{subject_id}/analyses")
def list_analyses(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    return [{"id": a.id, "version": a.version, "created_at": a.created_at, "engine_version": a.engine_version,
             "embedding_provider": a.embedding_provider, "papers": len(a.paper_ids), "questions": a.summary.get("question_count"),
             "warnings": a.summary.get("warnings", [])}
            for a in db.scalars(select(AnalysisVersion).where(AnalysisVersion.subject_id == s.id).order_by(AnalysisVersion.version.desc()))]
