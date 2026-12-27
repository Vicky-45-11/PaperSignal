// Copies the browser OCR and PDF assets into public/ocr so they are served from our own
// origin (the CSP allows no third-party CDNs). Runs before dev and build.
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const out = join(process.cwd(), "public", "ocr");
mkdirSync(out, { recursive: true });

const tesseractDir = dirname(require.resolve("tesseract.js/package.json"));
const fromTesseract = createRequire(join(tesseractDir, "package.json"));
const coreDir = dirname(fromTesseract.resolve("tesseract.js-core/package.json"));
const pdfDir = dirname(require.resolve("pdfjs-dist/package.json"));
const engDir = dirname(require.resolve("@tesseract.js-data/eng/package.json"));

copyFileSync(join(tesseractDir, "dist", "worker.min.js"), join(out, "worker.min.js"));
for (const f of readdirSync(coreDir)) if (/lstm\.wasm\.js$/.test(f)) copyFileSync(join(coreDir, f), join(out, f));
copyFileSync(join(engDir, "4.0.0_best_int", "eng.traineddata.gz"), join(out, "eng.traineddata.gz"));
copyFileSync(join(pdfDir, "build", "pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
console.log("OCR assets copied to public/ocr");
