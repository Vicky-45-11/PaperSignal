"""Strategy Room: optimiser, alternate futures, study plans, war room."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..engine.learning import build_plan, days_until, rebalance, simulate_futures
from ..engine.optimiser import STRATEGIES, TopicInput, optimise
from ..models import Flashcard, StudyPlan, StudyTask, User
from ..security import current_user, current_user_optional
from ..services import get_subject, history_records, latest_analysis, mastery_map, question_rows, recompute_mastery, topics_of

router = APIRouter(prefix="/api", tags=["strategy"])
DEFAULT_HOURS = 2.0


def _inputs(db, s, user):
    av = latest_analysis(db, s.id)
    ts = topics_of(db, av)
    m = mastery_map(db, user.id if user and not s.is_demo else None, s.id)
    rows = question_rows(db, av)
    in_current = {t.key for t in ts if not any("Not in the latest official syllabus" in n for n in (t.score or {}).get("notes", []))}
    inputs = [TopicInput(key=t.key, label=t.label, hours=t.learning_hours or DEFAULT_HOURS, score=(t.score or {}).get("score", 0),
                         marks_share=(t.stats or {}).get("marks_share", 0), mastery=m.get(t.key, 0.0),
                         prerequisites=[], unit=t.unit, in_syllabus=t.key in in_current) for t in ts]
    # prerequisites from verified relationships stored on topics via the syllabus
    from ..models import SyllabusVersion

    syl = db.scalars(select(SyllabusVersion).where(SyllabusVersion.subject_id == s.id)).all()
    pre = {}
    for sv in syl:
        for u in sv.units:
            for t in u.topics:
                pre[t.get("key")] = t.get("prerequisites", [])
    for i in inputs:
        i.prerequisites = [p for p in pre.get(i.key, []) if p in {x.key for x in inputs}]
    return av, ts, rows, inputs


class OptimiseIn(BaseModel):
    hours: float = Field(gt=0, le=500)
    strategy: str = "balanced"
    revision_buffer: float = Field(default=0.15, ge=0, le=1)
    required: list[str] = []


@router.post("/subjects/{subject_id}/optimise")
def run_optimiser(subject_id: str, body: OptimiseIn, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    if body.strategy not in STRATEGIES:
        raise HTTPException(400, "Unknown strategy.")
    av, ts, rows, inputs = _inputs(db, s, user)
    res = optimise(inputs, body.hours, body.strategy, body.revision_buffer, history_records(rows), body.required)
    res["analysis_version"] = av.version
    res["strategies"] = STRATEGIES
    return res


class FuturesIn(BaseModel):
    prepared: list[str]
    scenarios: int = Field(default=300, ge=50, le=2000)
    seed: int = 7


@router.post("/subjects/{subject_id}/futures")
def futures(subject_id: str, body: FuturesIn, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av, ts, rows, inputs = _inputs(db, s, user)
    current = [i for i in inputs if i.in_syllabus]
    units = defaultdict(list)
    for t in ts:
        if t.key in {c.key for c in current}:
            units[t.unit or "All"].append(t.key)
    emphasis = {t.key: (t.stats or {}).get("marks_share", 0) * 10 for t in ts}
    res = simulate_futures(dict(units), emphasis, set(body.prepared), body.scenarios, body.seed,
                           hours={t.key: t.learning_hours or DEFAULT_HOURS for t in ts})
    labels = {t.key: t.label for t in ts}
    for r in res["robust_additions"]:
        r["label"] = labels.get(r["topic"], r["topic"])
    res["most_uncovered"] = [{"topic": k, "label": labels.get(k, k), "scenarios": n} for k, n in res["most_uncovered"]]
    from ..engine.history import marks_coverage

    recs = history_records(rows)
    res["historical_coverage"] = round(sum(marks_coverage(p, set(body.prepared)) for p in recs) / len(recs), 4) if recs else None
    res["prep_hours"] = round(sum(t.learning_hours or DEFAULT_HOURS for t in ts if t.key in body.prepared), 1)
    res["labels"] = labels
    return res


# ------------------------------------------------------------------ study plans
class PlanIn(BaseModel):
    name: str | None = Field(default=None, max_length=255)
    days: int = Field(ge=1, le=90)
    daily_minutes: int = Field(ge=30, le=720)
    strategy: str = "balanced"
    start_date: datetime | None = None
    session_minutes: int = Field(default=50, ge=20, le=120)
    break_minutes: int = Field(default=10, ge=0, le=30)
    revision_offsets: list[int] = [1, 3, 7]
    required: list[str] = []


def plan_out(p: StudyPlan, labels: dict | None = None) -> dict:
    today = day_index(p)
    tasks = [{"id": t.id, "position": t.position, "day_index": t.day_index, "kind": t.kind, "topic_key": t.topic_key,
              "topic_label": t.topic_label, "objective": t.objective, "minutes": t.minutes, "question_ids": t.question_ids,
              "recall_prompt": t.recall_prompt, "practice_prompt": t.practice_prompt, "status": t.status, "locked": t.locked,
              "completed_at": t.completed_at} for t in sorted(p.tasks, key=lambda t: (t.day_index, t.position))]
    work = [t for t in tasks if t["kind"] != "break"]
    return {"id": p.id, "subject_id": p.subject_id, "name": p.name, "strategy": p.strategy, "days": p.days, "daily_minutes": p.daily_minutes,
            "start_date": p.start_date, "status": p.status, "today_index": today, "optimiser": p.optimiser_report, "settings": p.settings,
            "tasks": tasks, "completion": round(sum(t["status"] == "done" for t in work) / len(work), 3) if work else 0,
            "missed": sum(1 for t in work if t["status"] == "pending" and t["day_index"] < today)}


def day_index(p: StudyPlan) -> int:
    sd = p.start_date if p.start_date.tzinfo else p.start_date.replace(tzinfo=timezone.utc)
    return max(0, (datetime.now(timezone.utc).date() - sd.date()).days)


@router.post("/subjects/{subject_id}/plans", status_code=201)
def create_plan(subject_id: str, body: PlanIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    if body.strategy not in STRATEGIES:
        raise HTTPException(400, "Unknown strategy.")
    av, ts, rows, inputs = _inputs(db, s, user)
    study_fraction = body.session_minutes / (body.session_minutes + body.break_minutes)
    revision_reserve = 0.18 + (0.35 / body.days if body.days >= 3 else 0)
    budget_h = body.days * body.daily_minutes / 60 * study_fraction * (1 - revision_reserve)
    opt = optimise(inputs, round(budget_h, 2), body.strategy, 0.0, history_records(rows), body.required)
    tmap = {t.key: t for t in ts}
    qs_by_topic = defaultdict(list)
    for r in sorted(rows, key=lambda r: -(r["marks"] or 0)):
        if r["topic"]:
            qs_by_topic[r["topic"]].append({"id": r["id"], "text": r["text"], "marks": r["marks"]})
    plan_topics = [{"key": k, "label": tmap[k].label, "minutes": opt["topics"][k]["hours"] * 60, "questions": qs_by_topic[k],
                    "keywords": tmap[k].keywords} for k in opt["order"]]
    built = build_plan(plan_topics, body.days, body.daily_minutes, body.session_minutes, body.break_minutes, tuple(body.revision_offsets))
    p = StudyPlan(owner_id=user.id, subject_id=s.id, analysis_id=av.id, name=body.name or f"{body.days}-day {body.strategy.replace('_', ' ')} plan",
                  strategy=body.strategy, days=body.days, daily_minutes=body.daily_minutes,
                  start_date=body.start_date or datetime.now(timezone.utc), optimiser_report=opt,
                  settings={"session_minutes": body.session_minutes, "break_minutes": body.break_minutes, "revision_offsets": body.revision_offsets,
                            "unscheduled": [u["topic_label"] for u in built["unscheduled"]], "daily_load": built["daily_load"]})
    for old in db.scalars(select(StudyPlan).where(StudyPlan.owner_id == user.id, StudyPlan.subject_id == s.id, StudyPlan.status == "active")):
        old.status = "archived"
    for t in built["tasks"]:
        p.tasks.append(StudyTask(owner_id=user.id, position=t["position"], day_index=t["day_index"], kind=t["kind"], topic_key=t.get("topic_key"),
                                 topic_label=t.get("topic_label"), objective=t["objective"], minutes=t["minutes"], question_ids=t.get("question_ids", []),
                                 recall_prompt=t.get("recall_prompt"), practice_prompt=t.get("practice_prompt")))
    db.add(p)
    db.commit()
    return plan_out(p)


@router.get("/subjects/{subject_id}/plans")
def list_plans(subject_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    plans = db.scalars(select(StudyPlan).where(StudyPlan.owner_id == user.id, StudyPlan.subject_id == s.id).order_by(StudyPlan.created_at.desc())).all()
    return [{"id": p.id, "name": p.name, "status": p.status, "days": p.days, "strategy": p.strategy, "created_at": p.created_at,
             "completion": plan_out(p)["completion"]} for p in plans]


def _plan(db, plan_id, user) -> StudyPlan:
    p = db.get(StudyPlan, plan_id)
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Plan not found.")
    return p


@router.get("/plans/{plan_id}")
def get_plan(plan_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return plan_out(_plan(db, plan_id, user))


class TaskPatch(BaseModel):
    status: str | None = Field(default=None, pattern="^(pending|done|skipped)$")
    locked: bool | None = None
    day_index: int | None = Field(default=None, ge=0)
    minutes: int | None = Field(default=None, ge=5, le=240)


@router.patch("/tasks/{task_id}")
def patch_task(task_id: str, body: TaskPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    t = db.get(StudyTask, task_id)
    if not t or t.owner_id != user.id:
        raise HTTPException(404, "Task not found.")
    p = db.get(StudyPlan, t.plan_id)
    data = body.model_dump(exclude_unset=True)
    if "day_index" in data:
        if data["day_index"] >= p.days:
            raise HTTPException(400, "That day is outside the plan.")
        load = sum(x.minutes for x in p.tasks if x.day_index == data["day_index"] and x.id != t.id)
        if load + (data.get("minutes") or t.minutes) > p.daily_minutes:
            raise HTTPException(409, f"Day {data['day_index'] + 1} would exceed your {p.daily_minutes} available minutes.")
    for k, v in data.items():
        setattr(t, k, v)
    if data.get("status") == "done":
        t.completed_at = datetime.now(timezone.utc)
    if t.topic_key and "status" in data:
        recompute_mastery(db, user.id, p.subject_id, t.topic_key)
    db.commit()
    return plan_out(p)


class DailyIn(BaseModel):
    daily_minutes: int | None = Field(default=None, ge=30, le=720)


@router.post("/plans/{plan_id}/rebalance")
def rebalance_plan(plan_id: str, body: DailyIn | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _plan(db, plan_id, user)
    if body and body.daily_minutes:
        p.daily_minutes = body.daily_minutes
    today = min(day_index(p), p.days - 1)
    tasks = [{"id": t.id, "status": t.status, "locked": t.locked, "kind": t.kind, "day_index": t.day_index, "position": t.position,
              "minutes": t.minutes} for t in p.tasks]
    res = rebalance(tasks, today, p.days, p.daily_minutes)
    by_id = {t.id: t for t in p.tasks}
    for t in res["tasks"]:
        by_id[t["id"]].day_index = t["day_index"]
        by_id[t["id"]].status = t["status"]
    for t in p.tasks:  # drop breaks; they are re-derived on the client between long blocks
        if t.kind == "break" and t.status == "pending":
            db.delete(t)
    db.commit()
    db.refresh(p)
    out = plan_out(p)
    out["rebalance"] = {"moved": res["moved"], "dropped": [{"id": d["id"], "kind": d["kind"]} for d in res["dropped"]]}
    return out


@router.get("/plans/{plan_id}/calendar.ics")
def plan_ics(plan_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _plan(db, plan_id, user)
    start = p.start_date if p.start_date.tzinfo else p.start_date.replace(tzinfo=timezone.utc)
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PaperSignal//Study Plan//EN", "CALSCALE:GREGORIAN"]
    cursor = defaultdict(lambda: 18 * 60)  # default 18:00 start each day, sequential blocks
    for t in sorted(p.tasks, key=lambda t: (t.day_index, t.position)):
        day = start.date() + timedelta(days=t.day_index)
        st = cursor[t.day_index]
        cursor[t.day_index] += t.minutes
        dt0 = datetime(day.year, day.month, day.day, st // 60 % 24, st % 60)
        dt1 = dt0 + timedelta(minutes=t.minutes)
        summary = (t.objective or t.kind).replace(",", "\\,").replace(";", "\\;")[:120]
        lines += ["BEGIN:VEVENT", f"UID:{t.id}@papersignal", f"DTSTAMP:{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}",
                  f"DTSTART:{dt0:%Y%m%dT%H%M%S}", f"DTEND:{dt1:%Y%m%dT%H%M%S}", f"SUMMARY:{summary}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return Response("\r\n".join(lines), media_type="text/calendar", headers={"Content-Disposition": 'attachment; filename="papersignal-plan.ics"'})


@router.get("/subjects/{subject_id}/war-room")
def war_room(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av, ts, rows, inputs = _inputs(db, s, user)
    m = {i.key: i.mastery for i in inputs}
    ranked = sorted(ts, key=lambda t: -(t.score or {}).get("score", 0))
    current = [t for t in ranked if any(i.key == t.key and i.in_syllabus for i in inputs)]
    groups = defaultdict(list)
    for t in current[:10]:
        groups[t.unit or "Topics"].append({"key": t.key, "label": t.label, "score": (t.score or {}).get("score"), "mastery": m.get(t.key, 0)})
    top_keys = {t.key for t in current[:10]}
    defs = [r for r in rows if r["topic"] in top_keys and r["intent"] == "define" and (r["marks"] or 0) <= 2]
    seen, essentials = set(), []
    for r in defs:
        if r["text"] not in seen:
            seen.add(r["text"])
            essentials.append({"id": r["id"], "text": r["text"], "topic": r["topic_label"]})
    longs = sorted([r for r in rows if r["topic"] in top_keys and (r["marks"] or 0) >= 10], key=lambda r: -(r["year"] or 0))
    seen, long_out = set(), []
    for r in longs:
        if r["family"] not in seen:
            seen.add(r["family"])
            long_out.append({"id": r["id"], "text": r["text"], "marks": r["marks"], "paper": r["paper_label"], "topic": r["topic_label"]})
    formulas = [r for r in rows if r["topic"] in top_keys and r["intent"] in ("derive", "apply")]
    due = 0
    if user and not s.is_demo:
        due = len(db.scalars(select(Flashcard).where(Flashcard.owner_id == user.id, Flashcard.subject_id == s.id,
                                                    Flashcard.due_at <= datetime.now(timezone.utc), Flashcard.suspended.is_(False))).all())
    remaining = days_until(s.exam_date)
    weakest = sorted([t for t in current[:10]], key=lambda t: m.get(t.key, 0))
    nxt = None
    if due:
        nxt = {"kind": "flashcards", "text": f"Review {due} due flashcard(s) — about {max(5, due // 2)} minutes.", "link": "/app/flashcards"}
    elif weakest:
        t = weakest[0]
        nxt = {"kind": "topic", "text": f"Revise {t.label}: highest priority with the lowest recorded mastery.", "link": f"/app/topics/{t.key}"}
    plan = []
    if remaining is not None and remaining <= 1.5:
        plan = ["Spend 60–90 minutes on the top three topic groups using the essential definitions below.",
                "Write one long answer from memory, then compare with your notes.", "Stop studying at a reasonable hour and sleep. Rest helps recall."]
    return {
        "exam_date": s.exam_date, "days_remaining": None if remaining is None else round(remaining, 1),
        "next_action": nxt, "groups": [{"unit": u, "topics": v} for u, v in groups.items()],
        "essential_definitions": essentials[:12], "long_answers": long_out[:8],
        "formula_questions": [{"id": r["id"], "text": r["text"], "topic": r["topic_label"]} for r in formulas[:6]],
        "uncovered": [{"key": t.key, "label": t.label} for t in current if m.get(t.key, 0) < 0.2][:10],
        "flashcards_due": due, "emergency_plan": plan,
        "wellbeing": "Short, focused sessions with breaks beat cramming. Get proper sleep before the exam.",
    }
