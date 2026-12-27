/**
 * OCR in the browser, for hosts whose server has no OCR engine (the free Vercel deployment).
 *
 * The original file is still uploaded and parsed on the server. This only adds the text of
 * pages that have no text layer (scanned PDF pages, photos), as lines with boxes in the
 * rendered image's pixels; the server rescales them and treats them as untrusted document
 * text, exactly like text it extracts itself. Assets are served from /ocr on our own origin.
 */
import { BASE_PATH } from "./static-demo";

export type OcrLine = { text: string; bbox: [number, number, number, number]; conf: number };
export type OcrPage = { width: number; height: number; lines: OcrLine[] };
export type OcrPayload = { pages: Record<string, OcrPage> };

/** Same threshold as the server (engine/extract.py SCANNED_CHAR_THRESHOLD). */
const SCANNED_CHAR_THRESHOLD = 25;
const PDF_ZOOM = 220 / 72;
const MAX_IMAGE_SIDE = 3000;

type Progress = (message: string) => void;
type TWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;

let workerPromise: Promise<TWorker> | null = null;
function getWorker(): Promise<TWorker> {
  workerPromise ??= import("tesseract.js").then(({ createWorker }) =>
    createWorker("eng", 1, {
      workerPath: `${BASE_PATH}/ocr/worker.min.js`,
      corePath: `${BASE_PATH}/ocr`,
      langPath: `${BASE_PATH}/ocr`,
      gzip: true,
      workerBlobURL: false,
    }),
  );
  return workerPromise;
}

async function ocrCanvas(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<OcrPage> {
  const worker = await getWorker();
  const { data } = await worker.recognize(canvas as HTMLCanvasElement, {}, { blocks: true, text: false });
  const lines: OcrLine[] = [];
  for (const b of data.blocks ?? []) {
    for (const p of b.paragraphs) {
      for (const l of p.lines) {
        const text = l.text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        lines.push({ text, bbox: [l.bbox.x0, l.bbox.y0, l.bbox.x1, l.bbox.y1], conf: Math.round(l.confidence) / 100 });
      }
    }
  }
  return { width: canvas.width, height: canvas.height, lines };
}

async function ocrImage(file: File): Promise<OcrPayload> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  // The server reads the image at full size; OCR at most MAX_IMAGE_SIDE and report that width so it can rescale.
  const k = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return { pages: { "1": await ocrCanvas(canvas) } };
}

async function ocrPdf(file: File, progress: Progress): Promise<OcrPayload | null> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `${BASE_PATH}/ocr/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: Record<string, OcrPage> = {};
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      const chars = tc.items.reduce((a, it) => a + ("str" in it ? it.str.trim().length : 0), 0);
      if (chars >= SCANNED_CHAR_THRESHOLD) continue;
      progress(`Reading scanned page ${n} of ${doc.numPages}…`);
      const vp = page.getViewport({ scale: PDF_ZOOM });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      pages[String(n)] = await ocrCanvas(canvas);
      canvas.width = canvas.height = 0;
    }
  } finally {
    await task.destroy();
  }
  return Object.keys(pages).length ? { pages } : null;
}

/** OCR payload for a file, or null when it needs none (DOCX, PDFs with a text layer). */
export async function browserOcr(file: File, progress: Progress = () => {}): Promise<OcrPayload | null> {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return ocrPdf(file, progress);
  if (file.type.startsWith("image/") || /\.(png|jpe?g)$/.test(name)) {
    progress("Reading the photo…");
    return ocrImage(file);
  }
  return null;
}
