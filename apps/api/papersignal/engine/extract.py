"""Document text extraction: native PDF text, selective OCR for scanned pages, images, DOCX.

Output is a list of pages, each with lines and (where the format allows) source
coordinates, so extracted questions can link back to their location in the original.
"""
from __future__ import annotations

import io
import shutil
import zipfile
from dataclasses import asdict, dataclass, field

SCANNED_CHAR_THRESHOLD = 25  # pages with fewer native characters are treated as scanned


class DocumentRejected(ValueError):
    """The file failed validation (wrong type, encrypted, too many pages, corrupt)."""


@dataclass
class Line:
    text: str
    bbox: list[float] | None = None
    conf: float | None = None


@dataclass
class Page:
    page_number: int
    width: float = 0.0
    height: float = 0.0
    method: str = "native"
    ocr_confidence: float | None = None
    lines: list[Line] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "\n".join(l.text for l in self.lines)

    def to_dict(self) -> dict:
        d = asdict(self)
        d["text"] = self.text
        return d


def sniff_mime(data: bytes, filename: str = "") -> str:
    """Identify by content, never trust the extension or client-sent content type."""
    if data[:5] == b"%PDF-":
        return "application/pdf"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:4] == b"PK\x03\x04":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                names = set(z.namelist())
                if "word/document.xml" in names:
                    # zip-bomb guard: refuse absurd expansion ratios
                    total = sum(i.file_size for i in z.infolist())
                    if total > 200 * 1024 * 1024:
                        raise DocumentRejected("DOCX expands to an unsafe size")
                    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        except zipfile.BadZipFile as exc:
            raise DocumentRejected("Corrupt ZIP container") from exc
    raise DocumentRejected("Unsupported file type. Upload PDF, DOCX, JPG or PNG.")


def ocr_available() -> bool:
    return shutil.which("tesseract") is not None


def _ocr_image(img, scale: float = 1.0, lang: str = "eng") -> tuple[list[Line], float | None]:
    """OCR a PIL image into lines. scale converts pixel coords back to page units."""
    import pytesseract

    data = pytesseract.image_to_data(img, lang=lang, output_type=pytesseract.Output.DICT, config="--psm 4")
    groups: dict[tuple, dict] = {}
    for i, word in enumerate(data["text"]):
        word = (word or "").strip()
        conf = float(data["conf"][i])
        if not word or conf < 0:
            continue
        key = (data["block_num"][i], data["par_num"][i], data["line_num"][i])
        x, y, w, h = data["left"][i], data["top"][i], data["width"][i], data["height"][i]
        g = groups.setdefault(key, {"words": [], "confs": [], "box": [x, y, x + w, y + h]})
        g["words"].append(word)
        g["confs"].append(conf)
        b = g["box"]
        g["box"] = [min(b[0], x), min(b[1], y), max(b[2], x + w), max(b[3], y + h)]
    lines: list[Line] = []
    all_conf: list[float] = []
    for key in sorted(groups, key=lambda k: (groups[k]["box"][1], groups[k]["box"][0])):
        g = groups[key]
        c = sum(g["confs"]) / len(g["confs"])
        all_conf.extend(g["confs"])
        lines.append(Line(" ".join(g["words"]), [round(v * scale, 1) for v in g["box"]], round(c / 100, 3)))
    mean = round(sum(all_conf) / len(all_conf) / 100, 3) if all_conf else None
    return lines, mean


MAX_CLIENT_LINES = 400
MAX_CLIENT_LINE_CHARS = 1000


def client_ocr_page(client_ocr: dict | None, page_number: int, width: float) -> tuple[list[Line], float | None] | None:
    """OCR lines produced in the user's browser (hosted edition, where the server has no
    OCR engine). Treated exactly like other untrusted document text: bounded, coerced to
    plain strings, and boxes rescaled from the rendered image to page units."""
    if not client_ocr:
        return None
    pg = (client_ocr.get("pages") or {}).get(str(page_number))
    if not isinstance(pg, dict):
        return None
    try:
        scale = float(width) / float(pg.get("width") or 0)
    except (TypeError, ValueError, ZeroDivisionError):
        return None
    if not (0 < scale < 100):
        return None
    lines: list[Line] = []
    confs: list[float] = []
    for raw in (pg.get("lines") or [])[:MAX_CLIENT_LINES]:
        if not isinstance(raw, dict):
            continue
        text = " ".join(str(raw.get("text") or "").split())[:MAX_CLIENT_LINE_CHARS]
        if not text:
            continue
        box = raw.get("bbox")
        bbox = None
        if isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) for v in box):
            bbox = [round(float(v) * scale, 1) for v in box]
        try:
            conf = min(1.0, max(0.0, float(raw.get("conf"))))
        except (TypeError, ValueError):
            conf = None
        if conf is not None:
            confs.append(conf)
        lines.append(Line(text, bbox, conf))
    lines.sort(key=lambda l: (l.bbox[1], l.bbox[0]) if l.bbox else (0, 0))
    return lines, (round(sum(confs) / len(confs), 3) if confs else None)


def extract_pdf(data: bytes, max_pages: int, ocr: bool = True, lang: str = "eng", client_ocr: dict | None = None) -> list[Page]:
    import pymupdf

    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # pymupdf raises various types
        raise DocumentRejected("The PDF could not be opened (corrupt or unsupported).") from exc
    if doc.needs_pass:
        raise DocumentRejected("The PDF is password protected.")
    if doc.page_count == 0:
        raise DocumentRejected("The PDF has no pages.")
    if doc.page_count > max_pages:
        raise DocumentRejected(f"The PDF has {doc.page_count} pages; the limit is {max_pages}.")
    pages: list[Page] = []
    for pno in range(doc.page_count):
        p = doc[pno]
        page = Page(page_number=pno + 1, width=p.rect.width, height=p.rect.height)
        d = p.get_text("dict")
        for block in d.get("blocks", []):
            for ln in block.get("lines", []):
                text = "".join(s.get("text", "") for s in ln.get("spans", [])).strip()
                if text:
                    page.lines.append(Line(text, [round(v, 1) for v in ln["bbox"]]))
        page.lines.sort(key=lambda l: (round(l.bbox[1] / 3), l.bbox[0]) if l.bbox else (0, 0))
        page.lines = _merge_same_row(page.lines)
        native_chars = sum(len(l.text) for l in page.lines)
        if native_chars < SCANNED_CHAR_THRESHOLD:
            provided = client_ocr_page(client_ocr, pno + 1, page.width)
            if provided is not None and provided[0]:
                page.lines, page.ocr_confidence = provided
                page.method = "ocr"
            elif ocr and ocr_available():
                from PIL import Image

                zoom = 220 / 72
                pix = p.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csGRAY)
                img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
                page.lines, page.ocr_confidence = _ocr_image(img, 1 / zoom, lang)
                page.method = "ocr"
            else:
                page.method = "scanned-no-ocr"
        pages.append(page)
    return pages


def _merge_same_row(lines: list[Line]) -> list[Line]:
    """PDF generators often split one visual row (e.g. question text and its "(13)" marks)
    into separate lines. Merge lines whose vertical centres coincide."""
    out: list[Line] = []
    for l in lines:
        if out and l.bbox and out[-1].bbox:
            prev = out[-1]
            pc = (prev.bbox[1] + prev.bbox[3]) / 2
            lc = (l.bbox[1] + l.bbox[3]) / 2
            if abs(pc - lc) < 3 and l.bbox[0] >= prev.bbox[2] - 2:
                prev.text = f"{prev.text}  {l.text}"
                prev.bbox = [prev.bbox[0], min(prev.bbox[1], l.bbox[1]), l.bbox[2], max(prev.bbox[3], l.bbox[3])]
                continue
        out.append(Line(l.text, list(l.bbox) if l.bbox else None, l.conf))
    return out


def extract_image(data: bytes, lang: str = "eng", client_ocr: dict | None = None) -> list[Page]:
    from PIL import Image, ImageOps

    try:
        img = Image.open(io.BytesIO(data))
        img.verify()
        img = Image.open(io.BytesIO(data))
    except Exception as exc:
        raise DocumentRejected("The image could not be decoded.") from exc
    if img.width * img.height > 60_000_000:
        raise DocumentRejected("The image resolution is too large.")
    img = ImageOps.exif_transpose(img).convert("L")
    page = Page(page_number=1, width=img.width, height=img.height, method="image-ocr")
    provided = client_ocr_page(client_ocr, 1, img.width)
    if provided is not None and provided[0]:
        page.lines, page.ocr_confidence = provided
        return [page]
    if not ocr_available():
        page.method = "scanned-no-ocr"
        return [page]
    page.lines, page.ocr_confidence = _ocr_image(img, 1.0, lang)
    return [page]


def extract_docx(data: bytes) -> list[Page]:
    import docx

    try:
        d = docx.Document(io.BytesIO(data))
    except Exception as exc:
        raise DocumentRejected("The DOCX could not be opened.") from exc
    page = Page(page_number=1, method="docx")
    for para in d.paragraphs:
        t = para.text.strip()
        if t:
            page.lines.extend(Line(x.strip()) for x in t.split("\n") if x.strip())
    for table in d.tables:
        for row in table.rows:
            cells = [c.text.strip() for c in row.cells]
            seen: list[str] = []
            for c in cells:
                if c and c not in seen:
                    seen.append(c)
            if seen:
                page.lines.append(Line("  ".join(seen)))
    return [page]


def extract_document(data: bytes, filename: str, max_pages: int = 60, ocr: bool = True, lang: str = "eng",
                     client_ocr: dict | None = None) -> dict:
    mime = sniff_mime(data, filename)
    if mime == "application/pdf":
        pages = extract_pdf(data, max_pages, ocr, lang, client_ocr)
    elif mime.startswith("image/"):
        pages = extract_image(data, lang, client_ocr)
    else:
        pages = extract_docx(data)
    return {"mime": mime, "pages": [p.to_dict() for p in pages]}
