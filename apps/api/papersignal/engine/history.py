"""Historical statistics, the Signal Score and chronological backtesting.

Pure functions over plain records so the same code powers the live analysis, the
Exam Replay and the evaluation harness, and is unit-testable without a database.

Terminology kept deliberately distinct:
* appearances      = number of questions mapped to a topic (either-or alternatives each count)
* papers_with      = number of papers in which the topic appears at least once
* recurrence_rate  = papers_with / papers analysed
* marks_share      = marks of questions on the topic / marks offered, across papers
"""
from __future__ import annotations

import math
import random
import statistics
from collections import Counter, defaultdict
from dataclasses import dataclass, field

DEFAULT_WEIGHTS = {
    "recurrence": 0.30,
    "marks": 0.25,
    "recent": 0.15,
    "syllabus": 0.15,
    "consistency": 0.05,
    "mastery_gap": 0.10,
}
COMPONENT_TEXT = {
    "recurrence": "Share of analysed papers that contained this topic.",
    "marks": "Historical marks on this topic relative to the most heavily weighted topic.",
    "recent": "How often it appeared in the most recent papers.",
    "syllabus": "Teaching hours the official syllabus allots, relative to the largest topic.",
    "consistency": "How evenly it has appeared over time (long absences lower this; an absence never raises a score).",
    "mastery_gap": "How much of the topic you have not yet mastered, from your reviews and practice.",
}
ENGINE_VERSION = "signal-engine-1.0"


@dataclass
class Q:
    id: str
    paper_id: str
    marks: float
    topics: list[tuple[str, float]]  # (topic_key, weight) — primary first
    group_key: str | None = None
    section: str | None = None
    intent: str | None = None
    family: str | None = None
    alternative: str | None = None


@dataclass
class P:
    id: str
    t: float  # chronological key: year + (month-1)/12
    label: str
    session: str | None = None
    questions: list[Q] = field(default_factory=list)

    @property
    def offered_marks(self) -> float:
        return sum(q.marks for q in self.questions if q.marks)

    @property
    def answerable_marks(self) -> float:
        """Marks a candidate can actually score: one alternative per either-or group."""
        groups: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
        total = 0.0
        for q in self.questions:
            if q.group_key:
                groups[q.group_key][q.alternative or "?"] += q.marks or 0
            else:
                total += q.marks or 0
        return total + sum(max(a.values()) for a in groups.values())


def topic_stats(papers: list[P], recent_window: int | None = None) -> dict[str, dict]:
    papers = sorted(papers, key=lambda p: p.t)
    n = len(papers)
    if n == 0:
        return {}
    w = recent_window or max(2, min(4, math.ceil(n / 3)))
    recent_ids = {p.id for p in papers[-w:]}
    total_offered = sum(p.offered_marks for p in papers) or 1.0
    acc: dict[str, dict] = defaultdict(lambda: {
        "appearances": 0, "papers": set(), "marks": 0.0, "recent_papers": set(), "sections": Counter(),
        "sessions": Counter(), "intents": Counter(), "families": set(), "timeline": defaultdict(float), "question_ids": [],
    })
    order = {p.id: i for i, p in enumerate(papers)}
    for p in papers:
        for q in p.questions:
            for key, wt in q.topics:
                a = acc[key]
                a["appearances"] += 1
                a["papers"].add(p.id)
                a["marks"] += (q.marks or 0) * wt
                if p.id in recent_ids:
                    a["recent_papers"].add(p.id)
                a["sections"][q.section or "?"] += 1
                a["sessions"][p.session or "?"] += 1
                if q.intent:
                    a["intents"][q.intent] += 1
                if q.family:
                    a["families"].add(q.family)
                a["timeline"][p.id] += (q.marks or 0) * wt
                a["question_ids"].append(q.id)
    out = {}
    for key, a in acc.items():
        idx = sorted(order[pid] for pid in a["papers"])
        gaps = [b - a_ - 1 for a_, b in zip(idx, idx[1:])]
        longest_gap = max([idx[0]] + gaps + [n - 1 - idx[-1]]) if idx else n
        since_last = n - 1 - idx[-1] if idx else n
        out[key] = {
            "papers_analysed": n,
            "papers_with": len(a["papers"]),
            "appearances": a["appearances"],
            "recurrence_rate": round(len(a["papers"]) / n, 4),
            "marks_total": round(a["marks"], 2),
            "marks_share": round(a["marks"] / total_offered, 4),
            "marks_per_appearance": round(a["marks"] / a["appearances"], 2) if a["appearances"] else 0,
            "recent_window": w,
            "recent_rate": round(len(a["recent_papers"]) / w, 4),
            "last_seen": papers[idx[-1]].label if idx else None,
            "papers_since_last": since_last,
            "longest_gap": longest_gap,
            "mean_gap": round(statistics.mean(gaps), 2) if gaps else None,
            "consistency": round(1 - longest_gap / n, 4),
            "wording_diversity": round(len(a["families"]) / a["appearances"], 3) if a["appearances"] and a["families"] else None,
            "sections": dict(a["sections"]),
            "sessions": dict(a["sessions"]),
            "intents": dict(a["intents"]),
            "timeline": [{"paper_id": p.id, "label": p.label, "marks": round(a["timeline"].get(p.id, 0), 2)} for p in papers],
            "question_ids": a["question_ids"],
        }
    return out


def evidence_strength(n_papers: int, papers_with: int) -> tuple[str, str]:
    if n_papers < 4:
        return "insufficient", f"Only {n_papers} paper(s) analysed. Patterns from fewer than 4 papers are unreliable."
    if n_papers >= 8 and papers_with >= 3:
        return "strong", f"Based on {n_papers} papers; appeared in {papers_with}."
    if papers_with >= 2:
        return "moderate", f"Based on {n_papers} papers; appeared in {papers_with}."
    return "limited", f"Appeared in only {papers_with} of {n_papers} papers."


def signal_scores(
    stats: dict[str, dict],
    topic_keys: list[str],
    syllabus_hours: dict[str, float] | None = None,
    in_current_syllabus: set[str] | None = None,
    mastery: dict[str, float] | None = None,
    weights: dict[str, float] | None = None,
    n_papers: int | None = None,
) -> dict[str, dict]:
    """Signal Score: a transparent 0-100 preparation priority index. Not a probability."""
    w = {**DEFAULT_WEIGHTS, **(weights or {})}
    max_marks = max((s["marks_share"] for s in stats.values()), default=0) or 1
    max_hours = max((syllabus_hours or {}).values(), default=0) or None
    n_papers = n_papers or max((s["papers_analysed"] for s in stats.values()), default=0)
    out = {}
    for key in topic_keys:
        s = stats.get(key)
        comps: dict[str, float | None] = {}
        notes: list[str] = []
        if s:
            comps["recurrence"] = s["recurrence_rate"]
            comps["marks"] = s["marks_share"] / max_marks
            comps["recent"] = s["recent_rate"]
            comps["consistency"] = s["consistency"]
        else:
            comps.update(recurrence=0.0, marks=0.0, recent=0.0, consistency=0.0)
            notes.append("Not observed in any analysed paper.")
        if syllabus_hours and max_hours and key in syllabus_hours:
            comps["syllabus"] = syllabus_hours[key] / max_hours
        else:
            comps["syllabus"] = None
        if in_current_syllabus is not None and key not in in_current_syllabus:
            comps["syllabus"] = 0.0
            notes.append("Not in the latest official syllabus version. Its history may no longer be relevant.")
        if mastery is not None and key in mastery:
            comps["mastery_gap"] = 1 - mastery[key]
        else:
            comps["mastery_gap"] = None
        avail = {k: v for k, v in comps.items() if v is not None and w.get(k, 0) > 0}
        wsum = sum(w[k] for k in avail) or 1
        score = 100 * sum(w[k] * avail[k] for k in avail) / wsum
        missing = [k for k, v in comps.items() if v is None and w.get(k, 0) > 0]
        if missing:
            notes.append(
                "No data for: " + ", ".join(m.replace("_", " ") for m in missing)
                + ". Their weight was redistributed across the remaining factors."
            )
        strength, strength_text = evidence_strength(n_papers, s["papers_with"] if s else 0)
        out[key] = {
            "score": round(score, 1),
            "components": {
                k: {
                    "value": None if v is None else round(v, 4),
                    "weight": w.get(k, 0),
                    "effective_weight": round(w[k] / wsum, 4) if k in avail else 0,
                    "contribution": round(100 * w[k] * v / wsum, 2) if k in avail else 0,
                    "explanation": COMPONENT_TEXT[k],
                }
                for k, v in comps.items()
            },
            "evidence_strength": strength,
            "evidence_text": strength_text,
            "notes": notes,
            "is_probability": False,
        }
    ranked = sorted(out, key=lambda k: -out[k]["score"])
    for i, k in enumerate(ranked):
        out[k]["rank"] = i + 1
    return out


# ------------------------------------------------------------------ coverage
def marks_coverage(paper: P, selected: set[str]) -> float:
    """Fraction of answerable marks whose questions fall on selected topics.

    A question counts as covered when its primary topic is selected. For either-or
    groups the candidate picks the better-covered alternative, so the group contributes
    the covered marks of its best alternative.
    """
    denom = paper.answerable_marks or 1
    covered = 0.0
    groups: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for q in paper.questions:
        hit = bool(q.topics) and q.topics[0][0] in selected
        if q.group_key:
            alt = q.alternative or "?"
            groups[q.group_key][alt] += (q.marks or 0) if hit else 0
        elif hit:
            covered += q.marks or 0
    covered += sum(max(alts.values()) for alts in groups.values())
    return min(covered / denom, 1.0)


# ------------------------------------------------------------------ backtesting
def _rank(scores: dict[str, float]) -> list[str]:
    return [k for k, _ in sorted(scores.items(), key=lambda x: (-x[1], x[0]))]


def _ndcg(ranking: list[str], rel: dict[str, float], k: int) -> float:
    dcg = sum(rel.get(t, 0) / math.log2(i + 2) for i, t in enumerate(ranking[:k]))
    ideal = sorted(rel.values(), reverse=True)[:k]
    idcg = sum(r / math.log2(i + 2) for i, r in enumerate(ideal))
    return dcg / idcg if idcg else 0.0


def evaluate_ranking(ranking: list[str], target: P, k: int) -> dict:
    actual: dict[str, float] = defaultdict(float)
    for q in target.questions:
        if q.topics:
            actual[q.topics[0][0]] += q.marks or 0
    top = set(ranking[:k])
    hits = top & set(actual)
    return {
        "precision": len(hits) / k if k else 0,
        "recall": len(hits) / len(actual) if actual else 0,
        "marks_coverage": marks_coverage(target, top),
        "ndcg": _ndcg(ranking, actual, k),
    }


def backtest(
    papers: list[P],
    topic_keys_for: callable,
    syllabus_hours_for: callable | None = None,
    ks: tuple[int, ...] = (5, 8, 10),
    min_train: int = 4,
    weights: dict | None = None,
    random_trials: int = 200,
) -> dict:
    """Chronological evaluation: for each paper t (after min_train), score topics using only
    papers strictly earlier than t, then compare against what t actually contained."""
    papers = sorted(papers, key=lambda p: p.t)
    rows = []
    methods = ("signal_score", "historical_frequency", "recent_frequency", "uniform_random")
    rng = random.Random(11)
    for i, target in enumerate(papers):
        train = [p for p in papers if p.t < target.t]
        if len(train) < min_train:
            continue
        keys = topic_keys_for(target)
        st = topic_stats(train)
        hours = syllabus_hours_for(target) if syllabus_hours_for else None
        ss = signal_scores(st, keys, hours, set(keys), None, weights, len(train))
        rankings = {
            "signal_score": _rank({k: v["score"] for k, v in ss.items()}),
            "historical_frequency": _rank({k: st.get(k, {}).get("recurrence_rate", 0) for k in keys}),
            "recent_frequency": _rank({k: st.get(k, {}).get("recent_rate", 0) + 1e-3 * st.get(k, {}).get("recurrence_rate", 0) for k in keys}),
        }
        row = {"paper_id": target.id, "label": target.label, "train_papers": len(train), "topics_ranked": len(keys), "metrics": {}}
        for m, r in rankings.items():
            row["metrics"][m] = {k: evaluate_ranking(r, target, k) for k in ks}
        # uniform baseline = expectation over random orderings
        rand = {k: defaultdict(float) for k in ks}
        for _ in range(random_trials):
            r = keys[:]
            rng.shuffle(r)
            for k in ks:
                for mk, v in evaluate_ranking(r, target, k).items():
                    rand[k][mk] += v / random_trials
        row["metrics"]["uniform_random"] = {k: dict(rand[k]) for k in ks}
        rows.append(row)
    summary = {}
    for m in methods:
        summary[m] = {}
        for k in ks:
            vals = defaultdict(list)
            for r in rows:
                for mk, v in r["metrics"][m][k].items():
                    vals[mk].append(v)
            summary[m][str(k)] = {
                mk: {"mean": round(statistics.mean(v), 4), "std": round(statistics.pstdev(v), 4)} for mk, v in vals.items()
            }
    warnings = []
    if len(rows) < 5:
        warnings.append(f"Only {len(rows)} held-out paper(s) could be evaluated; results are not reliable.")
    return {
        "targets": len(rows),
        "min_train": min_train,
        "ks": list(ks),
        "summary": summary,
        "rows": [{**r, "metrics": {m: {str(k): v for k, v in d.items()} for m, d in r["metrics"].items()}} for r in rows],
        "warnings": warnings,
        "leakage_controls": [
            "Scores for a held-out paper use only papers dated strictly before it.",
            "Topic universe and syllabus hours come from the syllabus version in force for the held-out paper.",
            "Student mastery is excluded from backtests.",
            "Topic assignment is per question; the unsupervised text projection is fit without labels or outcomes.",
        ],
    }
