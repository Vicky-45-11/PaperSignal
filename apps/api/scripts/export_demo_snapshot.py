"""Export the seeded demo analysis as a static JSON snapshot for the public landing page.

    python scripts/export_demo_snapshot.py ../web/public/demo-snapshot.json

The landing page visualisations run on this real pipeline output (synthetic papers),
so they work even when the API is not deployed.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from sqlalchemy import select  # noqa: E402

from papersignal.db import SessionLocal  # noqa: E402
from papersignal.models import Subject, TopicRelationship  # noqa: E402
from papersignal.services import latest_analysis, question_rows, topics_of  # noqa: E402

db = SessionLocal()
s = db.scalar(select(Subject).where(Subject.is_demo.is_(True)))
av = latest_analysis(db, s.id)
ts = topics_of(db, av)
key_of = {t.id: t.key for t in ts}
rows = question_rows(db, av)
papers = {}
for r in rows:
    papers.setdefault(r["paper_id"], {"id": r["paper_id"], "label": r["paper_label"], "year": r["year"], "month_index": r["month_index"]})
snap = {
    "notice": "Synthetic demonstration data for a fictional institution, processed by the real PaperSignal pipeline.",
    "subject": {"name": s.name, "code": s.code, "institution": s.institution},
    "analysis": {"version": av.version, "engine_version": av.engine_version, "embedding_provider": av.embedding_provider,
                 "papers": av.summary.get("paper_count"), "questions": av.summary.get("question_count"), "created_at": av.created_at.isoformat()},
    "topics": [{"key": t.key, "label": t.label, "unit": t.unit, "unit_position": t.unit_position, "hours": t.learning_hours, "keywords": t.keywords[:8],
                "score": {k: t.score.get(k) for k in ("score", "rank", "evidence_strength", "evidence_text", "notes")} | {
                    "components": {c: {"value": v["value"], "contribution": v["contribution"], "effective_weight": v["effective_weight"]} for c, v in t.score.get("components", {}).items()}},
                "stats": {k: t.stats.get(k) for k in ("papers_analysed", "papers_with", "appearances", "recurrence_rate", "marks_share", "recent_rate", "last_seen", "consistency")}}
               for t in sorted(ts, key=lambda t: -t.score.get("score", 0))],
    "relationships": [{"source": key_of[r.source_id], "target": key_of[r.target_id], "kind": r.kind, "verified": r.verified}
                      for r in db.scalars(select(TopicRelationship).where(TopicRelationship.analysis_id == av.id))],
    "papers": sorted(papers.values(), key=lambda p: (p["year"] or 0, p["month_index"])),
    "questions": [{k: r[k] for k in ("id", "paper_id", "year", "month_index", "text", "marks", "topic", "intent", "family", "section", "number", "alternative", "sub_label", "group_key")}
                  for r in rows],
    "backtest": {k: v for k, v in (av.backtest or {}).items() if k in ("targets", "summary", "warnings", "min_train")},
    "drift": av.drift,
}
out = Path(sys.argv[1])
out.write_text(json.dumps(snap, separators=(",", ":")))
print(f"wrote {out} ({out.stat().st_size // 1024} KB)")
