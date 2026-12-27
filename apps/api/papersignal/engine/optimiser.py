"""Signal Optimiser: constrained selection of topics to prepare within a time budget.

Two solvers are always run and compared:
* greedy baseline: highest value-per-hour first (with prerequisite bundling)
* 0/1 knapsack (dynamic programming over 15-minute units) on prerequisite bundles,
  followed by a repair pass that merges shared prerequisites and refills freed time.

Value depends on the chosen strategy. Coverage figures are historical (computed on the
analysed papers) and are reported as such, never as expected future marks.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .history import P, marks_coverage

UNIT = 0.25  # hours per DP slot
STRATEGIES = {
    "balanced": "Balance Signal Score with what you have not yet mastered.",
    "max_marks": "Maximise historical marks coverage.",
    "weak_topics": "Prioritise topics where your mastery is lowest.",
    "full_coverage": "Touch as much of the syllabus as possible.",
    "emergency": "Very little time: revise only the highest-value topics at revision depth.",
}


@dataclass
class TopicInput:
    key: str
    label: str
    hours: float  # full learning estimate from syllabus (or default)
    score: float  # Signal Score 0-100
    marks_share: float
    mastery: float = 0.0
    prerequisites: list[str] = field(default_factory=list)
    unit: str | None = None
    in_syllabus: bool = True


def effective_hours(t: TopicInput, strategy: str, revision_buffer: float) -> float:
    base = t.hours * (0.4 if strategy == "emergency" else 1.0)
    remaining = base * (1 - 0.85 * t.mastery)
    return round(max(remaining * (1 + revision_buffer), UNIT), 2)


def value(t: TopicInput, strategy: str, max_share: float) -> float:
    gap = 1 - t.mastery
    if not t.in_syllabus:
        return 0.0
    if strategy == "max_marks":
        return (t.marks_share / (max_share or 1)) * gap
    if strategy == "weak_topics":
        return gap**2 * (0.3 + 0.7 * t.score / 100)
    if strategy == "full_coverage":
        return 1.0 * gap + 0.05 * t.score / 100
    if strategy == "emergency":
        return (t.score / 100) ** 2 * gap
    return (t.score / 100) * gap


def _bundle(key: str, topics: dict[str, TopicInput], mastery_ok: float = 0.6) -> list[str]:
    """Topic plus any unmet prerequisites (transitively)."""
    out, stack = [], [key]
    while stack:
        k = stack.pop()
        if k in out or k not in topics:
            continue
        out.append(k)
        for pre in topics[k].prerequisites:
            if pre in topics and topics[pre].mastery < mastery_ok:
                stack.append(pre)
    return out


def optimise(
    topics: list[TopicInput],
    budget_hours: float,
    strategy: str = "balanced",
    revision_buffer: float = 0.15,
    history: list[P] | None = None,
    required: list[str] | None = None,
) -> dict:
    if strategy not in STRATEGIES:
        raise ValueError(f"unknown strategy {strategy}")
    tmap = {t.key: t for t in topics}
    max_share = max((t.marks_share for t in topics), default=0)
    cost = {t.key: effective_hours(t, strategy, revision_buffer) for t in topics}
    val = {t.key: value(t, strategy, max_share) for t in topics}
    candidates = [t.key for t in topics if val[t.key] > 0 or (required and t.key in required)]

    def bundle_cost(keys):
        return sum(cost[k] for k in set(keys))

    def bundle_value(keys):
        return sum(val[k] for k in set(keys))

    bundles = {k: _bundle(k, tmap) for k in candidates}

    # ---- greedy baseline
    def greedy():
        chosen: list[str] = []
        used = 0.0
        for k in required or []:
            for b in reversed(bundles.get(k, [k])):
                if b not in chosen:
                    chosen.append(b)
                    used += cost[b]
        order = sorted(candidates, key=lambda k: -(bundle_value(bundles[k]) / max(bundle_cost(bundles[k]), UNIT)))
        for k in order:
            add = [b for b in bundles[k] if b not in chosen]
            c = sum(cost[b] for b in add)
            if add and used + c <= budget_hours + 1e-9:
                chosen.extend(reversed(add))
                used += c
        return chosen

    # ---- knapsack DP on bundles + repair
    def knapsack():
        cap = int(budget_hours / UNIT + 1e-9)
        items = [(k, max(1, round(bundle_cost(bundles[k]) / UNIT)), bundle_value(bundles[k])) for k in candidates]
        n = len(items)
        dp = [[0.0] * (cap + 1) for _ in range(n + 1)]
        for i, (_, w, v) in enumerate(items, 1):
            row, prev = dp[i], dp[i - 1]
            for c in range(cap + 1):
                row[c] = prev[c]
                if w <= c and prev[c - w] + v > row[c]:
                    row[c] = prev[c - w] + v
        c = cap
        picked = []
        for i in range(n, 0, -1):
            if dp[i][c] != dp[i - 1][c]:
                picked.append(items[i - 1][0])
                c -= items[i - 1][1]
        chosen: list[str] = []
        for k in required or []:
            for b in reversed(bundles.get(k, [k])):
                if b not in chosen:
                    chosen.append(b)
        for k in picked:
            for b in reversed(bundles[k]):
                if b not in chosen:
                    chosen.append(b)
        # repair: drop lowest density until within budget, then refill greedily
        while bundle_cost(chosen) > budget_hours + 1e-9 and chosen:
            dependants = {pre for k in chosen for pre in bundles.get(k, [])[1:]}
            removable = [k for k in chosen if k not in dependants and k not in (required or [])] or chosen
            worst = min(removable, key=lambda k: val[k] / cost[k])
            chosen.remove(worst)
        used = bundle_cost(chosen)
        for k in sorted(candidates, key=lambda k: -(val[k] / cost[k])):
            add = [b for b in bundles[k] if b not in chosen]
            if add and used + sum(cost[b] for b in add) <= budget_hours + 1e-9:
                chosen.extend(reversed(add))
                used += sum(cost[b] for b in add)
        return chosen

    results = {}
    for name, fn in (("greedy", greedy), ("knapsack", knapsack)):
        chosen = fn()
        results[name] = {
            "selected": chosen,
            "hours": round(bundle_cost(chosen), 2),
            "objective": round(bundle_value(chosen), 4),
            "historical_marks_coverage": _hist_cov(history, set(chosen)),
        }
    best = "knapsack" if results["knapsack"]["objective"] >= results["greedy"]["objective"] - 1e-9 else "greedy"
    chosen = results[best]["selected"]
    order = _topological(chosen, tmap)
    reasons = {}
    dependants: dict[str, list[str]] = {}
    for k in chosen:
        for pre in bundles.get(k, [])[1:]:
            dependants.setdefault(pre, []).append(tmap[k].label)
    for t in topics:
        k = t.key
        if k in chosen:
            why = [f"Signal Score {t.score:.0f}", f"{cost[k]:.2f} h at your current mastery ({t.mastery * 100:.0f}%)"]
            if t.marks_share:
                why.append(f"{t.marks_share * 100:.1f}% of historical marks")
            if k in dependants:
                why.append("Prerequisite for " + ", ".join(sorted(set(dependants[k]))))
            if required and k in required:
                why.append("You marked it as required")
            reasons[k] = {"selected": True, "reasons": why}
        else:
            if not t.in_syllabus:
                why = "Not in the current syllabus."
            elif val[k] <= 0:
                why = "Already mastered for this strategy."
            else:
                why = f"Did not fit: needs {bundle_cost(bundles[k]):.2f} h including prerequisites; lower value per hour than selected topics."
            reasons[k] = {"selected": False, "reasons": [why]}
    total_hist = _hist_cov(history, {t.key for t in topics})
    return {
        "strategy": strategy,
        "strategy_text": STRATEGIES[strategy],
        "budget_hours": budget_hours,
        "revision_buffer": revision_buffer,
        "solver": best,
        "comparison": results,
        "order": order,
        "topics": {t.key: {"label": t.label, "hours": cost[t.key], "value": round(val[t.key], 4), **reasons[t.key]} for t in topics},
        "historical_marks_coverage": results[best]["historical_marks_coverage"],
        "max_possible_coverage": total_hist,
        "disclaimer": "Coverage is measured on past papers. It describes history, not the marks you will receive.",
    }


def _hist_cov(history: list[P] | None, selected: set[str]) -> float | None:
    if not history:
        return None
    vals = [marks_coverage(p, selected) for p in history]
    return round(sum(vals) / len(vals), 4)


def _topological(keys: list[str], tmap: dict[str, TopicInput]) -> list[str]:
    keyset = set(keys)
    out: list[str] = []
    seen: set[str] = set()

    def visit(k):
        if k in seen:
            return
        seen.add(k)
        for pre in tmap[k].prerequisites:
            if pre in keyset:
                visit(pre)
        out.append(k)

    for k in sorted(keys, key=lambda k: -tmap[k].score):
        visit(k)
    return out
