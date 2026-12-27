"""Examination paper segmentation.

Turns extracted lines into structured questions: sections (Part A/B/C, Section I..),
question numbers, either-or alternatives, sub-questions, marks and metadata.
Everything that cannot be read from the document is left as None and flagged; nothing
is invented.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

MONTHS = [
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december",
]
_MONTH_RE = "|".join(m for m in MONTHS) + "|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec"

SECTION_RE = re.compile(r"^\s*(?:PART|SECTION)\s*[-–—:]?\s*([A-E]|I{1,3}|IV|V)\b(.*)$", re.I)
SCHEME_RE = re.compile(r"(\d{1,2})\s*[x×X\*]\s*(\d{1,2}(?:\.\d)?)\s*=\s*(\d{1,3})")
NUM_RE = re.compile(r"^\s*(?:Q(?:uestion)?\s*\.?\s*)?(\d{1,2})\s*[\.\):](?!\d)\s*(.*)$", re.I)
ALT_RE = re.compile(r"^\s*\(\s*([a-h])\s*\)\s*(.*)$|^\s*([a-h])\s*\)\s*(.*)$")
SUB_RE = re.compile(r"^\s*\(\s*(i{1,3}|iv|vi{0,3}|ix|x)\s*\)\s*(.*)$", re.I)
OR_RE = re.compile(r"^\s*[\(\[]?\s*(?:or)\s*[\)\]]?\s*$", re.I)
MARKS_TAIL_RE = re.compile(
    r"\s*(?:[\(\[]\s*(\d{1,2}(?:\.5)?)\s*(?:marks?|m)?\s*[\)\]]|[-–]?\s*(\d{1,2})\s*marks?)\s*$", re.I
)
NOISE_RE = re.compile(
    r"^(?:page\s*\d+(?:\s*of\s*\d+)?|\d+\s*/\s*\d+|reg(?:ister)?\.?\s*no\.?.*|question paper code.*|\*+|[-_=]{3,}|"
    r"synthetic sample paper.*|turn over|p\.t\.o\.?|-+\s*\d+\s*-+)$",
    re.I,
)
INSTR_RE = re.compile(r"^(answer\s+(all|any)|all questions carry|use of .* permitted|draw neat|assume suitable)", re.I)
INSTITUTION_RE = re.compile(r"(university|institute|college|board of|school|academy|vidyalaya)", re.I)
BOARD_RE = re.compile(r"\b(CBSE|ICSE|state board|board of secondary|board of higher secondary|NTA|UPSC|GATE)\b", re.I)
CODE_RE = re.compile(r"\b([A-Z]{2,4}\s?\d{3,5}[A-Z]?)\b")
YEAR_RE = re.compile(r"\b(19[89]\d|20[0-4]\d)\b")
DURATION_RE = re.compile(
    r"(?:time|duration)\s*[:\-]?\s*(?:(\d(?:\.\d)?)\s*(hours?|hrs?)|(one|two|three|four)\s*hours?|(\d{2,3})\s*min)", re.I
)
TOTAL_RE = re.compile(r"(?:max(?:imum)?\.?\s*(?:marks)?|total\s*marks)\s*[:\-]?\s*(\d{2,3})", re.I)
_MONTH_ABBR = {m[:3] for m in MONTHS}
WORD_NUM = {"one": 1, "two": 2, "three": 3, "four": 4}


@dataclass
class Segment:
    section: str | None
    number: str
    alt: str | None = None
    sub: str | None = None
    lines: list[str] = field(default_factory=list)
    marks: float | None = None
    page: int | None = None
    bbox: list[float] | None = None
    line_confs: list[float] = field(default_factory=list)

    @property
    def text(self) -> str:
        return re.sub(r"\s+", " ", " ".join(self.lines)).strip()


def _strip_marks(text: str) -> tuple[str, float | None]:
    m = MARKS_TAIL_RE.search(text)
    if not m:
        return text, None
    val = m.group(1) or m.group(2)
    return text[: m.start()].rstrip(" -–"), float(val)


def parse_metadata(lines: list[str]) -> tuple[dict, dict]:
    """Read header metadata. Returns (values, confidence). Missing values stay None."""
    head = [l for l in lines[:30] if l.strip()]
    meta: dict = {k: None for k in (
        "institution", "board", "subject_name", "subject_code", "year", "month", "session", "duration_minutes", "total_marks"
    )}
    conf: dict = {}
    joined = " \n".join(head)
    for l in head:
        if meta["institution"] is None and INSTITUTION_RE.search(l) and len(l) < 120 and not INSTR_RE.search(l):
            meta["institution"] = l.strip(" ,")
            conf["institution"] = 0.7
        if meta["board"] is None:
            b = BOARD_RE.search(l)
            if b:
                meta["board"] = b.group(1).upper() if len(b.group(1)) <= 5 else b.group(1).title()
                conf["board"] = 0.8
    # Month + year on the same line is the strongest signal
    for l in head:
        mm = re.findall(rf"\b({_MONTH_RE})\b", l, re.I)
        yy = YEAR_RE.findall(l)
        if mm and yy:
            months = [m.lower()[:3] for m in mm]
            meta["year"] = int(yy[-1])
            meta["month"] = "/".join(m.title() for m in months)
            conf["year"] = conf["month"] = 0.95
            break
    if meta["year"] is None:
        ys = YEAR_RE.findall(joined)
        if ys:
            meta["year"] = int(ys[0])
            conf["year"] = 0.5
    if meta["month"]:
        first = meta["month"].split("/")[0].lower()
        idx = [m[:3] for m in MONTHS].index(first) if first in [m[:3] for m in MONTHS] else None
        if idx is not None:
            meta["session"] = "Odd/Winter" if idx >= 9 or idx <= 0 else ("Even/Summer" if 3 <= idx <= 6 else "Supplementary")
            conf["session"] = 0.6
    for l in head:
        c = next(
            (m for m in CODE_RE.finditer(l) if re.match(r"[A-Za-z]+", m.group(1)).group(0).lower()[:3] not in _MONTH_ABBR),
            None,
        )
        if c:
            meta["subject_code"] = c.group(1).replace(" ", "")
            conf["subject_code"] = 0.85
            rest = l[c.end():].strip(" -–—:")
            if rest and len(rest) > 3:
                meta["subject_name"] = rest.title() if rest.isupper() else rest
                conf["subject_name"] = 0.8
            break
    d = DURATION_RE.search(joined)
    if d:
        if d.group(1):
            meta["duration_minutes"] = int(float(d.group(1)) * 60)
        elif d.group(3):
            meta["duration_minutes"] = WORD_NUM[d.group(3).lower()] * 60
        elif d.group(4):
            meta["duration_minutes"] = int(d.group(4))
        conf["duration_minutes"] = 0.9
    t = TOTAL_RE.search(joined)
    if t:
        meta["total_marks"] = int(t.group(1))
        conf["total_marks"] = 0.9
    return meta, conf


def segment(pages: list[dict]) -> dict:
    flat: list[tuple[str, int, list | None, float | None]] = []
    for p in pages:
        for ln in p.get("lines", []):
            t = (ln.get("text") or "").strip()
            if t:
                flat.append((t, p["page_number"], ln.get("bbox"), ln.get("conf")))

    meta, meta_conf = parse_metadata([f[0] for f in flat])

    segments: list[Segment] = []
    or_markers: set[tuple[str | None, str]] = set()
    section: str | None = None
    section_marks: dict[str | None, float] = {}
    cur: Segment | None = None
    cur_number: str | None = None
    cur_alt: str | None = None
    started = False
    last_num_val = 0

    def new_segment(num, alt, sub, text, page, bbox, conf):
        nonlocal cur
        cur = Segment(section, num, alt, sub, page=page, bbox=list(bbox) if bbox else None)
        if text:
            t, m = _strip_marks(text)
            if t:
                cur.lines.append(t)
            if m is not None:
                cur.marks = m
        if conf is not None:
            cur.line_confs.append(conf)
        segments.append(cur)

    for text, page, bbox, conf in flat:
        if NOISE_RE.match(text):
            continue
        sm = SECTION_RE.match(text)
        if sm and len(text) < 90:
            section = sm.group(1).upper()
            sch = SCHEME_RE.search(text)
            if sch:
                section_marks[section] = float(sch.group(2))
            cur = None
            cur_alt = None
            started = True
            continue
        if OR_RE.match(text):
            if cur_number is not None:
                or_markers.add((section, cur_number))
            continue
        nm = NUM_RE.match(text)
        if nm:
            num_val = int(nm.group(1))
            rest = nm.group(2)
            # Plausibility: numbers must move forward (avoid "2. Derive" inside text lists in stems)
            if num_val > last_num_val or num_val == 1 and not started:
                started = True
                last_num_val = num_val
                cur_number = str(num_val)
                cur_alt = None
                am = ALT_RE.match(rest)
                alt = None
                if am:
                    alt = (am.group(1) or am.group(3)).lower()
                    rest = am.group(2) if am.group(1) else am.group(4)
                    cur_alt = alt
                sub = None
                sm2 = SUB_RE.match(rest)
                if sm2:
                    sub = sm2.group(1).lower()
                    rest = sm2.group(2)
                new_segment(cur_number, alt, sub, rest, page, bbox, conf)
                continue
        if started and cur_number is not None:
            am = ALT_RE.match(text)
            if am:
                alt = (am.group(1) or am.group(3)).lower()
                rest = am.group(2) if am.group(1) else am.group(4)
                cur_alt = alt
                sub = None
                sm2 = SUB_RE.match(rest)
                if sm2:
                    sub = sm2.group(1).lower()
                    rest = sm2.group(2)
                new_segment(cur_number, alt, sub, rest, page, bbox, conf)
                continue
            subm = SUB_RE.match(text)
            if subm:
                new_segment(cur_number, cur_alt, subm.group(1).lower(), subm.group(2), page, bbox, conf)
                continue
        if cur is not None and not INSTR_RE.match(text):
            t, m = _strip_marks(text)
            if t:
                cur.lines.append(t)
            if m is not None:
                cur.marks = m
            if conf is not None:
                cur.line_confs.append(conf)
            if bbox and cur.bbox and page == cur.page:
                cur.bbox = [min(cur.bbox[0], bbox[0]), min(cur.bbox[1], bbox[1]), max(cur.bbox[2], bbox[2]), max(cur.bbox[3], bbox[3])]

    return {"metadata": meta, "metadata_confidence": meta_conf, "questions": _assemble(segments, or_markers, section_marks)}


def _assemble(segments: list[Segment], or_markers: set, section_marks: dict) -> list[dict]:
    """Resolve alternatives vs sub-parts, build containers, attach marks and confidence."""
    by_num: dict[tuple, list[Segment]] = {}
    order: list[tuple] = []
    for s in segments:
        k = (s.section, s.number)
        if k not in by_num:
            by_num[k] = []
            order.append(k)
        by_num[k].append(s)

    out: list[dict] = []
    for k in order:
        segs = by_num[k]
        alts = sorted({s.alt for s in segs if s.alt})
        either_or = k in or_markers and len(alts) >= 2
        if not either_or:
            # (a)/(b) without an "Or" between them are sub-parts, not alternatives.
            for s in segs:
                if s.alt and not s.sub:
                    s.sub, s.alt = s.alt, None
                elif s.alt and s.sub:
                    s.sub = f"{s.alt}.{s.sub}"
                    s.alt = None
        group_key = f"{k[0] or ''}:{k[1]}" if either_or else None
        # Bucket by alternative; within each, sub-parts become children of a container.
        buckets: dict[str | None, list[Segment]] = {}
        for s in segs:
            buckets.setdefault(s.alt, []).append(s)
        for alt, items in buckets.items():
            stems = [s for s in items if not s.sub]
            subs = [s for s in items if s.sub]
            default_marks = section_marks.get(k[0])
            if subs:
                stem_text = " ".join(s.text for s in stems).strip()
                total = sum(s.marks for s in subs if s.marks is not None) if all(s.marks is not None for s in subs) else None
                parent_marks = total if total is not None else (stems[0].marks if stems and stems[0].marks else default_marks)
                parent_idx = len(out)
                first = stems[0] if stems else subs[0]
                out.append(_row(first, alt, None, stem_text, parent_marks, "derived" if total is not None else ("section" if parent_marks else "missing"), group_key, None, container=True))
                for s in subs:
                    out.append(_row(s, alt, s.sub, s.text, s.marks, "explicit" if s.marks is not None else "missing", group_key, parent_idx))
            else:
                s = stems[0]
                text = " ".join(x.text for x in stems).strip()
                marks = next((x.marks for x in stems if x.marks is not None), None)
                src = "explicit"
                if marks is None and default_marks is not None:
                    marks, src = default_marks, "section"
                elif marks is None:
                    src = "missing"
                out.append(_row(s, alt, None, text, marks, src, group_key, None))
    for i, r in enumerate(out):
        r["position"] = i
    return out


def _row(s: Segment, alt, sub, text, marks, marks_source, group_key, parent_idx, container=False) -> dict:
    flags: list[str] = []
    conf = 1.0
    if not container:
        if len(text) < 12:
            flags.append("very_short_text")
            conf -= 0.35
        if marks is None:
            flags.append("marks_missing")
            conf -= 0.25
        letters = sum(ch.isalpha() for ch in text)
        if text and letters / max(len(text), 1) < 0.55:
            flags.append("noisy_text")
            conf -= 0.2
        if s.line_confs:
            ocr = sum(s.line_confs) / len(s.line_confs)
            if ocr < 0.8:
                flags.append("low_ocr_confidence")
            conf = min(conf, conf * (0.5 + ocr / 2))
    return {
        "section": s.section,
        "number": s.number,
        "alternative": alt,
        "sub_label": sub,
        "text": text,
        "marks": marks,
        "marks_source": marks_source,
        "page_number": s.page,
        "bbox": s.bbox,
        "confidence": round(max(conf, 0.05), 3),
        "flags": flags,
        "group_key": group_key,
        "parent_index": parent_idx,
        "container": container,
    }
