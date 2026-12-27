"""Signal Engine read APIs: analysis, Observatory, topics, fingerprints, replay, evidence."""
from __future__ import annotations

import html
from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..engine.history import evaluate_ranking, signal_scores, topic_stats
from ..engine.text import tokens
from ..jobs.pipeline import enqueue_analysis
from ..models import AnalysisVersion, ExtractedQuestion, SyllabusVersion, TopicCluster, TopicCorrection, TopicRelationship, User
from ..security import audit, current_user, current_user_optional
from ..services import (
    assignment_evidence,
    families_of,
    get_subject,
    history_records,
    latest_analysis,
    mastery_map,
    question_rows,
    topics_of,
)

router = APIRouter(prefix="/api", tags=["intelligence"])


def topic_out(t: TopicCluster, mastery: dict | None = None) -> dict:
    st = t.stats or {}
    return {
        "key": t.key, "id": t.id, "label": t.label, "unit": t.unit, "unit_position": t.unit_position, "keywords": t.keywords,
        "source": t.source, "confidence": t.confidence, "hours": t.learning_hours,
        "stats": {k: v for k, v in st.items() if k not in ("question_ids",)},
        "score": t.score, "mastery": (mastery or {}).get(t.key),
    }


@router.get("/subjects/{subject_id}/analysis")
def analysis_summary(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    m = mastery_map(db, user.id if user and not s.is_demo else None, s.id)
    ts = topics_of(db, av)
    rels = db.scalars(select(TopicRelationship).where(TopicRelationship.analysis_id == av.id)).all()
    key_of = {t.id: t.key for t in ts}
    fams = families_of(db, av)
    # live re-score with the user's current mastery (history is fixed per version; mastery changes daily)
    if m:
        stats = {t.key: t.stats for t in ts if t.stats}
        hours = {t.key: t.learning_hours for t in ts if t.learning_hours}
        current = {t.key for t in ts if (t.score or {}).get("components", {}).get("syllabus", {}).get("value") != 0.0 or not t.score}
        rescored = signal_scores(stats, [t.key for t in ts], hours or None, current, m, s.score_weights, av.summary.get("paper_count"))
        for t in ts:
            t.score = rescored.get(t.key, t.score)
    return {
        "analysis": {"id": av.id, "version": av.version, "created_at": av.created_at, "engine_version": av.engine_version,
                     "embedding_provider": av.embedding_provider, "mode": av.summary.get("mode"), "warnings": av.summary.get("warnings", []),
                     "papers": av.summary.get("paper_count"), "questions": av.summary.get("question_count"),
                     "current_syllabus": av.summary.get("current_syllabus"), "unmapped": len(av.summary.get("unmapped", [])), "params": av.params},
        "topics": sorted([topic_out(t, m) for t in ts], key=lambda x: -(x["score"] or {}).get("score", 0)),
        "families": [{"key": f.key, "label": f.label, "topic": key_of.get(f.parent_id), "size": len(f.stats.get("members", [])),
                      "confidence": f.confidence} for f in fams],
        "relationships": [{"source": key_of.get(r.source_id), "target": key_of.get(r.target_id), "kind": r.kind, "verified": r.verified,
                           "weight": r.weight, "evidence": r.evidence} for r in rels],
        "drift": av.drift,
        "backtest": {k: v for k, v in (av.backtest or {}).items() if k != "rows"},
    }


@router.get("/subjects/{subject_id}/questions")
def query_questions(subject_id: str, topic: str | None = None, paper: str | None = None, unit: int | None = None, intent: str | None = None,
                    min_marks: float | None = None, max_marks: float | None = None, year_from: int | None = None, year_to: int | None = None,
                    family: str | None = None, q: str | None = None, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    rows = _filter(question_rows(db, av), topic=topic, paper=paper, unit=unit, intent=intent, min_marks=min_marks, max_marks=max_marks,
                   year_from=year_from, year_to=year_to)
    if family:
        rows = [r for r in rows if r["family"] == family]
    if q:
        from ..engine.retrieval import Doc, hybrid_search

        hits = hybrid_search(q, [Doc(r["id"], r["text"], "question", r) for r in rows], k=50)
        rows = [h[0].meta | {"match": h[2]} for h in hits]
    return rows


def _filter(rows, topic=None, paper=None, unit=None, intent=None, min_marks=None, max_marks=None, year_from=None, year_to=None, session=None):
    out = []
    for r in rows:
        if topic and not any(t["key"] == topic for t in r["topics"]):
            continue
        if paper and r["paper_id"] != paper:
            continue
        if unit and r["unit_position"] != unit:
            continue
        if intent and r["intent"] != intent:
            continue
        if min_marks is not None and (r["marks"] or 0) < min_marks:
            continue
        if max_marks is not None and (r["marks"] or 0) > max_marks:
            continue
        if year_from and (r["year"] or 0) < year_from:
            continue
        if year_to and (r["year"] or 9999) > year_to:
            continue
        if session and (r["session"] or "") != session:
            continue
        out.append(r)
    return out


@router.get("/subjects/{subject_id}/observatory")
def observatory(subject_id: str, year_from: int | None = None, year_to: int | None = None, session: str | None = None, unit: int | None = None,
                topic: str | None = None, min_marks: float | None = None, max_marks: float | None = None, intent: str | None = None,
                user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    """Every figure here is computed from the filtered question set; nothing is precomputed decoration."""
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    all_rows = question_rows(db, av)
    rows = _filter(all_rows, topic=topic, unit=unit, intent=intent, min_marks=min_marks, max_marks=max_marks,
                   year_from=year_from, year_to=year_to, session=session)
    ts = {t.key: t for t in topics_of(db, av)}
    recs = history_records(rows)
    stats = topic_stats(recs) if recs else {}
    papers = [{"id": p.id, "label": p.label, "t": p.t, "session": p.session, "offered_marks": p.offered_marks,
               "answerable_marks": p.answerable_marks, "questions": len(p.questions)} for p in recs]
    # timeline: marks per unit per paper
    unit_names = {t.unit_position: t.unit for t in ts.values() if t.unit_position}
    timeline = []
    for p in recs:
        per = defaultdict(float)
        for q in p.questions:
            for k, w in q.topics:
                per[ts[k].unit_position if k in ts and ts[k].unit_position else 0] += (q.marks or 0) * w
        timeline.append({"paper_id": p.id, "label": p.label, "units": {str(u): round(v, 2) for u, v in per.items()}})
    matrix = [{"topic": k, "label": ts[k].label if k in ts else k, "unit": ts[k].unit_position if k in ts else None,
               "cells": [{"paper_id": t["paper_id"], "marks": t["marks"]} for t in st["timeline"]],
               "papers_with": st["papers_with"], "appearances": st["appearances"]} for k, st in stats.items()]
    matrix.sort(key=lambda r: (r["unit"] or 99, -r["papers_with"]))
    marks_dist = Counter(r["marks"] for r in rows if r["marks"] is not None)
    unit_dist = defaultdict(float)
    for r in rows:
        for t in r["topics"]:
            if t["key"] in ts:
                unit_dist[ts[t["key"]].unit_position or 0] += (r["marks"] or 0) * t["weight"]
    intents_by_year = defaultdict(Counter)
    for r in rows:
        intents_by_year[r["year"]][r["intent"]] += 1
    n = len(recs)
    emerging, gaps = [], []
    for k, st in stats.items():
        if n >= 4 and st["recent_rate"] - st["recurrence_rate"] >= 0.2:
            emerging.append({"topic": k, "label": ts[k].label if k in ts else k, "recent_rate": st["recent_rate"], "overall_rate": st["recurrence_rate"]})
        if st["papers_since_last"] >= 3:
            gaps.append({"topic": k, "label": ts[k].label if k in ts else k, "papers_since_last": st["papers_since_last"], "last_seen": st["last_seen"]})
    current = {t.key for t in ts.values()}
    unseen = [{"topic": k, "label": t.label} for k, t in ts.items() if k not in stats and t.source == "syllabus"]
    fam_rows = defaultdict(list)
    for r in rows:
        if r["family"]:
            fam_rows[r["family"]].append(r)
    repeated = sorted(
        [{"family": f, "topic": rs[0]["topic"], "label": rs[0]["topic_label"], "count": len(rs), "papers": len({x["paper_id"] for x in rs}),
          "examples": [{"id": x["id"], "text": x["text"], "paper": x["paper_label"], "marks": x["marks"]} for x in rs[:4]]}
         for f, rs in fam_rows.items() if len({x["paper_id"] for x in rs}) >= 2],
        key=lambda x: -x["papers"])[:12]
    structure = []
    for p in recs:
        secs = defaultdict(lambda: {"questions": 0, "marks": 0.0})
        for q in p.questions:
            secs[q.section or "?"]["questions"] += 1
            secs[q.section or "?"]["marks"] += q.marks or 0
        structure.append({"paper_id": p.id, "label": p.label, "sections": dict(secs)})
    signatures = {}
    for st_ in structure:
        sig = tuple(sorted((k, v["questions"]) for k, v in st_["sections"].items()))
        signatures.setdefault(sig, []).append(st_["label"])
    from ..engine.history import evidence_strength

    strength, strength_text = evidence_strength(n, n)
    return {
        "filters": {"year_from": year_from, "year_to": year_to, "session": session, "unit": unit, "topic": topic,
                    "min_marks": min_marks, "max_marks": max_marks, "intent": intent},
        "sample": {"papers": n, "questions": len(rows), "evidence_strength": strength, "evidence_text": strength_text},
        "papers": papers, "units": {str(k): v for k, v in unit_names.items()}, "timeline": timeline, "matrix": matrix,
        "marks_distribution": [{"marks": k, "count": v} for k, v in sorted(marks_dist.items())],
        "unit_distribution": [{"unit": k, "label": unit_names.get(k, "Unmapped"), "marks": round(v, 2)} for k, v in sorted(unit_dist.items())],
        "intent_trends": [{"year": y, **dict(c)} for y, c in sorted(intents_by_year.items(), key=lambda x: x[0] or 0)],
        "emerging": sorted(emerging, key=lambda x: -(x["recent_rate"] - x["overall_rate"])),
        "gaps": sorted(gaps, key=lambda x: -x["papers_since_last"]),
        "gap_note": "A long absence is shown for awareness. PaperSignal does not treat absence as a reason a topic is 'due'.",
        "never_seen": unseen,
        "repeated_families": repeated,
        "structure": structure,
        "structure_variants": [{"sections": dict(k), "papers": v} for k, v in signatures.items()],
        "stats": {k: {kk: vv for kk, vv in v.items() if kk not in ("timeline", "question_ids")} for k, v in stats.items()},
        "all_years": sorted({r["year"] for r in all_rows if r["year"]}),
        "current_topics": sorted(current),
    }


@router.get("/subjects/{subject_id}/topics/{topic_key}")
def topic_detail(subject_id: str, topic_key: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    ts = {t.key: t for t in topics_of(db, av)}
    t = ts.get(topic_key)
    if not t:
        raise HTTPException(404, "Topic not found in the latest analysis.")
    rows = [r for r in question_rows(db, av) if any(x["key"] == topic_key for x in r["topics"])]
    fams = [f for f in families_of(db, av) if f.parent_id == t.id]
    rels = db.scalars(select(TopicRelationship).where(TopicRelationship.analysis_id == av.id,
                                                      (TopicRelationship.source_id == t.id) | (TopicRelationship.target_id == t.id))).all()
    key_of = {x.id: x.key for x in ts.values()}
    drift = [c for c in (av.drift or {}).get("changes", []) if c.get("topic") == topic_key]
    m = mastery_map(db, user.id if user and not s.is_demo else None, s.id)
    return {
        "topic": topic_out(t, m), "questions": rows,
        "families": [{"key": f.key, "label": f.label, "confidence": f.confidence, "members": f.stats.get("members", [])} for f in fams],
        "relationships": [{"other": key_of.get(r.target_id if r.source_id == t.id else r.source_id),
                           "other_label": ts[key_of[r.target_id if r.source_id == t.id else r.source_id]].label,
                           "direction": "out" if r.source_id == t.id else "in", "kind": r.kind, "verified": r.verified, "evidence": r.evidence} for r in rels],
        "drift": drift, "analysis_version": av.version,
    }


@router.get("/questions/{question_id}/fingerprint")
def fingerprint(question_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    q = db.get(ExtractedQuestion, question_id)
    if not q:
        raise HTTPException(404, "Question not found.")
    s = get_subject(db, q.subject_id, user)
    av = latest_analysis(db, s.id)
    rows = {r["id"]: r for r in question_rows(db, av)}
    r = rows.get(q.id)
    if not r:
        raise HTTPException(409, "This question is not in the latest analysis yet.")
    nb = av.summary.get("neighbours", {}).get(q.id, [])
    fam = next((f for f in families_of(db, av) if f.key == r["family"]), None)
    ev = assignment_evidence(db, av).get(q.id, [])
    return {
        "question": r, "concept": r["topic_label"], "intent": q.intent, "command_verbs": q.command_verbs, "answer_depth": q.answer_depth,
        "marks": q.marks, "topics": r["topics"], "assignment_evidence": ev,
        "variations": [rows[m] for m in (fam.stats.get("members", []) if fam else []) if m in rows and m != q.id],
        "similar": [{**rows[i], "similarity": sim} for i, sim in nb if i in rows],
        "similarity_note": "Similarity is an analytical estimate from text embeddings and shared terms, not a definitive judgement.",
        "source": {"paper_id": q.paper_id, "paper": r["paper_label"], "page": q.page_number, "number": q.number, "bbox": q.bbox},
    }


@router.get("/questions/compare")
def compare_questions(a: str, b: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    qa, qb = db.get(ExtractedQuestion, a), db.get(ExtractedQuestion, b)
    if not qa or not qb:
        raise HTTPException(404, "Question not found.")
    get_subject(db, qa.subject_id, user)
    get_subject(db, qb.subject_id, user)
    import re

    from ..engine.text import STOPWORDS, stem

    def spans(text, other_stems):
        out = []
        for m in re.finditer(r"\w[\w\-]*|\W+", text):
            w = m.group(0)
            st = stem(w.lower())
            out.append({"text": w, "shared": w.isalnum() and w.lower() not in STOPWORDS and st in other_stems})
        return out

    sa, sb = set(tokens(qa.text)), set(tokens(qb.text))
    from ..engine.embeddings import LsaHashProvider, hybrid_similarity

    av = latest_analysis(db, qa.subject_id, required=False)
    nb = dict(av.summary.get("neighbours", {}).get(a, [])) if av else {}
    sim = nb.get(b)
    if sim is None:
        res = LsaHashProvider().embed([qa.text, qb.text])
        sim = round(float(hybrid_similarity(res)[0, 1]), 3)
    return {"a": {"id": a, "text": qa.text, "intent": qa.intent, "marks": qa.marks, "spans": spans(qa.text, sb)},
            "b": {"id": b, "text": qb.text, "intent": qb.intent, "marks": qb.marks, "spans": spans(qb.text, sa)},
            "shared_terms": sorted(t for t in sa & sb if "_" not in t), "similarity": sim, "same_intent": qa.intent == qb.intent,
            "note": "Highlighted words share a stem. Similarity is an estimate; read both questions before treating them as the same ask."}


@router.get("/subjects/{subject_id}/replay")
def replay_index(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    return av.backtest or {}


@router.get("/subjects/{subject_id}/replay/{paper_id}")
def replay_paper(subject_id: str, paper_id: str, k: int = 8, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    """Exam Replay: reconstruct priorities from papers strictly before the chosen one, then reveal it."""
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    recs = history_records(question_rows(db, av))
    target = next((p for p in recs if p.id == paper_id), None)
    if not target:
        raise HTTPException(404, "Paper not in the latest analysis.")
    train = [p for p in recs if p.t < target.t]
    if len(train) < 2:
        raise HTTPException(409, f"Only {len(train)} earlier paper(s). Replay needs at least 2 earlier papers.")
    from ..engine.analyse import syllabus_for_year

    syl = db.scalars(select(SyllabusVersion).where(SyllabusVersion.subject_id == s.id)).all()
    sd = [{"label": x.label, "effective_year": x.effective_year, "units": [{"title": u.title, "topics": u.topics} for u in x.units]} for x in syl]
    sv = syllabus_for_year(sd, int(target.t))
    ts = {t.key: t for t in topics_of(db, av)}
    keys = [t["key"] for u in sv["units"] for t in u["topics"]] if sv else list(ts)
    hours = {t["key"]: t.get("hours") for u in sv["units"] for t in u["topics"] if t.get("hours")} if sv else None
    st = topic_stats(train)
    ss = signal_scores(st, keys, hours, set(keys), None, s.score_weights, len(train))
    rank = sorted(keys, key=lambda x: -ss[x]["score"])
    freq = sorted(keys, key=lambda x: -st.get(x, {}).get("recurrence_rate", 0))
    recent = sorted(keys, key=lambda x: -st.get(x, {}).get("recent_rate", 0))
    actual = defaultdict(float)
    for q in target.questions:
        if q.topics:
            actual[q.topics[0][0]] += q.marks or 0
    rows = [r for r in question_rows(db, av) if r["paper_id"] == paper_id]
    label = lambda x: ts[x].label if x in ts else x  # noqa: E731
    return {
        "paper": {"id": target.id, "label": target.label}, "train_papers": [p.label for p in train], "k": k,
        "prioritised": [{"topic": x, "label": label(x), "score": ss[x]["score"], "appeared": x in actual, "marks": actual.get(x, 0)} for x in rank[: max(k, 10)]],
        "actual_topics": [{"topic": x, "label": label(x), "marks": m, "rank": rank.index(x) + 1 if x in rank else None}
                          for x, m in sorted(actual.items(), key=lambda kv: -kv[1])],
        "missed": [{"topic": x, "label": label(x), "marks": m, "rank": rank.index(x) + 1 if x in rank else None} for x, m in actual.items() if x not in rank[:k]],
        "metrics": {"signal_score": evaluate_ranking(rank, target, k), "historical_frequency": evaluate_ranking(freq, target, k),
                    "recent_frequency": evaluate_ranking(recent, target, k)},
        "questions": rows,
        "caveat": "One replay shows how the method behaved on one past paper. It is not evidence that future papers will follow the same pattern.",
    }


@router.get("/subjects/{subject_id}/evidence")
def evidence_ledger(subject_id: str, topic: str | None = None, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    rows = question_rows(db, av)
    ev = assignment_evidence(db, av)
    if topic:
        rows = [r for r in rows if any(t["key"] == topic for t in r["topics"])]
    corrections = db.scalars(select(TopicCorrection).where(TopicCorrection.subject_id == s.id).order_by(TopicCorrection.created_at.desc())).all() if user and s.owner_id == user.id else []
    ts = topics_of(db, av)
    return {
        "analysis": {"id": av.id, "version": av.version, "engine_version": av.engine_version, "embedding_provider": av.embedding_provider,
                     "created_at": av.created_at, "params": av.params},
        "rows": [{**r, "evidence": ev.get(r["id"], [])} for r in rows],
        "topic_scores": [{"key": t.key, "label": t.label, "score": t.score, "stats": {k: v for k, v in (t.stats or {}).items() if k not in ("timeline", "question_ids")}} for t in ts],
        "corrections": [{"id": c.id, "question_id": c.question_id, "from": c.from_topic, "to": c.to_topic_key, "note": c.note,
                         "applied_in_version": c.applied_in_version, "created_at": c.created_at} for c in corrections],
    }


class ChallengeIn(BaseModel):
    question_id: str
    to_topic_key: str = Field(max_length=120)
    note: str | None = Field(default=None, max_length=1000)


@router.post("/subjects/{subject_id}/evidence/challenge", status_code=201)
def challenge(subject_id: str, body: ChallengeIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user, write=True)
    av = latest_analysis(db, s.id)
    q = db.get(ExtractedQuestion, body.question_id)
    if not q or q.subject_id != s.id:
        raise HTTPException(404, "Question not found.")
    ts = {t.key: t for t in topics_of(db, av)}
    if body.to_topic_key not in ts:
        raise HTTPException(400, "Unknown topic.")
    cur = next((r for r in question_rows(db, av) if r["id"] == q.id), None)
    c = TopicCorrection(owner_id=user.id, subject_id=s.id, question_id=q.id, from_topic=cur["topic"] if cur else None,
                        to_topic_key=body.to_topic_key, note=body.note)
    db.add(c)
    audit(db, user.id, "evidence.challenge", q.id, request, to=body.to_topic_key)
    db.commit()
    job = enqueue_analysis(db, s.id, user.id)
    return {"correction_id": c.id, "rerun_job": job.id if job else None}


@router.get("/subjects/{subject_id}/analyses/compare")
def compare_versions(subject_id: str, a: int, b: int, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    s = get_subject(db, subject_id, user)
    va = db.scalar(select(AnalysisVersion).where(AnalysisVersion.subject_id == s.id, AnalysisVersion.version == a))
    vb = db.scalar(select(AnalysisVersion).where(AnalysisVersion.subject_id == s.id, AnalysisVersion.version == b))
    if not va or not vb:
        raise HTTPException(404, "Version not found.")
    ta = {t.key: t for t in topics_of(db, va)}
    tb = {t.key: t for t in topics_of(db, vb)}
    rows = []
    for k in sorted(set(ta) | set(tb)):
        sa = (ta[k].score or {}).get("score") if k in ta else None
        sb = (tb[k].score or {}).get("score") if k in tb else None
        rows.append({"topic": k, "label": (tb.get(k) or ta.get(k)).label, "a": sa, "b": sb, "rank_a": (ta[k].score or {}).get("rank") if k in ta else None,
                     "rank_b": (tb[k].score or {}).get("rank") if k in tb else None,
                     "delta": round(sb - sa, 1) if sa is not None and sb is not None else None})
    return {"a": {"version": a, "papers": len(va.paper_ids), "questions": va.summary.get("question_count")},
            "b": {"version": b, "papers": len(vb.paper_ids), "questions": vb.summary.get("question_count")},
            "rows": sorted(rows, key=lambda r: -abs(r["delta"] or 0))}


@router.get("/subjects/{subject_id}/report", response_class=HTMLResponse)
def report(subject_id: str, user: User | None = Depends(current_user_optional), db: Session = Depends(get_db)):
    """Printable branded analysis report (browser 'Save as PDF')."""
    s = get_subject(db, subject_id, user)
    av = latest_analysis(db, s.id)
    ts = sorted(topics_of(db, av), key=lambda t: -(t.score or {}).get("score", 0))
    e = html.escape
    rows = "".join(
        f"<tr><td>{i + 1}</td><td>{e(t.label)}<div class=u>{e(t.unit or '')}</div></td><td class=n>{(t.score or {}).get('score', 0):.0f}</td>"
        f"<td class=n>{(t.stats or {}).get('papers_with', 0)}/{(t.stats or {}).get('papers_analysed', 0)}</td>"
        f"<td class=n>{(t.stats or {}).get('marks_share', 0) * 100:.1f}%</td><td>{e((t.score or {}).get('evidence_strength', ''))}</td></tr>"
        for i, t in enumerate(ts))
    warn = "".join(f"<li>{e(w)}</li>" for w in av.summary.get("warnings", []))
    demo = "<p class=demo>DEMONSTRATION DATA — synthetic papers for a fictional institution.</p>" if s.is_demo else ""
    return f"""<!doctype html><html><head><meta charset=utf-8><title>PaperSignal report — {e(s.name)}</title><meta name=robots content=noindex>
<style>body{{font:14px/1.5 Georgia,serif;color:#141916;background:#F4F1E8;max-width:860px;margin:40px auto;padding:0 24px}}
h1{{font-weight:400;font-size:40px;margin:0}}.k{{font:11px 'IBM Plex Mono',monospace;letter-spacing:.12em;text-transform:uppercase;color:#244D3D}}
table{{width:100%;border-collapse:collapse;margin-top:16px}}td,th{{border-bottom:1px solid #d6d3c8;padding:6px 4px;text-align:left;vertical-align:top}}
th{{font:11px monospace;text-transform:uppercase;color:#5b625d}}.n{{font-family:monospace;text-align:right}}.u{{font-size:11px;color:#6b726d}}
.demo{{border:1px solid #B99A60;padding:8px 12px;font:12px monospace}}footer{{margin-top:32px;font-size:12px;color:#5b625d;border-top:1px solid #141916;padding-top:8px}}
@media print{{body{{background:#fff}}}}</style></head><body>
<div class=k>PaperSignal · Analysis report · v{av.version}</div><h1>{e(s.name)}</h1>{demo}
<p>{av.summary.get('paper_count')} papers · {av.summary.get('question_count')} questions · engine {e(av.engine_version)} · embeddings {e(av.embedding_provider)}</p>
<h2>Signal Score ranking</h2><p>The Signal Score is a transparent preparation priority index (0–100). It is not a probability that a topic will appear.</p>
<table><tr><th>#</th><th>Topic</th><th>Score</th><th>Papers</th><th>Marks share</th><th>Evidence</th></tr>{rows}</table>
{('<h2>Limitations</h2><ul>' + warn + '</ul>') if warn else ''}
<footer>Generated by PaperSignal. Historical patterns describe past papers only; they do not guarantee future questions.</footer></body></html>"""
