from __future__ import annotations

import io
import json
import zipfile
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import storage
from ..config import get_settings
from ..db import get_db
from ..models import (
    AnswerDraft,
    ExamAttempt,
    ExamPaper,
    ExtractedQuestion,
    Feedback,
    Flashcard,
    FocusSession,
    MasteryRecord,
    MockExam,
    Notification,
    Profile,
    ReferenceDocument,
    RevisionEvent,
    StudyPlan,
    Subject,
    UsageRecord,
    User,
)
from ..security import (
    audit,
    auth_rate_limit,
    clear_session,
    create_token,
    current_user,
    current_user_optional,
    hash_password,
    set_session,
    verify_password,
)

router = APIRouter(prefix="/api", tags=["auth"])


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class SignupIn(Credentials):
    display_name: str | None = Field(default=None, max_length=120)
    accept_terms: bool
    age_confirmation: str = Field(pattern="^(adult|minor_with_consent)$")


def _user_out(u: User) -> dict:
    p = u.profile
    return {
        "id": u.id, "email": u.email, "role": u.role, "email_verified": u.email_verified,
        "profile": {
            "display_name": p.display_name if p else None, "institution_name": p.institution_name if p else None,
            "programme": p.programme if p else None, "semester": p.semester if p else None,
            "exam_system": p.exam_system if p else None, "language": p.language if p else "en",
            "daily_hours": p.daily_hours if p else 3, "onboarded": p.onboarded if p else False,
            "preferences": p.preferences if p else {},
        },
    }


@router.post("/auth/signup", dependencies=[Depends(auth_rate_limit)])
def signup(body: SignupIn, request: Request, response: Response, db: Session = Depends(get_db)):
    if not body.accept_terms:
        raise HTTPException(400, "Please accept the terms and privacy notice.")
    email = body.email.lower()
    if db.scalar(select(User).where(User.email == email)):
        # Same response shape as success would leak nothing extra here, but signup must tell the user.
        raise HTTPException(409, "An account with this email already exists. Try signing in.")
    if body.password.lower() in {"password", "password1", "12345678", "qwertyui"} or len(set(body.password)) < 4:
        raise HTTPException(400, "Choose a less common password.")
    role = "admin" if email in [e.lower() for e in get_settings().admin_emails] else "student"
    user = User(email=email, password_hash=hash_password(body.password), role=role)
    user.profile = Profile(display_name=body.display_name, is_minor_confirmed_consent=body.age_confirmation == "minor_with_consent")
    db.add(user)
    db.flush()
    audit(db, user.id, "auth.signup", user.id, request)
    db.commit()
    csrf = set_session(response, create_token(user))
    return {"user": _user_out(user), "csrf": csrf}


@router.post("/auth/login", dependencies=[Depends(auth_rate_limit)])
def login(body: Credentials, request: Request, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash) or not user.is_active:
        audit(db, user.id if user else None, "auth.login_failed", body.email.lower()[:3] + "***", request)
        db.commit()
        raise HTTPException(401, "Email or password is incorrect.")
    user.last_login_at = datetime.now(timezone.utc)
    audit(db, user.id, "auth.login", user.id, request)
    db.commit()
    csrf = set_session(response, create_token(user))
    return {"user": _user_out(user), "csrf": csrf, "token": create_token(user)}


@router.post("/auth/logout")
def logout(response: Response, user: User | None = Depends(current_user_optional)):
    clear_session(response)
    return {"ok": True}


@router.post("/auth/logout-everywhere")
def logout_all(response: Response, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.token_version += 1
    audit(db, user.id, "auth.logout_everywhere", user.id, request)
    db.commit()
    clear_session(response)
    return {"ok": True}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    return _user_out(user)


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    institution_name: str | None = Field(default=None, max_length=255)
    programme: str | None = Field(default=None, max_length=255)
    semester: int | None = Field(default=None, ge=1, le=12)
    exam_system: str | None = Field(default=None, pattern="^(university_semester|autonomous|cbse|state_board|competitive|internal)$")
    language: str | None = Field(default=None, pattern="^(en|ta|hi)$")
    daily_hours: float | None = Field(default=None, ge=0.25, le=14)
    onboarded: bool | None = None
    preferences: dict | None = None


@router.put("/profile")
def update_profile(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = user.profile or Profile(user_id=user.id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "preferences" and v is not None:
            allowed = {"theme", "reduced_motion", "sound", "density"}
            v = {kk: vv for kk, vv in v.items() if kk in allowed}
        setattr(p, k, v)
    user.profile = p
    db.commit()
    return _user_out(user)


@router.get("/account/export")
def export_data(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Everything PaperSignal stores about the user, as a ZIP of JSON files (plus original documents)."""
    def rows(model, **flt):
        objs = db.scalars(select(model).where(*[getattr(model, k) == v for k, v in flt.items()])).all()
        return [{c.name: _jsonable(getattr(o, c.name)) for c in model.__table__.columns if c.name != "password_hash"} for o in objs]

    data = {
        "user": _user_out(user), "subjects": rows(Subject, owner_id=user.id), "papers": rows(ExamPaper, owner_id=user.id),
        "questions": rows(ExtractedQuestion, owner_id=user.id), "study_plans": rows(StudyPlan, owner_id=user.id),
        "flashcards": rows(Flashcard, owner_id=user.id), "revision_events": rows(RevisionEvent, owner_id=user.id),
        "mock_exams": rows(MockExam, owner_id=user.id), "attempts": rows(ExamAttempt, owner_id=user.id),
        "mastery": rows(MasteryRecord, owner_id=user.id), "focus_sessions": rows(FocusSession, owner_id=user.id),
        "answers": rows(AnswerDraft, owner_id=user.id), "usage": rows(UsageRecord, owner_id=user.id),
        "notifications": rows(Notification, owner_id=user.id),
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("README.txt", "PaperSignal data export. JSON files contain every record linked to your account.\n")
        for k, v in data.items():
            z.writestr(f"{k}.json", json.dumps(v, indent=1, default=str))
        for p in db.scalars(select(ExamPaper).where(ExamPaper.owner_id == user.id)):
            try:
                z.writestr(f"documents/{p.id}_{p.filename}", storage.get(p.storage_key))
            except FileNotFoundError:
                pass
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/zip", headers={"Content-Disposition": 'attachment; filename="papersignal-export.zip"'})


def _jsonable(v):
    if isinstance(v, datetime):
        return v.isoformat()
    return v


class ConfirmPassword(BaseModel):
    password: str


@router.delete("/account/documents")
def delete_all_documents(body: ConfirmPassword, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(403, "Password is incorrect.")
    papers = db.scalars(select(ExamPaper).where(ExamPaper.owner_id == user.id)).all()
    for p in papers:
        storage.delete(p.storage_key)
        storage.delete(f"{p.storage_key}.ocr.json")
        db.delete(p)
    for r in db.scalars(select(ReferenceDocument).where(ReferenceDocument.owner_id == user.id)):
        storage.delete(r.storage_key)
        db.delete(r)
    audit(db, user.id, "account.delete_documents", user.id, request, count=len(papers))
    db.commit()
    return {"deleted": len(papers)}


@router.delete("/account")
def delete_account(body: ConfirmPassword, request: Request, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(403, "Password is incorrect.")
    uid = user.id
    for p in db.scalars(select(ExamPaper).where(ExamPaper.owner_id == uid)):
        storage.delete(p.storage_key)
        storage.delete(f"{p.storage_key}.ocr.json")
    storage.delete_owner(uid)
    db.execute(delete(Feedback).where(Feedback.owner_id == uid))
    db.delete(user)  # cascades to every owned row (ON DELETE CASCADE)
    audit(db, None, "account.deleted", uid, request)
    db.commit()
    clear_session(response)
    return {"deleted": True}
