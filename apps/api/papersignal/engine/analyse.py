"""Subject-level analysis orchestration (pure; persistence lives in jobs/pipeline.py)."""
from __future__ import annotations

import hashlib
import json
from collections import Counter, defaultdict

import numpy as np

from . import topics as T
from .embeddings import get_provider, hybrid_similarity
from .history import ENGINE_VERSION, P, Q, backtest, signal_scores, topic_stats
from .text import tokens

THEORY = {"define", "explain", "illustrate", "compare"}
APPLIED = {"apply", "derive", "design", "evaluate", "analyse"}


def fingerprint_inputs(questions: list[dict], syllabi: list[dict], params: dict) -> str:
    h = hashlib.sha256()
    for q in sorted(questions, key=lambda q: q["id"]):
        h.update(f"{q['id']}|{q['text']}|{q.get('marks')}|{q.get('forced_topic')}".encode())
    h.update(json.dumps(syllabi, sort_keys=True, default=str).encode())
    h.update(json.dumps(params, sort_keys=True).encode())
    h.update(ENGINE_VERSION.encode())
    return h.hexdigest()


def syllabus_for_year(syllabi: list[dict], year: int | None) -> dict | None:
    if not syllabi:
        return None
    ordered = sorted(syllabi, key=lambda s: s.get("effective_year") or 0)
    if year is None:
        return ordered[-1]
    chosen = ordered[0]
    for s in ordered:
        if (s.get("effective_year") or 0) <= year:
            chosen = s
    return chosen


def _topic_table(syllabi: list[dict]) -> list[dict]:
    """Union of topics across syllabus versions, keyed by topic key (or slug of name)."""
    table: dict[str, dict] = {}
    for s in sorted(syllabi, key=lambda s: s.get("effective_year") or 0):
        for ui, u in enumerate(s["units"]):
            for t in u["topics"]:
                key = t.get("key") or T.slug(t["name"])
                entry = table.setdefault(key, {
                    "key": key, "name": t["name"], "keywords": [], "hours": t.get("hours"),
                    "prerequisites": t.get("prerequisites", []), "unit": u["title"], "unit_position": ui + 1, "versions": [],
                })
                entry["keywords"] = sorted(set(entry["keywords"]) | set(t.get("keywords", [])))
                entry["versions"].append(s["label"])
                entry["hours"] = t.get("hours", entry["hours"])
    return list(table.values())


def run_analysis(
    questions: list[dict],
    papers: list[dict],
    syllabi: list[dict],
    mastery: dict[str, float] | None = None,
    weights: dict | None = None,
    embedding_provider: str = "lsa-hash",
    sbert_model: str = "",
) -> dict:
    """questions: [{id, paper_id, text, marks, section, group_key, alternative, intent, forced_topic?}]
    papers: [{id, year, month_index, label, session}]"""
    provider, provider_note = get_provider(embedding_provider, sbert_model)
    texts = [q["text"] for q in questions]
    topics_tbl = _topic_table(syllabi)
    warnings: list[str] = []
    if provider_note:
        warnings.append(provider_note)

    topic_docs = [f"{t['name']}. " + ", ".join(t["keywords"]) for t in topics_tbl]
    res = provider.embed(texts + topic_docs, context=[])
    Vq = res.vectors[: len(texts)]
    Vt = res.vectors[len(texts):]
    from sklearn.preprocessing import normalize as l2

    lexical_q = res.lexical[: len(texts)]
    res.vectors, res.lexical = Vq, l2(lexical_q)
    S = hybrid_similarity(res)

    assignments: list[list[dict]] = []
    topic_meta: dict[str, dict] = {}
    if topics_tbl:
        mapped = T.map_to_syllabus(Vq, Vt, texts, topics_tbl)
        for t in topics_tbl:
            topic_meta[t["key"]] = {**t, "source": "syllabus"}
        for i, row in enumerate(mapped):
            assignments.append([
                {"topic": a.topic_key, "weight": a.weight, "confidence": a.confidence, "primary": a.primary,
                 "method": "syllabus+embedding", "evidence": a.evidence}
                for a in row
            ])
        mode = "syllabus"
    else:
        labels = T.cluster(S, T.UNSUPERVISED_SIM)
        names = T.c_tfidf_labels(texts, labels)
        for lab in sorted(set(labels.tolist())):
            members = [i for i, l in enumerate(labels) if l == lab]
            key = f"c{lab}-" + T.slug("-".join(names[lab][:2]))
            topic_meta[key] = {
                "key": key, "name": ", ".join(names[lab][:3]).capitalize() or f"Cluster {lab}", "keywords": names[lab],
                "hours": None, "prerequisites": [], "unit": None, "unit_position": None, "versions": [], "source": "cluster",
                "confidence": T.cluster_confidence(S, labels, members),
            }
        keys = {lab: k for k, m in topic_meta.items() for lab in [int(k[1:].split("-")[0])]}
        for i, lab in enumerate(labels):
            assignments.append([{"topic": keys[int(lab)], "weight": 1.0, "confidence": round(topic_meta[keys[int(lab)]]["confidence"], 3),
                                 "primary": True, "method": "cluster", "evidence": {"cluster_terms": names[int(lab)]}}])
        mode = "unsupervised"
        warnings.append("No syllabus uploaded: topics are unsupervised clusters. Upload the official syllabus for named, unit-aware topics.")

    # Manual corrections override automatic assignment (versioned via the analysis run).
    for i, q in enumerate(questions):
        if q.get("forced_topic") and q["forced_topic"] in topic_meta:
            assignments[i] = [{"topic": q["forced_topic"], "weight": 1.0, "confidence": 1.0, "primary": True,
                               "method": "user_correction", "evidence": {"note": "Corrected by you"}}]

    unmapped = [questions[i]["id"] for i, a in enumerate(assignments) if not a]
    if unmapped:
        warnings.append(f"{len(unmapped)} question(s) did not match any syllabus topic with enough evidence and are listed as unmapped.")

    # Question families within each primary topic.
    by_topic: dict[str, list[int]] = defaultdict(list)
    for i, a in enumerate(assignments):
        if a:
            by_topic[a[0]["topic"]].append(i)
    families: dict[str, dict] = {}
    family_of: dict[int, str] = {}
    for key, idxs in by_topic.items():
        sub = S[np.ix_(idxs, idxs)]
        labels = T.cluster(sub, T.FAMILY_SIM)
        for lab in sorted(set(labels.tolist())):
            members = [idxs[j] for j, l in enumerate(labels) if l == lab]
            m = T.medoid(S, members)
            fkey = f"{key}::f{lab}"
            conf = T.cluster_confidence(sub, labels, [j for j, l in enumerate(labels) if l == lab])
            families[fkey] = {"key": fkey, "topic": key, "label": questions[m]["text"][:140], "members": [questions[x]["id"] for x in members],
                              "medoid": questions[m]["id"], "confidence": round(conf, 3)}
            for x in members:
                family_of[x] = fkey

    # Build P/Q records for statistics.
    pmap = {p["id"]: p for p in papers}
    precs: dict[str, P] = {}
    for p in papers:
        precs[p["id"]] = P(id=p["id"], t=(p.get("year") or 0) + ((p.get("month_index") or 1) - 1) / 12, label=p["label"], session=p.get("session"))
    for i, q in enumerate(questions):
        if q["paper_id"] not in precs:
            continue
        precs[q["paper_id"]].questions.append(Q(
            id=q["id"], paper_id=q["paper_id"], marks=q.get("marks") or 0,
            topics=[(a["topic"], a["weight"]) for a in assignments[i]], group_key=q.get("group_key"),
            section=q.get("section"), intent=q.get("intent"), family=family_of.get(i), alternative=q.get("alternative"),
        ))
    plist = [p for p in precs.values() if p.questions]
    stats = topic_stats(plist)
    latest_year = max((p.get("year") or 0 for p in papers), default=None)
    current = syllabus_for_year(syllabi, latest_year + 1 if latest_year else None)
    current_keys = {t.get("key") or T.slug(t["name"]) for u in current["units"] for t in u["topics"]} if current else None
    hours = {k: m["hours"] for k, m in topic_meta.items() if m.get("hours")}
    all_keys = list(topic_meta)
    scores = signal_scores(stats, all_keys, hours or None, current_keys, mastery, weights, len(plist))
    if len(plist) < 4:
        warnings.append(f"Only {len(plist)} paper(s) analysed. Add at least 4 papers before relying on recurrence patterns.")

    # Relationships: verified prerequisites from the syllabus; inferred relations from similarity + co-occurrence.
    relationships = []
    for k, m in topic_meta.items():
        for pre in m.get("prerequisites", []):
            if pre in topic_meta:
                relationships.append({"source": pre, "target": k, "kind": "prerequisite", "verified": True, "weight": 1.0,
                                      "evidence": {"source": "official syllabus prerequisite list"}})
    keys_idx = {k: i for i, k in enumerate(all_keys)}
    if topics_tbl:
        TT = Vt @ Vt.T
        co = Counter()
        for i, a in enumerate(assignments):
            ks = sorted({x["topic"] for x in a})
            for x in range(len(ks)):
                for y in range(x + 1, len(ks)):
                    co[(ks[x], ks[y])] += 1
        existing = {(r["source"], r["target"]) for r in relationships} | {(r["target"], r["source"]) for r in relationships}
        for (a, b), n in co.items():
            if (a, b) not in existing and n >= 2:
                relationships.append({"source": a, "target": b, "kind": "related", "verified": False, "weight": round(min(n / 6, 1), 3),
                                      "evidence": {"shared_questions": n, "method": "questions mapped to both topics"}})
                existing.add((a, b))
        for a in all_keys:
            for b in all_keys:
                if a < b and (a, b) not in existing and (b, a) not in existing and TT[keys_idx[a], keys_idx[b]] > 0.55:
                    relationships.append({"source": a, "target": b, "kind": "related", "verified": False,
                                          "weight": round(float(TT[keys_idx[a], keys_idx[b]]), 3),
                                          "evidence": {"topic_similarity": round(float(TT[keys_idx[a], keys_idx[b]]), 3), "method": "embedding similarity of syllabus descriptions"}})

    # Similar questions (fingerprint neighbours)
    neighbours = {}
    for i, q in enumerate(questions):
        order = np.argsort(-S[i])
        nb = [(questions[j]["id"], round(float(S[i, j]), 3)) for j in order[1:7] if S[i, j] >= 0.25]
        neighbours[q["id"]] = nb

    # Backtest (syllabus-aware topic universe, earlier papers only)
    def keys_for(target: P):
        yr = int(target.t)
        s = syllabus_for_year(syllabi, yr)
        if s:
            return [t.get("key") or T.slug(t["name"]) for u in s["units"] for t in u["topics"]]
        return all_keys

    def hours_for(target: P):
        s = syllabus_for_year(syllabi, int(target.t))
        if not s:
            return None
        return {t.get("key") or T.slug(t["name"]): t.get("hours") for u in s["units"] for t in u["topics"] if t.get("hours")}

    bt = backtest(plist, keys_for, hours_for, weights=weights) if len(plist) >= 5 else {
        "targets": 0, "warnings": ["At least 5 dated papers are needed for chronological backtesting."], "summary": {}, "rows": []}

    drift = detect_drift(questions, assignments, papers, syllabi, topic_meta)

    return {
        "engine_version": ENGINE_VERSION,
        "embedding_provider": res.provider,
        "mode": mode,
        "topics": topic_meta,
        "families": families,
        "assignments": assignments,
        "stats": stats,
        "scores": scores,
        "relationships": relationships,
        "neighbours": neighbours,
        "vectors": Vq,
        "backtest": bt,
        "drift": drift,
        "warnings": warnings,
        "unmapped": unmapped,
        "current_syllabus": current["label"] if current else None,
        "params": {"family_similarity": T.FAMILY_SIM, "min_topic_score": T.MIN_TOPIC_SCORE, "weights": weights or {}},
    }


def detect_drift(questions, assignments, papers, syllabi, topic_meta) -> dict:
    changes = []
    # 1. Official syllabus changes (verified)
    ordered = sorted(syllabi, key=lambda s: s.get("effective_year") or 0)
    for a, b in zip(ordered, ordered[1:]):
        ka = {t.get("key") or T.slug(t["name"]): t for u in a["units"] for t in u["topics"]}
        kb = {t.get("key") or T.slug(t["name"]): t for u in b["units"] for t in u["topics"]}
        for k in kb.keys() - ka.keys():
            changes.append({"kind": "topic_added", "source": "official", "topic": k, "label": kb[k]["name"],
                            "detail": f"Introduced in {b['label']} ({b.get('effective_year')}).", "evidence": {"from": a["label"], "to": b["label"]}})
        for k in ka.keys() - kb.keys():
            changes.append({"kind": "topic_removed", "source": "official", "topic": k, "label": ka[k]["name"],
                            "detail": f"Present in {a['label']}, absent from {b['label']}.", "evidence": {"from": a["label"], "to": b["label"]}})
        for k in ka.keys() & kb.keys():
            added = set(kb[k].get("keywords", [])) - set(ka[k].get("keywords", []))
            if added:
                changes.append({"kind": "terminology", "source": "official", "topic": k, "label": kb[k]["name"],
                                "detail": "New terms: " + ", ".join(sorted(added)), "evidence": {"from": a["label"], "to": b["label"]}})
    # 2. Inferred from papers: early vs late halves
    pyear = {p["id"]: (p.get("year") or 0) + ((p.get("month_index") or 1) - 1) / 12 for p in papers}
    dated = sorted({pyear[q["paper_id"]] for q in questions if q["paper_id"] in pyear})
    if len(dated) >= 6:
        cut = dated[len(dated) // 2]
        early_ids = [p for p, t in pyear.items() if t < cut]
        late_ids = [p for p, t in pyear.items() if t >= cut]
        def share(ids):
            marks = defaultdict(float)
            tot = 0.0
            for i, q in enumerate(questions):
                if q["paper_id"] in ids:
                    tot += q.get("marks") or 0
                    for a in assignments[i]:
                        marks[a["topic"]] += (q.get("marks") or 0) * a["weight"]
            return {k: v / (tot or 1) for k, v in marks.items()}
        se, sl = share(set(early_ids)), share(set(late_ids))
        for k in set(se) | set(sl):
            d = sl.get(k, 0) - se.get(k, 0)
            if abs(d) >= 0.025:
                qids = [questions[i]["id"] for i, a in enumerate(assignments) if any(x["topic"] == k for x in a)]
                changes.append({
                    "kind": "emphasis_up" if d > 0 else "emphasis_down", "source": "inferred", "topic": k,
                    "label": topic_meta.get(k, {}).get("name", k),
                    "detail": f"Marks share {se.get(k, 0) * 100:.1f}% → {sl.get(k, 0) * 100:.1f}% (papers before vs from {int(cut)}).",
                    "evidence": {"early_papers": len(early_ids), "late_papers": len(late_ids), "question_ids": qids[:30]},
                })
        def applied_ratio(ids):
            c = Counter(q.get("intent") for q in questions if q["paper_id"] in ids)
            th = sum(c[i] for i in THEORY)
            ap = sum(c[i] for i in APPLIED)
            return ap / (th + ap) if th + ap else 0
        ae, al = applied_ratio(set(early_ids)), applied_ratio(set(late_ids))
        if abs(al - ae) >= 0.05:
            changes.append({"kind": "intent_shift", "source": "inferred", "topic": None, "label": "Theory vs applied",
                            "detail": f"Applied/analytical questions {ae * 100:.0f}% → {al * 100:.0f}% of questions.",
                            "evidence": {"early_papers": len(early_ids), "late_papers": len(late_ids)}})
        # terminology emerging in papers
        ce, cl = Counter(), Counter()
        for q in questions:
            (ce if q["paper_id"] in set(early_ids) else cl).update(set(tokens(q["text"])))
        emerging = [w for w, n in cl.most_common(200) if n >= 3 and ce[w] == 0 and "_" not in w][:8]
        if emerging:
            changes.append({"kind": "terminology", "source": "inferred", "topic": None, "label": "Emerging terms in papers",
                            "detail": "Terms absent from earlier papers: " + ", ".join(emerging), "evidence": {"late_papers": len(late_ids)}})
    return {"changes": changes, "note": "Official changes come from uploaded syllabus versions. Inferred changes are patterns in papers, not confirmed syllabus revisions."}
