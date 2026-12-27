"""Topic mapping and clustering.

Two modes:
* Syllabus-constrained (preferred): each question is scored against every syllabus topic
  using weighted keyword evidence plus embedding similarity. Questions can map to more
  than one topic. Every assignment records which keywords matched and the similarity.
* Unsupervised (no syllabus): agglomerative clustering on hybrid similarity; clusters
  are labelled by class-based TF-IDF terms.

Within each topic, questions are grouped into "question families": differently worded
versions of the same ask.
"""
from __future__ import annotations

import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass, field

import numpy as np
from sklearn.cluster import AgglomerativeClustering

from .text import normalize, stem, tokens

MIN_TOPIC_SCORE = 0.06
SECONDARY_RATIO = 0.72
FAMILY_SIM = 0.42
UNSUPERVISED_SIM = 0.22


@dataclass
class Assignment:
    topic_key: str
    weight: float
    score: float
    confidence: float
    primary: bool
    evidence: dict = field(default_factory=dict)


def _stem_phrase(p: str) -> str:
    return " ".join(stem(w) for w in normalize(p).split())


def keyword_scores(texts: list[str], topics: list[dict]) -> tuple[np.ndarray, list[list[list[str]]]]:
    """Returns (n_questions x n_topics) keyword evidence and the matched keywords per cell."""
    kw_stems = [[(_stem_phrase(k), k) for k in t["keywords"] + [t["name"]]] for t in topics]
    df = Counter()
    for kws in kw_stems:
        for s in {s for s, _ in kws}:
            df[s] += 1
    T = max(len(topics), 1)
    scores = np.zeros((len(texts), len(topics)))
    matched: list[list[list[str]]] = []
    for i, text in enumerate(texts):
        stemmed = " " + " ".join(stem(w) for w in normalize(text).split()) + " "
        row: list[list[str]] = []
        for j, kws in enumerate(kw_stems):
            hits = []
            sc = 0.0
            for s, orig in kws:
                if s and f" {s} " in stemmed:
                    idf = math.log(1 + T / df[s])
                    sc += idf * (1 + 0.5 * (len(s.split()) - 1))
                    hits.append(orig)
            scores[i, j] = sc
            row.append(hits)
        matched.append(row)
    return scores, matched


def map_to_syllabus(q_vecs: np.ndarray, topic_vecs: np.ndarray, texts: list[str], topics: list[dict]) -> list[list[Assignment]]:
    kw, matched = keyword_scores(texts, topics)
    kw_norm = kw / (kw + 1.5)
    sim = np.clip(q_vecs @ topic_vecs.T, 0, 1)
    combined = 0.62 * kw_norm + 0.38 * sim
    out: list[list[Assignment]] = []
    for i in range(len(texts)):
        order = np.argsort(-combined[i])
        best = combined[i, order[0]]
        second = combined[i, order[1]] if len(order) > 1 else 0.0
        if best < MIN_TOPIC_SCORE:
            out.append([])
            continue
        conf = float(np.clip(0.55 * min(best / 0.55, 1) + 0.45 * (best - second) / max(best, 1e-6), 0, 1))
        chosen = [(order[0], best)]
        for j in order[1:3]:
            if combined[i, j] >= max(0.18, SECONDARY_RATIO * best) and kw[i, j] > 0:
                chosen.append((j, combined[i, j]))
        total = sum(s for _, s in chosen)
        row = []
        for rank, (j, s) in enumerate(chosen):
            row.append(Assignment(
                topic_key=topics[j]["key"], weight=round(float(s / total), 3), score=round(float(s), 3),
                confidence=round(conf if rank == 0 else conf * float(s / best), 3), primary=rank == 0,
                evidence={"keywords": matched[i][j], "similarity": round(float(sim[i, j]), 3),
                          "keyword_score": round(float(kw[i, j]), 3), "combined": round(float(s), 3)},
            ))
        out.append(row)
    return out


def cluster(S: np.ndarray, min_sim: float) -> np.ndarray:
    n = S.shape[0]
    if n == 1:
        return np.zeros(1, dtype=int)
    model = AgglomerativeClustering(
        n_clusters=None, metric="precomputed", linkage="average", distance_threshold=1 - min_sim
    )
    return model.fit_predict(1 - S)


def cluster_confidence(S: np.ndarray, labels: np.ndarray, members: list[int]) -> float:
    """Mean intra-cluster similarity minus mean similarity to the nearest other cluster (silhouette-like, 0..1)."""
    if len(members) < 2:
        return 0.35
    sub = S[np.ix_(members, members)]
    intra = (sub.sum() - len(members)) / (len(members) * (len(members) - 1))
    others = [i for i in range(S.shape[0]) if labels[i] != labels[members[0]]]
    inter = float(S[np.ix_(members, others)].mean()) if others else 0.0
    return float(np.clip(0.5 + (intra - inter), 0, 1))


def c_tfidf_labels(texts: list[str], labels: np.ndarray, top: int = 4) -> dict[int, list[str]]:
    docs: dict[int, Counter] = defaultdict(Counter)
    for t, l in zip(texts, labels):
        docs[int(l)].update(tokens(t))
    n_clusters = len(docs)
    df = Counter()
    for c in docs.values():
        df.update(set(c))
    out = {}
    for l, c in docs.items():
        total = sum(c.values()) or 1
        scored = {w: (n / total) * math.log(1 + n_clusters / df[w]) for w, n in c.items() if "_" not in w}
        out[l] = [w for w, _ in sorted(scored.items(), key=lambda x: -x[1])[:top]]
    return out


def medoid(S: np.ndarray, members: list[int]) -> int:
    sub = S[np.ix_(members, members)]
    return members[int(np.argmax(sub.sum(axis=1)))]


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60] or "topic"
