"""Study planning, spaced repetition, scenario simulation, mock exams and advisory grading."""
from __future__ import annotations

import math
import random
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from .text import normalize, tokens

# ============================================================ study planner
REVISION_OFFSETS = (1, 3, 7)


def build_plan(
    topics: list[dict],
    days: int,
    daily_minutes: int,
    session_minutes: int = 50,
    break_minutes: int = 10,
    revision_offsets: tuple[int, ...] = REVISION_OFFSETS,
    revision_minutes: int = 15,
) -> dict:
    """topics: ordered [{key, label, minutes, questions:[{id,text,marks}], keywords:[...]}].

    Never schedules more than daily_minutes on a day (breaks count against the day).
    Returns tasks plus anything that could not be scheduled, so nothing is silently dropped.
    """
    cap = [daily_minutes] * days
    tasks: list[dict] = []
    revisions: dict[int, list[dict]] = defaultdict(list)
    learn_queue: list[dict] = []
    for t in topics:
        remaining = max(int(round(t["minutes"] / 5) * 5), 15)
        n = math.ceil(remaining / session_minutes)
        for i in range(n):
            mins = min(session_minutes, remaining)
            remaining -= mins
            last = i == n - 1
            qs = t.get("questions", [])[:3]
            learn_queue.append({
                "kind": "learn", "topic_key": t["key"], "topic_label": t["label"], "minutes": mins,
                "objective": (f"Study {t['label']} (part {i + 1} of {n})" if n > 1 else f"Study {t['label']}")
                + (": " + ", ".join(t.get("keywords", [])[:4]) if t.get("keywords") else ""),
                "question_ids": [q["id"] for q in qs] if last else [],
                "recall_prompt": f"Without notes, write the key ideas of {t['label']} in five lines." if last else None,
                "practice_prompt": ("Answer: " + qs[0]["text"]) if last and qs else None,
                "_last": last,
            })
    # reserve a buffer on the final day for mixed practice when the plan spans 3+ days
    reserve_last = int(daily_minutes * 0.35) if days >= 3 else 0
    if reserve_last:
        cap[-1] -= reserve_last
    unscheduled: list[dict] = []
    day = 0
    since_break = 0
    for d in range(days):
        since_break = 0
        # revisions due today first (they are short and protect retention)
        for r in revisions.get(d, []):
            if cap[d] >= r["minutes"]:
                tasks.append({**r, "day_index": d})
                cap[d] -= r["minutes"]
            elif d + 1 < days:
                revisions[d + 1].append(r)
        while learn_queue and cap[d] >= min(learn_queue[0]["minutes"], cap[d] + 1):
            item = learn_queue[0]
            need = item["minutes"] + (break_minutes if since_break >= session_minutes else 0)
            if need > cap[d]:
                break
            if since_break >= session_minutes:
                tasks.append({"kind": "break", "topic_key": None, "topic_label": None, "minutes": break_minutes,
                              "objective": "Short break: stand up, water, no screens.", "day_index": d, "question_ids": []})
                cap[d] -= break_minutes
                since_break = 0
            learn_queue.pop(0)
            last = item.pop("_last")
            tasks.append({**item, "day_index": d})
            cap[d] -= item["minutes"]
            since_break += item["minutes"]
            if last:
                for off in revision_offsets:
                    if d + off < days:
                        revisions[d + off].append({
                            "kind": "revise", "topic_key": item["topic_key"], "topic_label": item["topic_label"],
                            "minutes": revision_minutes, "objective": f"Active recall: {item['topic_label']}",
                            "question_ids": item["question_ids"][:1],
                            "recall_prompt": f"Recall and self-test {item['topic_label']} before checking notes.",
                            "practice_prompt": None,
                        })
        day = d
    for it in learn_queue:
        it.pop("_last", None)
        unscheduled.append(it)
    if reserve_last:
        tasks.append({"kind": "practice", "topic_key": None, "topic_label": "Mixed practice", "minutes": reserve_last,
                      "objective": "Timed mixed practice from historical questions, then review mistakes.", "day_index": days - 1,
                      "question_ids": [], "recall_prompt": None, "practice_prompt": "Attempt a short mock exam."})
    tasks.sort(key=lambda t: (t["day_index"], {"revise": 0, "learn": 1, "break": 1, "practice": 2}.get(t["kind"], 3)))
    for i, t in enumerate(tasks):
        t["position"] = i
    load = defaultdict(int)
    for t in tasks:
        load[t["day_index"]] += t["minutes"]
    assert all(v <= daily_minutes for v in load.values()), "planner overloaded a day"
    return {"tasks": tasks, "unscheduled": unscheduled, "daily_load": dict(load)}


def rebalance(tasks: list[dict], today: int, days: int, daily_minutes: int) -> dict:
    """Move missed/pending tasks forward from `today`. Locked tasks keep their day.
    Lowest-priority revision tasks are skipped (and reported) if time runs out."""
    done = [t for t in tasks if t["status"] in ("done", "skipped")]
    locked = [t for t in tasks if t["status"] == "pending" and t.get("locked")]
    movable = [t for t in tasks if t["status"] in ("pending", "missed") and not t.get("locked") and t["kind"] != "break"]
    for t in movable:
        if t["day_index"] < today:
            t["status"] = "pending"
    movable.sort(key=lambda t: (t["day_index"] < today and 0 or 1, t["position"]))
    movable.sort(key=lambda t: (t["kind"] != "learn", t["position"]))  # learning first, then revision/practice
    cap = {d: daily_minutes - sum(t["minutes"] for t in locked if t["day_index"] == d) for d in range(today, days)}
    placed, dropped = [], []
    for t in movable:
        target = next((d for d in range(max(today, 0), days) if cap.get(d, 0) >= t["minutes"]), None)
        if target is None:
            if t["kind"] == "learn":
                dropped.append(t)
            else:
                t["status"] = "skipped"
                dropped.append(t)
            continue
        t["day_index"] = target
        cap[target] -= t["minutes"]
        placed.append(t)
    return {"moved": len(placed), "dropped": dropped, "tasks": done + locked + placed}


# ============================================================ spaced repetition (SM-2)
def sm2(ease: float, interval: float, reps: int, grade: int, days_to_exam: float | None = None) -> tuple[float, float, int, bool]:
    """SuperMemo-2 (Wozniak, 1990). grade 0-5. Returns (ease, interval_days, reps, lapse).

    PaperSignal modification: intervals are capped so a card is seen again before the
    exam date when one is set (documented in AI_METHODOLOGY.md)."""
    grade = max(0, min(5, int(grade)))
    lapse = grade < 3
    if lapse:
        reps = 0
        interval = 10 / (24 * 60)  # relearn in 10 minutes
    else:
        reps += 1
        if reps == 1:
            interval = 1
        elif reps == 2:
            interval = 6
        else:
            interval = round(interval * ease, 2)
    ease = max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)))
    if days_to_exam is not None and days_to_exam > 0 and not lapse:
        interval = min(interval, max(days_to_exam * 0.6, 1))
    return round(ease, 3), interval, reps, lapse


# ============================================================ alternate futures
DEFAULT_SCHEMA = {
    "name": "Part A/B/C (100 marks)",
    "parts": [
        {"section": "A", "kind": "short", "per_unit": 2, "marks": 2},
        {"section": "B", "kind": "either_or", "per_unit": 1, "marks": 13},
        {"section": "C", "kind": "either_or", "count": 1, "marks": 15},
    ],
}


def simulate_futures(
    unit_topics: dict[str, list[str]],
    emphasis: dict[str, float],
    prepared: set[str],
    n: int = 300,
    seed: int = 7,
    schema: dict | None = None,
    hours: dict[str, float] | None = None,
) -> dict:
    """Generate hypothetical practice compositions consistent with the paper structure and
    historical emphasis, and measure how much of each a given set of prepared topics covers.
    These are scenarios for robustness checking, not predictions."""
    schema = schema or DEFAULT_SCHEMA
    rng = random.Random(seed)
    all_topics = [t for ts in unit_topics.values() for t in ts]
    w = {t: 0.15 + emphasis.get(t, 0.0) for t in all_topics}  # smoothing keeps unseen topics possible

    def draw(pool, k):
        pool = list(pool)
        out = []
        for _ in range(min(k, len(pool))):
            t = rng.choices(pool, weights=[w[x] for x in pool])[0]
            out.append(t)
            pool.remove(t)
        return out

    scenarios = []
    for _ in range(n):
        items = []  # (marks, [alternatives topics])
        for part in schema["parts"]:
            if part.get("per_unit"):
                for unit, ts in unit_topics.items():
                    if not ts:
                        continue
                    if part["kind"] == "short":
                        for t in draw(ts, part["per_unit"]):
                            items.append((part["marks"], [t]))
                    else:
                        pair = draw(ts, 2) if len(ts) >= 2 else ts * 2
                        items.append((part["marks"], pair))
            else:
                for _ in range(part.get("count", 1)):
                    items.append((part["marks"], draw(all_topics, 2)))
        scenarios.append(items)

    def coverage(sel: set[str]) -> list[float]:
        out = []
        for items in scenarios:
            tot = sum(m for m, _ in items)
            cov = sum(m for m, alts in items if any(a in sel for a in alts))
            out.append(cov / tot if tot else 0)
        return out

    cov = sorted(coverage(prepared))
    mean = sum(cov) / len(cov)
    base_mean = mean
    sensitivity = []
    for t in all_topics:
        if t in prepared:
            continue
        m = sum(coverage(prepared | {t})) / len(scenarios)
        gain = m - base_mean
        sensitivity.append({"topic": t, "gain": round(gain, 4), "hours": (hours or {}).get(t),
                            "gain_per_hour": round(gain / hours[t], 4) if hours and hours.get(t) else None})
    sensitivity.sort(key=lambda x: -(x["gain_per_hour"] if x["gain_per_hour"] is not None else x["gain"]))
    uncovered = defaultdict(int)
    for items in scenarios:
        for _, alts in items:
            if not any(a in prepared for a in alts):
                for a in alts:
                    uncovered[a] += 1
    hist = [0] * 10
    for c in cov:
        hist[min(int(c * 10), 9)] += 1
    return {
        "scenarios": n,
        "mean_coverage": round(mean, 4),
        "p10": round(cov[int(0.1 * (n - 1))], 4),
        "p50": round(cov[int(0.5 * (n - 1))], 4),
        "p90": round(cov[int(0.9 * (n - 1))], 4),
        "histogram": hist,
        "robust_additions": sensitivity[:6],
        "most_uncovered": sorted(uncovered.items(), key=lambda x: -x[1])[:8],
        "sample": [[{"marks": m, "alternatives": alts} for m, alts in scenarios[i]] for i in range(min(3, n))],
        "label": "Hypothetical practice scenarios. Frequencies here are simulation outputs, not validated probabilities.",
    }


# ============================================================ mock exams
def assemble_mock(
    questions: list[dict],
    unit_of: dict[str, int],
    kind: str = "full",
    topics: set[str] | None = None,
    units: set[int] | None = None,
    seed: int = 1,
    short_count: int = 10,
    long_count: int = 5,
    long_marks: int = 13,
    include_part_c: bool = True,
) -> list[dict]:
    """Assemble a practice paper from the student's own historical questions.

    questions: [{id, text, marks, topic, family, intent, paper_label}]
    Avoids repeating a question family within one paper and balances units.
    """
    rng = random.Random(seed)
    pool = [q for q in questions if q.get("topic")]
    if topics:
        pool = [q for q in pool if q["topic"] in topics]
    if units:
        pool = [q for q in pool if unit_of.get(q["topic"]) in units]
    shorts = [q for q in pool if (q.get("marks") or 0) <= 3]
    longs = [q for q in pool if (q.get("marks") or 0) >= 6]
    rng.shuffle(shorts)
    rng.shuffle(longs)
    used_fam: set = set()
    items: list[dict] = []

    def take(cands, n, by_unit=True):
        out = []
        unit_count = defaultdict(int)
        for q in cands:
            if len(out) >= n:
                break
            if q.get("family") in used_fam:
                continue
            u = unit_of.get(q["topic"])
            if by_unit and unit_count[u] >= max(1, math.ceil(n / max(len(set(unit_of.values())), 1))):
                continue
            out.append(q)
            used_fam.add(q.get("family"))
            unit_count[u] += 1
        if len(out) < n:  # relax unit balance if the pool is small
            for q in cands:
                if len(out) >= n:
                    break
                if q not in out and q.get("family") not in used_fam:
                    out.append(q)
                    used_fam.add(q.get("family"))
        return out

    n = 1
    for q in take(shorts, short_count):
        items.append({"number": str(n), "section": "A", "marks": 2, "alternatives": [_item(q)], "type": "descriptive"})
        n += 1
    n = max(n, 11)
    longs_sel = take(longs, long_count * 2)
    for i in range(0, len(longs_sel) - 1, 2):
        items.append({"number": str(n), "section": "B", "marks": long_marks, "either_or": True,
                      "alternatives": [_item(longs_sel[i]), _item(longs_sel[i + 1])], "type": "descriptive"})
        n += 1
    if include_part_c and kind == "full":
        rest = take([q for q in longs if q.get("family") not in used_fam], 2, by_unit=False)
        if len(rest) == 2:
            items.append({"number": str(n), "section": "C", "marks": 15, "either_or": True,
                          "alternatives": [_item(rest[0]), _item(rest[1])], "type": "descriptive"})
    return items


def _item(q: dict) -> dict:
    return {"question_id": q["id"], "text": q["text"], "topic": q["topic"], "intent": q.get("intent"),
            "source": q.get("paper_label"), "original_marks": q.get("marks")}


def concept_mcqs(topics: list[dict], n: int = 10, seed: int = 3) -> list[dict]:
    """Deterministic concept-association MCQs built from syllabus keywords.
    'Which topic does <keyword> belong to?' with distractors from other topics of the subject."""
    rng = random.Random(seed)
    cands = [(t, kw) for t in topics for kw in t.get("keywords", []) if len(kw) > 3 and kw.lower() != t["name"].lower()]
    rng.shuffle(cands)
    out, seen = [], set()
    for t, kw in cands:
        if len(out) >= n or t["key"] in seen:
            continue
        others = [o for o in topics if o["key"] != t["key"] and kw not in o.get("keywords", [])]
        if len(others) < 3:
            continue
        opts = rng.sample(others, 3) + [t]
        rng.shuffle(opts)
        out.append({
            "type": "mcq", "marks": 1, "text": f"Which topic is the concept “{kw}” most closely associated with?",
            "options": [o["name"] for o in opts], "answer": [o["key"] for o in opts].index(t["key"]), "topic": t["key"],
        })
        seen.add(t["key"])
    return out


# ============================================================ advisory grading
STRUCTURE_CUES = {
    "define": [("a clear definition", r"\b(is|are|refers to|defined as|means)\b")],
    "compare": [("a point-by-point comparison", r"\b(whereas|while|unlike|in contrast|compared|differs?|on the other hand|\|)\b")],
    "derive": [("derivation steps or equations", r"(=|∂|\bd[a-z]/d|\bderiv|\bsubstitut|\btherefore\b)")],
    "illustrate": [("a labelled diagram or its description", r"\b(diagram|figure|fig\.|label|sketch|block)\b")],
    "explain": [("explanation with reasoning", r"\b(because|therefore|thus|so that|this means|as a result|which)\b")],
    "design": [("design steps or components", r"\b(step|component|module|pipeline|first|then|finally)\b")],
    "apply": [("worked application or calculation", r"(\d|\b(apply|example|case|use)\b)")],
    "analyse": [("analysis of causes and effects", r"\b(because|cause|effect|limitation|trade-?off|impact)\b")],
    "evaluate": [("a judgement with criteria", r"\b(advantage|disadvantage|better|worse|criteria|conclude|limitation)\b")],
}


def rubric_for(question_text: str, intent: str | None, marks: float, topic_keywords: list[str]) -> dict:
    q_terms = [w for w in tokens(question_text) if "_" not in w and len(w) > 3][:6]
    concepts = list(dict.fromkeys([k for k in topic_keywords if len(k) > 2][:6] + q_terms))[:8]
    target_words = int(max(30, marks * 35))
    return {
        "concepts": concepts,
        "structure": [c for c, _ in STRUCTURE_CUES.get(intent or "explain", STRUCTURE_CUES["explain"])],
        "target_words": target_words,
        "weights": {"concepts": 0.6, "structure": 0.25, "length": 0.15},
    }


def grade_descriptive(answer: str, question_text: str, intent: str | None, marks: float, topic_keywords: list[str]) -> dict:
    rubric = rubric_for(question_text, intent, marks, topic_keywords)
    a_norm = " " + " ".join(tokens(answer)) + " "
    a_low = normalize(answer)
    from .text import stem

    found, missing = [], []
    for c in rubric["concepts"]:
        st = " ".join(stem(w) for w in normalize(c).split())
        (found if st and f" {st} " in a_norm or c.lower() in a_low else missing).append(c)
    concept_score = len(found) / max(len(rubric["concepts"]), 1)
    cues = STRUCTURE_CUES.get(intent or "explain", STRUCTURE_CUES["explain"])
    struct_hits = [name for name, pat in cues if re.search(pat, answer.lower())]
    struct_score = len(struct_hits) / max(len(cues), 1)
    words = len(answer.split())
    length_score = min(words / rubric["target_words"], 1.0)
    w = rubric["weights"]
    frac = w["concepts"] * concept_score + w["structure"] * struct_score + w["length"] * length_score
    awarded = round(marks * frac * 2) / 2
    deductions = []
    if missing:
        deductions.append(f"Key concepts not found: {', '.join(missing)}.")
    for name, _ in cues:
        if name not in struct_hits:
            deductions.append(f"Expected {name} for a '{intent or 'explain'}' question.")
    if words < rubric["target_words"] * 0.6:
        deductions.append(f"About {words} words; a {marks:g}-mark answer usually needs around {rubric['target_words']}.")
    return {
        "awarded": awarded, "max": marks, "rubric": rubric, "concepts_found": found, "concepts_missing": missing,
        "structure_found": struct_hits, "words": words, "deductions": deductions,
        "advisory": True, "method": "rubric-keyword-v1",
        "note": "Advisory feedback from a transparent rubric (concept coverage, structure, length). It is not an examiner's mark.",
    }


def days_until(dt: datetime | None) -> float | None:
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return (dt - datetime.now(timezone.utc)) / timedelta(days=1)


# ============================================================ answer architect (deterministic scaffold)
MARK_TEMPLATES = {
    1: ["Answer"],
    2: ["Definition", "Key point"],
    5: ["Definition", "Explanation", "Example"],
    8: ["Introduction", "Explanation", "Diagram", "Example", "Conclusion"],
    13: ["Introduction / definition", "Core explanation", "Labelled diagram", "Mathematical formulation", "Example or application",
         "Advantages and limitations", "Conclusion"],
    16: ["Introduction / definition", "Background", "Core explanation", "Labelled diagram", "Mathematical formulation",
         "Comparison table", "Applications", "Advantages and limitations", "Common mistakes", "Conclusion"],
}


def template_for(marks: int) -> list[str]:
    key = max(k for k in MARK_TEMPLATES if k <= max(marks, 1))
    return MARK_TEMPLATES[key]


def extractive_answer(question: str, marks: int, mode: str, passages: list[dict], keywords: list[str]) -> dict:
    """Build a structured answer outline from retrieved passages only, with citations.
    No generative model: every sentence in the body is quoted from a source."""
    sections = template_for(marks)
    q_terms = set(tokens(question)) | {t for k in keywords for t in tokens(k)}
    sentences = []
    for si, p in enumerate(passages):
        for s in re.split(r"(?<=[.!?])\s+", p["text"]):
            st = set(tokens(s))
            overlap = len(st & q_terms)
            if overlap and 40 <= len(s) <= 400:
                sentences.append((overlap, si, s.strip()))
    sentences.sort(key=lambda x: -x[0])
    budget = {"concise": 4, "quick_revision": 3, "detailed": 12, "exam": 9, "diagram": 6}.get(mode, 8)
    chosen = sentences[: budget]
    body = []
    per = max(1, math.ceil(len(chosen) / max(len(sections), 1)))
    for i, sec in enumerate(sections):
        part = chosen[i * per:(i + 1) * per]
        lines = [f"{s} [S{si + 1}]" for _, si, s in part]
        if not lines:
            hint = {
                "Labelled diagram": "Draw and label the main components. (No diagram source found in your references.)",
                "Mathematical formulation": "Write the governing equation(s). (Not found in your references.)",
                "Comparison table": "Tabulate differences on 4-5 criteria.",
                "Common mistakes": "List errors students commonly make on this topic.",
            }.get(sec, "Your reference material does not cover this part. Add notes from your textbook.")
            lines = [f"_{hint}_"]
        body.append({"heading": sec, "lines": lines})
    keywords_out = sorted({k for k in keywords if k.lower() in " ".join(s for _, _, s in chosen).lower()})[:10]
    return {"sections": body, "revision_keywords": keywords_out or keywords[:8], "generator": "extractive-v1",
            "coverage_note": None if chosen else "No relevant passages were found in your uploaded references."}
