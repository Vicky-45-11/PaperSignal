"""Generate the SYNTHETIC demonstration corpus and its ground-truth labels.

    python -m papersignal.demo_data.generate [out_dir]

Produces 16 papers (2017-2024, two sessions a year) in Anna-University-style
Part A/B/C format for a fictional institution, as native PDFs, plus one DOCX and one
scanned (image-only) PDF to exercise the DOCX and OCR paths. ground_truth.json holds
the labelled questions used by the extraction and clustering evaluation.

Every page carries a "SYNTHETIC SAMPLE PAPER" banner. These are not real papers.
"""
from __future__ import annotations

import io
import json
import random
import sys
from pathlib import Path

from .syllabus import SUBJECT, UNITS

SESSIONS = [("APRIL/MAY", 4), ("NOVEMBER/DECEMBER", 11)]
YEARS = list(range(2017, 2025))
SCANNED = {(2018, "NOVEMBER/DECEMBER")}
DOCX = {(2019, "APRIL/MAY")}


def _available(t: dict, year: int) -> bool:
    return t.get("since", 0) <= year <= t.get("until", 9999)


def _weight(t: dict, year: int) -> float:
    w = t["weight"] * (1 + 0.22 * t["trend"] * (year - 2020.5) / 3.5)
    return max(w, 0.12)


def _pick(rng: random.Random, topics: list[dict], year: int, k: int, exclude=()) -> list[dict]:
    pool = [t for t in topics if _available(t, year) and t["key"] not in exclude]
    chosen = []
    for _ in range(min(k, len(pool))):
        weights = [_weight(t, year) for t in pool]
        t = rng.choices(pool, weights=weights)[0]
        chosen.append(t)
        pool.remove(t)
    return chosen


def _variant(rng, topic, band, used: set):
    opts = [v for v in topic["variants"] if v[0] == band and v[2] not in used] or [v for v in topic["variants"] if v[0] == band]
    if not opts:
        opts = [v for v in topic["variants"] if v[0] in ("L", "H")]
    v = rng.choice(opts)
    used.add(v[2])
    return v


def build_paper(year: int, session: str, seed: int) -> dict:
    rng = random.Random(seed)
    used: set = set()
    qs: list[dict] = []
    # Part A: two short questions per unit
    n = 1
    for u_i, u in enumerate(UNITS):
        for t in _pick(rng, u["topics"], year, 2):
            v = _variant(rng, t, "S", used)
            qs.append({"section": "A", "number": str(n), "alternative": None, "sub_label": None, "text": v[2], "marks": 2, "topic": t["key"], "intent": v[1], "unit": u_i + 1})
            n += 1
    # Part B: one either-or per unit
    for u_i, u in enumerate(UNITS):
        num = str(11 + u_i)
        pair = _pick(rng, u["topics"], year, 2)
        if len(pair) < 2:
            pair = pair * 2
        for alt, t in zip(("a", "b"), pair):
            if rng.random() < 0.3:
                # split into (i) and (ii): second part may come from another topic of the unit
                t2 = _pick(rng, u["topics"], year, 1, exclude=(t["key"],))
                t2 = t2[0] if t2 else t
                m1 = rng.choice([7, 8, 6])
                for sub, tt, mk in (("i", t, m1), ("ii", t2, 13 - m1)):
                    v = _variant(rng, tt, "H", used)
                    qs.append({"section": "B", "number": num, "alternative": alt, "sub_label": sub, "text": v[2], "marks": mk, "topic": tt["key"], "intent": v[1], "unit": u_i + 1})
            else:
                v = _variant(rng, t, "L", used)
                qs.append({"section": "B", "number": num, "alternative": alt, "sub_label": None, "text": v[2], "marks": 13, "topic": t["key"], "intent": v[1], "unit": u_i + 1})
    # Part C: one either-or, 15 marks, units drawn at random
    all_topics = [t for u in UNITS for t in u["topics"]]
    pair = _pick(rng, all_topics, year, 2)
    for alt, t in zip(("a", "b"), pair):
        bands = ["L"]
        v = _variant(rng, t, rng.choice(bands), used)
        unit = next(i + 1 for i, u in enumerate(UNITS) if t in u["topics"])
        qs.append({"section": "C", "number": "16", "alternative": alt, "sub_label": None, "text": v[2], "marks": 15, "topic": t["key"], "intent": v[1], "unit": unit})
    return {"year": year, "session": session, "questions": qs}


def header_lines(year: int, session: str) -> list[str]:
    return [
        SUBJECT["institution"],
        f"B.E. DEGREE EXAMINATION, {session} {year}",
        "Fifth Semester",
        "Computer Science and Engineering",
        f"{SUBJECT['code']} — {SUBJECT['name'].upper()}",
        f"(Regulations {2017 if year < 2021 else 2021})",
        "Time: Three hours    Maximum: 100 marks",
        "Answer ALL questions.",
    ]


def paper_lines(paper: dict) -> list[tuple[str, str | None, str]]:
    """(text, marks_text, style) rows in reading order."""
    rows: list[tuple[str, str | None, str]] = []
    for h in header_lines(paper["year"], paper["session"]):
        rows.append((h, None, "header"))
    sections = {"A": "PART A — (10 × 2 = 20 marks)", "B": "PART B — (5 × 13 = 65 marks)", "C": "PART C — (1 × 15 = 15 marks)"}
    last_sec = None
    last_num = None
    last_alt = None
    for q in paper["questions"]:
        if q["section"] != last_sec:
            rows.append((sections[q["section"]], None, "section"))
            last_sec = q["section"]
        if q["section"] == "A":
            rows.append((f"{q['number']}. {q['text']}", None, "q"))
            continue
        prefix = ""
        if q["number"] != last_num:
            prefix = f"{q['number']}. "
        if q["alternative"] != last_alt or q["number"] != last_num:
            if q["alternative"] == "b":
                rows.append(("Or", None, "or"))
            prefix += f"({q['alternative']}) "
        if q["sub_label"]:
            prefix += f"({q['sub_label']}) "
        rows.append((prefix + q["text"], f"({q['marks']})", "q"))
        last_num, last_alt = q["number"], q["alternative"]
    return rows


def render_pdf(paper: dict) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    W, H = A4
    left, right, y = 56, W - 56, H - 60

    def banner():
        c.setFont("Helvetica-Oblique", 7)
        c.setFillGray(0.45)
        c.drawString(left, H - 30, "SYNTHETIC SAMPLE PAPER — generated for PaperSignal demonstration. Not a real examination.")
        c.setFillGray(0)

    def wrap(text: str, font: str, size: float, width: float) -> list[str]:
        words, lines, cur = text.split(), [], ""
        for w in words:
            trial = f"{cur} {w}".strip()
            if c.stringWidth(trial, font, size) > width and cur:
                lines.append(cur)
                cur = w
            else:
                cur = trial
        if cur:
            lines.append(cur)
        return lines

    banner()
    for text, marks, style in paper_lines(paper):
        font, size = ("Helvetica-Bold", 11) if style in ("section",) else ("Helvetica", 10.5)
        if style == "header":
            font, size = ("Helvetica-Bold", 11)
        lines = wrap(text, font, size, right - left - 40) if style != "header" else [text]
        if y < 80 + 14 * len(lines):
            c.drawString(W / 2 - 20, 40, f"Page {c.getPageNumber()}")
            c.showPage()
            banner()
            y = H - 60
        for i, ln in enumerate(lines):
            c.setFont(font, size)
            if style in ("header", "section", "or"):
                c.drawCentredString(W / 2, y, ln)
            else:
                c.drawString(left + (0 if i == 0 else 18), y, ln)
            if marks and i == len(lines) - 1:
                c.drawRightString(right, y, marks)
            y -= 15
        y -= 4 if style != "header" else 0
    c.drawString(W / 2 - 20, 40, f"Page {c.getPageNumber()}")
    c.save()
    return buf.getvalue()


def render_docx(paper: dict) -> bytes:
    import docx

    d = docx.Document()
    d.add_paragraph("SYNTHETIC SAMPLE PAPER — generated for PaperSignal demonstration. Not a real examination.")
    for text, marks, _ in paper_lines(paper):
        d.add_paragraph(f"{text} {marks}" if marks else text)
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def render_scanned(pdf_bytes: bytes, seed: int) -> bytes:
    """Rasterise to a slightly skewed, noisy grayscale scan with no text layer."""
    import numpy as np
    import pymupdf
    from PIL import Image, ImageFilter

    rng = np.random.default_rng(seed)
    src = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    out = pymupdf.open()
    for page in src:
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2.2, 2.2), colorspace=pymupdf.csGRAY)
        img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        img = img.rotate(float(rng.uniform(-0.8, 0.8)), fillcolor=255, resample=Image.BICUBIC)
        arr = np.asarray(img, dtype=np.int16)
        arr = arr + rng.normal(0, 9, arr.shape).astype(np.int16)
        img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))
        b = io.BytesIO()
        img.save(b, format="JPEG", quality=70)
        np_ = out.new_page(width=page.rect.width, height=page.rect.height)
        np_.insert_image(np_.rect, stream=b.getvalue())
    return out.tobytes()


def generate(out_dir: Path) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    truth = {"subject": SUBJECT, "synthetic": True, "papers": []}
    seed = 4301
    for year in YEARS:
        for session, month in SESSIONS:
            seed += 1
            paper = build_paper(year, session, seed)
            stem = f"{SUBJECT['code']}_{year}_{'AM' if month == 4 else 'ND'}"
            pdf = render_pdf(paper)
            if (year, session) in DOCX:
                fname = stem + ".docx"
                (out_dir / fname).write_bytes(render_docx(paper))
                kind = "docx"
            elif (year, session) in SCANNED:
                fname = stem + "_scan.pdf"
                (out_dir / fname).write_bytes(render_scanned(pdf, seed))
                kind = "scanned"
            else:
                fname = stem + ".pdf"
                (out_dir / fname).write_bytes(pdf)
                kind = "native"
            truth["papers"].append({"file": fname, "kind": kind, "year": year, "session": session, "month_index": month, **{"questions": paper["questions"]}})
    (out_dir / "ground_truth.json").write_text(json.dumps(truth, indent=1))
    return truth


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).parent / "corpus"
    t = generate(target)
    print(f"wrote {len(t['papers'])} synthetic papers to {target}")
