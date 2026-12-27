"""Configurable embedding providers.

* ``lsa-hash-v1`` (default, local, deterministic): hashed word/bigram + character n-gram
  TF-IDF, projected with truncated SVD (latent semantic analysis). Runs on CPU in
  milliseconds, needs no model download, and captures co-occurrence semantics such as
  "skip connection" ~ "residual". It is lexical-latent, not a neural sentence encoder,
  and is labelled as such everywhere it is reported.
* ``sbert`` (optional): Sentence Transformers, used when the package and model weights
  are available locally. Falls back to ``lsa-hash-v1`` and records the fallback.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass

import numpy as np
from scipy import sparse
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer
from sklearn.preprocessing import normalize as l2

from .text import analyzer, normalize

log = logging.getLogger(__name__)


class ProviderUnavailable(RuntimeError):
    pass


@dataclass
class EmbeddingResult:
    provider: str
    vectors: np.ndarray  # dense, L2-normalised, shape (n, d)
    lexical: sparse.csr_matrix  # L2-normalised sparse TF-IDF (for hybrid similarity)
    note: str = ""


def _lexical(texts: list[str], fit_texts: list[str]) -> tuple[sparse.csr_matrix, sparse.csr_matrix]:
    word = HashingVectorizer(analyzer=analyzer, n_features=2**18, alternate_sign=False, norm=None)
    char = HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=2**18, alternate_sign=False, norm=None,
                             preprocessor=normalize)
    def feats(t):
        return sparse.hstack([word.transform(t) * 1.0, char.transform(t) * 0.35]).tocsr()

    tf_fit = feats(fit_texts)
    tfidf = TfidfTransformer(sublinear_tf=True).fit(tf_fit)
    return l2(tfidf.transform(feats(texts))), l2(tfidf.transform(tf_fit))


class LsaHashProvider:
    name = "lsa-hash-v1"

    def embed(self, texts: list[str], context: list[str] | None = None, dims: int = 96) -> EmbeddingResult:
        context = context or []
        fit_texts = texts + context
        X, Xfit = _lexical(texts, fit_texts)
        k = max(2, min(dims, Xfit.shape[0] - 1, 256))
        svd = TruncatedSVD(n_components=k, random_state=7, algorithm="randomized", n_iter=7)
        svd.fit(Xfit)
        V = l2(svd.transform(X))
        return EmbeddingResult(self.name, V.astype(np.float32), X)


class SbertProvider:
    name = "sbert"

    def __init__(self, model_name: str):
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore
        except Exception as exc:  # pragma: no cover - optional dependency
            raise ProviderUnavailable("sentence-transformers is not installed") from exc
        try:
            self.model = SentenceTransformer(model_name, local_files_only=True)
        except Exception as exc:  # pragma: no cover
            raise ProviderUnavailable(f"model {model_name} is not available locally") from exc
        self.name = f"sbert:{model_name.split('/')[-1]}"

    def embed(self, texts: list[str], context: list[str] | None = None, dims: int = 0) -> EmbeddingResult:  # pragma: no cover
        V = self.model.encode(texts, normalize_embeddings=True, batch_size=32)
        X, _ = _lexical(texts, texts + (context or []))
        return EmbeddingResult(self.name, np.asarray(V, dtype=np.float32), X)


def get_provider(name: str, sbert_model: str = ""):
    if name == "sbert":
        try:
            return SbertProvider(sbert_model), ""
        except ProviderUnavailable as exc:
            log.warning("embedding provider fallback: %s", exc)
            return LsaHashProvider(), f"sbert unavailable ({exc}); used lsa-hash-v1"
    return LsaHashProvider(), ""


def hybrid_similarity(res: EmbeddingResult, alpha: float = 0.55) -> np.ndarray:
    """alpha * latent cosine + (1 - alpha) * lexical cosine, clipped to [0, 1]."""
    S_lat = res.vectors @ res.vectors.T
    S_lex = (res.lexical @ res.lexical.T).toarray()
    S = alpha * S_lat + (1 - alpha) * S_lex
    np.fill_diagonal(S, 1.0)
    return np.clip(S, 0.0, 1.0)
