"""Measure extraction, topic mapping, intent and backtest quality on the labelled SYNTHETIC corpus.

    python tests/eval/evaluate_corpus.py [--json out.json]
"""
import json, sys, time
from collections import Counter
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2] / "apps" / "api"
sys.path.insert(0, str(ROOT))
from papersignal.engine.sandbox import run_extraction
from papersignal.engine.segment import segment
from papersignal.engine.text import classify_intent
from papersignal.engine.analyse import run_analysis
from papersignal.demo_data.syllabus import syllabus_versions
from sklearn.metrics import adjusted_rand_score

corpus = ROOT / "papersignal" / "demo_data" / "corpus"
gt = json.loads((corpus / "ground_truth.json").read_text())
def key(q): return (q["section"], q["number"], q["alternative"], q["sub_label"])
def norm(t): return " ".join(t.lower().replace("—","-").split())

ext = {"papers": 0, "gt_questions": 0, "found": 0, "extra": 0, "marks_correct": 0, "text_exact": 0, "by_kind": {}, "metadata_correct": Counter()}
questions, papers = [], []
t0 = time.time()
for p in gt["papers"]:
    data = (corpus / p["file"]).read_bytes()
    pages = run_extraction(data, p["file"], 60, True, "eng")["pages"]
    seg = segment(pages)
    leaves = [q for q in seg["questions"] if not q["container"]]
    got = {key(q): q for q in leaves}
    k = ext["by_kind"].setdefault(p["kind"], {"gt": 0, "found": 0, "text_exact": 0, "marks_correct": 0})
    ext["papers"] += 1
    m = seg["metadata"]
    ext["metadata_correct"]["year"] += m["year"] == p["year"]
    ext["metadata_correct"]["subject_code"] += m["subject_code"] == "PS4301"
    ext["metadata_correct"]["total_marks"] += m["total_marks"] == 100
    ext["metadata_correct"]["duration"] += m["duration_minutes"] == 180
    for g in p["questions"]:
        ext["gt_questions"] += 1; k["gt"] += 1
        q = got.get(key(g))
        if not q: continue
        ext["found"] += 1; k["found"] += 1
        if q["marks"] == g["marks"]: ext["marks_correct"] += 1; k["marks_correct"] += 1
        if norm(q["text"]) == norm(g["text"]): ext["text_exact"] += 1; k["text_exact"] += 1
    ext["extra"] += len([q for q in leaves if key(q) not in {key(g) for g in p["questions"]}])
    pid = p["file"]
    papers.append({"id": pid, "year": p["year"], "month_index": p["month_index"], "label": f"{p['session'].title()} {p['year']}", "session": p["session"]})
    for i, g in enumerate(p["questions"]):
        gk = f"{g['section']}:{g['number']}" if g["alternative"] else None
        questions.append({"id": f"{pid}#{i}", "paper_id": pid, "text": g["text"], "marks": g["marks"], "section": g["section"],
                          "group_key": gk, "alternative": g["alternative"], "intent": classify_intent(g["text"])[0], "_topic": g["topic"], "_intent": g["intent"]})
ext["seconds"] = round(time.time() - t0, 1)

res = run_analysis(questions, papers, syllabus_versions())
primary = [a[0]["topic"] if a else None for a in res["assignments"]]
truth = [q["_topic"] for q in questions]
topic_acc = sum(a == b for a, b in zip(primary, truth)) / len(truth)
in_any = sum(any(x["topic"] == t for x in a) for a, t in zip(res["assignments"], truth)) / len(truth)
intent_acc = sum(q["intent"] == q["_intent"] for q in questions) / len(questions)
# Unsupervised clustering vs ground-truth topics
res_u = run_analysis(questions, papers, [])
u_labels = [a[0]["topic"] for a in res_u["assignments"]]
ari = adjusted_rand_score(truth, u_labels)
# family purity: share of families whose members all share one ground-truth topic
fam_pure = sum(len({truth[[q['id'] for q in questions].index(m)] for m in f["members"]}) == 1 for f in res["families"].values()) / max(len(res["families"]), 1)

report = {
    "corpus": "SYNTHETIC (generated; not real examination papers)",
    "extraction": {**ext, "recall": round(ext["found"] / ext["gt_questions"], 4), "marks_accuracy": round(ext["marks_correct"] / max(ext["found"],1), 4),
                   "text_exact_rate": round(ext["text_exact"] / max(ext["found"],1), 4), "metadata_correct": dict(ext["metadata_correct"])},
    "topic_mapping": {"questions": len(truth), "primary_accuracy": round(topic_acc, 4), "truth_in_assigned_set": round(in_any, 4),
                      "unmapped": len(res["unmapped"]), "embedding_provider": res["embedding_provider"]},
    "unsupervised_clustering": {"clusters": len(res_u["topics"]), "true_topics": len(set(truth)), "adjusted_rand_index": round(ari, 4)},
    "families": {"count": len(res["families"]), "topic_purity": round(fam_pure, 4)},
    "intent_classification": {"accuracy": round(intent_acc, 4)},
    "backtest": {"targets": res["backtest"]["targets"], "summary": res["backtest"]["summary"], "warnings": res["backtest"]["warnings"]},
}
mis = Counter((t, p) for t, p in zip(truth, primary) if t != p).most_common(8)
report["topic_mapping"]["top_confusions"] = [f"{t} -> {p} ({n})" for (t, p), n in mis]
im = Counter((q["_intent"], q["intent"]) for q in questions if q["_intent"] != q["intent"]).most_common(6)
report["intent_classification"]["top_confusions"] = [f"{a} -> {b} ({n})" for (a, b), n in im]
out = json.dumps(report, indent=1)
if "--json" in sys.argv:
    Path(sys.argv[sys.argv.index("--json") + 1]).write_text(out)
print(out)
