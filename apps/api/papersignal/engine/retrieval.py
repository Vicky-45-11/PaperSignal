"""Hybrid retrieval: BM25 (keyword) + latent vectors, fused with reciprocal rank fusion."""
from __future__ import annotations

import re
from dataclasses import dataclass

import numpy as np
from rank_bm25 import BM25Okapi

from .embeddings import LsaHashProvider
from .text import analyzer


@dataclass
class Doc:
    id: str
    text: str
    kind: str  # question | passage
    meta: dict


def hybrid_search(query: str, docs: list[Doc], k: int = 8, rrf_k: int = 60) -> list[tuple[Doc, float, dict]]:
    if not docs or not query.strip():
        return []
    toks = [analyzer(d.text) or ["_"] for d in docs]
    bm = BM25Okapi(toks)
    q_toks = analyzer(query)
    bm_scores = bm.get_scores(q_toks) if q_toks else np.zeros(len(docs))
    emb = LsaHashProvider().embed([query] + [d.text for d in docs], dims=64)
    vec = emb.vectors[1:] @ emb.vectors[0]
    bm_rank = {i: r for r, i in enumerate(np.argsort(-bm_scores))}
    vec_rank = {i: r for r, i in enumerate(np.argsort(-vec))}
    fused = []
    for i in range(len(docs)):
        s = 1 / (rrf_k + bm_rank[i]) + 1 / (rrf_k + vec_rank[i])
        if bm_scores[i] > 0 or vec[i] > 0.2:
            fused.append((i, s))
    fused.sort(key=lambda x: -x[1])
    return [
        (docs[i], round(float(s), 5), {"bm25": round(float(bm_scores[i]), 3), "vector": round(float(vec[i]), 3)})
        for i, s in fused[:k]
    ]


def split_passages(pages: list[dict], max_chars: int = 700) -> list[dict]:
    """Chunk reference-document pages into passages that keep page numbers for citation."""
    out = []
    for p in pages:
        text = re.sub(r"\s+", " ", p.get("text", "")).strip()
        if not text:
            continue
        sentences = re.split(r"(?<=[.!?])\s+", text)
        cur = ""
        for s in sentences:
            if len(cur) + len(s) > max_chars and cur:
                out.append({"page": p["page_number"], "text": cur.strip()})
                cur = ""
            cur += " " + s
        if cur.strip():
            out.append({"page": p["page_number"], "text": cur.strip()})
    return out
