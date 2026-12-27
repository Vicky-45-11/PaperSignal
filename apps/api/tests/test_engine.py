"""Unit tests for the pure engine modules: extraction, segmentation, scoring, optimiser, learning."""
from __future__ import annotations

import pytest

from papersignal.demo_data.generate import build_paper, render_docx, render_pdf
from papersignal.engine.extract import DocumentRejected, extract_document, sniff_mime
from papersignal.engine.history import DEFAULT_WEIGHTS, P, Q, backtest, marks_coverage, signal_scores, topic_stats
from papersignal.engine.learning import sm2
from papersignal.engine.optimiser import TopicInput, optimise
from papersignal.engine.segment import segment


# ------------------------------------------------------------------ extraction + segmentation
@pytest.fixture(scope="module")
def paper():
    return build_paper(2022, "Apr/May", seed=7)


def _leaf_count(paper):
    return len(paper["questions"])


@pytest.mark.parametrize("fmt", ["pdf", "docx"])
def test_segmentation_recovers_every_question(paper, fmt):
    data = render_pdf(paper) if fmt == "pdf" else render_docx(paper)
    doc = extract_document(data, f"paper.{fmt}", ocr=False)
    seg = segment(doc["pages"])
    leaves = [q for q in seg["questions"] if not q.get("container")]
    assert len(leaves) == _leaf_count(paper)
    # marks are recovered for every question and sum to what the paper offers
    assert sum(q["marks"] or 0 for q in leaves) == sum(q["marks"] for q in paper["questions"])
    # either-or alternatives in Part B are grouped
    groups = {q["group_key"] for q in leaves if q.get("group_key")}
    assert len(groups) >= 5


def test_segmentation_reads_paper_metadata(paper):
    doc = extract_document(render_pdf(paper), "p.pdf", ocr=False)
    meta = segment(doc["pages"])["metadata"]
    assert meta.get("year") == 2022


def test_sniff_mime_rejects_unsupported_content():
    with pytest.raises(DocumentRejected):
        sniff_mime(b"MZ\x90\x00 this is a windows executable", "paper.pdf")
    assert sniff_mime(b"%PDF-1.7\n...", "x.pdf") == "application/pdf"
    assert sniff_mime(b"\x89PNG\r\n\x1a\n" + b"0" * 20, "x.png") == "image/png"


# ------------------------------------------------------------------ Signal Score
def _papers():
    """Topic 'a' appears every paper with high marks; 'b' every paper with low marks;
    'c' appeared early then vanished (must never be treated as 'due')."""
    out = []
    for i in range(8):
        qs = [Q(id=f"a{i}", paper_id=f"p{i}", marks=13, topics=[("a", 1.0)]), Q(id=f"b{i}", paper_id=f"p{i}", marks=2, topics=[("b", 1.0)])]
        if i < 3:
            qs.append(Q(id=f"c{i}", paper_id=f"p{i}", marks=13, topics=[("c", 1.0)]))
        out.append(P(id=f"p{i}", t=2017 + i, label=str(2017 + i), questions=qs))
    return out


def test_scores_are_bounded_and_ordered():
    st = topic_stats(_papers())
    sc = signal_scores(st, ["a", "b", "c"], n_papers=8)
    for k in "abc":
        assert 0 <= sc[k]["score"] <= 100
    assert sc["a"]["score"] > sc["b"]["score"] > 0
    assert sc["a"]["score"] > sc["c"]["score"]


def test_absence_never_raises_a_score():
    """No gambler's fallacy: a topic absent from recent papers scores lower than one that kept appearing."""
    st = topic_stats(_papers())
    sc = signal_scores(st, ["a", "c"], n_papers=8)
    assert sc["c"]["components"]["recent"]["value"] in (0, 0.0)
    assert sc["c"]["score"] < sc["a"]["score"]


def test_missing_components_redistribute_weight():
    st = topic_stats(_papers())
    sc = signal_scores(st, ["a"], n_papers=8)  # no syllabus hours, no mastery
    comps = sc["a"]["components"]
    assert comps["syllabus"]["value"] is None and comps["mastery_gap"]["value"] is None
    total = sum(c["contribution"] for c in comps.values())
    assert total == pytest.approx(sc["a"]["score"], abs=0.6)


def test_weights_are_configurable():
    st = topic_stats(_papers())
    base = signal_scores(st, ["a", "b"], n_papers=8)
    w = {**DEFAULT_WEIGHTS, "marks": 0.0}
    no_marks = signal_scores(st, ["a", "b"], n_papers=8, weights=w)
    gap_before = base["a"]["score"] - base["b"]["score"]
    gap_after = no_marks["a"]["score"] - no_marks["b"]["score"]
    assert gap_after < gap_before


def test_backtest_uses_only_earlier_papers():
    papers = _papers()
    res = backtest(papers, topic_keys_for=lambda _t: ["a", "b", "c"], ks=(1,), min_train=4, random_trials=5)
    assert res["targets"] == 4
    # With top-1 the past says 'a', and 'a' is in every held-out paper.
    assert res["summary"]["signal_score"]["1"]["precision"]["mean"] == 1.0


def test_marks_coverage_counts_either_or_once():
    p = P(id="p", t=2020, label="x", questions=[
        Q(id="1", paper_id="p", marks=13, topics=[("a", 1)], group_key="11", alternative="a"),
        Q(id="2", paper_id="p", marks=13, topics=[("b", 1)], group_key="11", alternative="b"),
        Q(id="3", paper_id="p", marks=2, topics=[("c", 1)]),
    ])
    assert p.answerable_marks == 15
    assert marks_coverage(p, {"a"}) == pytest.approx(13 / 15)


# ------------------------------------------------------------------ optimiser
def _topics():
    return [TopicInput(key=k, label=k, hours=h, score=s, marks_share=m) for k, h, s, m in
            [("a", 4, 90, 0.2), ("b", 3, 70, 0.12), ("c", 6, 60, 0.15), ("d", 2, 40, 0.04), ("e", 5, 20, 0.02)]]


@pytest.mark.parametrize("hours", [3, 8, 15])
def test_optimiser_respects_budget(hours):
    res = optimise(_topics(), hours, "balanced", 0.15)
    for solver in ("greedy", "knapsack"):
        assert res["comparison"][solver]["hours"] <= hours + 1e-6
    assert res["order"], "should select something when the budget allows"
    # the exact knapsack is never worse than greedy
    assert res["comparison"]["knapsack"]["objective"] >= res["comparison"]["greedy"]["objective"] - 1e-9


def test_optimiser_required_topics_are_included():
    res = optimise(_topics(), 10, "balanced", 0.15, required=["e"])
    assert "e" in res["order"] and res["topics"]["e"]["selected"]


def test_optimiser_rejects_unknown_strategy():
    with pytest.raises(ValueError):
        optimise(_topics(), 5, "yolo")


# ------------------------------------------------------------------ spaced repetition
def test_sm2_intervals_grow_and_lapses_reset():
    e, i, r, lapse = sm2(2.5, 0, 0, 5)
    assert (i, r, lapse) == (1, 1, False)
    e, i, r, _ = sm2(e, i, r, 5)
    assert i == 6
    e, i2, r, _ = sm2(e, i, r, 4)
    assert i2 > 6
    e, i3, r, lapse = sm2(e, i2, r, 1)
    assert lapse and i3 < 0.01 and r == 0  # relearn in ten minutes
    assert e >= 1.3


def test_sm2_caps_interval_before_exam():
    _, i, _, _ = sm2(2.5, 30, 5, 5, days_to_exam=4)
    assert i <= 4
