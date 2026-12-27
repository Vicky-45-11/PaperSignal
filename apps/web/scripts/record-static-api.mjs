// Records real API responses for the demo subject so the static edition (GitHub Pages)
// can serve them as files. Run against a local stack with the demo seeded:
//   node scripts/record-static-api.mjs <outDir> <basePath>
// Keys must match lib/static-demo.ts (staticKey).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const OUT = path.resolve(process.argv[2] ?? "static-api");
const BASE = process.argv[3] ?? "";
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:8000";
const EXE = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

const OPT_HOURS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 50, 60, 70, 80];
const OPT_BUFFERS = [0, 0.15, 0.3];
const STRATEGIES = ["balanced", "max_marks", "weak_topics", "full_coverage", "emergency"];
const SUGGESTIONS = ["Why is the top topic ranked first?", "Show every 13-mark question on LSTM", "Which topics are emerging recently?", "What changed in the latest syllabus?", "Plan my next 3 days"];
const nearest = (v, g) => g.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
function staticKey(method, p, body) {
  p = p.replace(/^\/api/, "");
  if (method === "GET") return `GET ${p}`;
  const b = body ?? {};
  if (/\/optimise$/.test(p)) return `POST ${p} ${nearest(Number(b.hours ?? 12), OPT_HOURS)}|${b.strategy ?? "balanced"}|${nearest(Number(b.revision_buffer ?? 0.15), OPT_BUFFERS)}`;
  if (/\/copilot$/.test(p)) return `POST ${p} ${String(b.message ?? "").trim().toLowerCase()}`;
  return `${method} ${p} ${JSON.stringify(b)}`;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "files"), { recursive: true });
const manifest = {};
const files = new Map(); // paperId -> {file_url}
const signedRe = /\/api\/papers\/([0-9a-f]{32})\/(file|pages\/(\d+)\.png)\?exp=\d+&(?:amp;)?sig=[0-9a-f]+/g;

function store(key, text) {
  for (const m of text.matchAll(signedRe)) files.set(m[1], true);
  const rewritten = text.replace(signedRe, (_m, id, kind) => `${BASE}/static-api/files/${id}/${kind}?static`);
  const file = createHash("sha1").update(key).digest("hex").slice(0, 16) + ".json";
  fs.writeFileSync(path.join(OUT, file), rewritten);
  manifest[key] = file;
}

async function get(p) {
  const r = await fetch(`${API}/api${p}`);
  if (!r.ok) throw new Error(`${p} ${r.status}`);
  const t = await r.text();
  store(staticKey("GET", p), t);
  return JSON.parse(t);
}
async function post(p, body) {
  const r = await fetch(`${API}/api${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) { console.warn("skip", p, r.status); return null; }
  const t = await r.text();
  store(staticKey("POST", p, body), t);
  return JSON.parse(t);
}

// ---- 1. Direct API calls for everything enumerable
const demo = await get("/demo");
const sid = demo.subject_id;
const S = `/subjects/${sid}`;
await get(S);
const analysis = await get(`${S}/analysis`);
const questions = await get(`${S}/questions`);
const papers = await get(`${S}/papers`);
for (const t of analysis.topics) await get(`${S}/topics/${encodeURIComponent(t.key)}`);
for (const q of questions) await get(`/questions/${q.id}/fingerprint`);
for (const p of papers) await get(`/papers/${p.id}`);
const replay = await get(`${S}/replay`);
for (const r of replay.rows) for (const k of replay.ks) await get(`${S}/replay/${r.paper_id}?k=${k}`);
for (const h of OPT_HOURS) for (const b of OPT_BUFFERS) for (const s of STRATEGIES) await post(`${S}/optimise`, { hours: h, strategy: s, revision_buffer: b });
for (const m of SUGGESTIONS) await post(`${S}/copilot`, { message: m, topic: null });
console.log("direct calls recorded:", Object.keys(manifest).length);

// ---- 2. Browser crawl to capture every other request exactly as the UI makes it
const browser = await chromium.launch(EXE ? { executablePath: EXE } : {});
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await ctx.addInitScript(() => sessionStorage.setItem("ps.intro", "1"));
const page = await ctx.newPage();
page.on("response", async (res) => {
  const req = res.request();
  const u = new URL(req.url());
  if (!u.pathname.startsWith("/api/") || !res.ok()) return;
  if (!(res.headers()["content-type"] ?? "").includes("json")) return;
  let body;
  try { body = req.postDataJSON(); } catch { body = undefined; }
  const key = staticKey(req.method(), u.pathname + u.search, body);
  if (manifest[key]) return;
  try { store(key, await res.text()); } catch { /* navigation raced */ }
});
const routes = ["", "observatory", "atlas", "fingerprints", "exam-replay", "evidence", "optimiser", "alternate-futures", "strategy", "study-plan", "war-room",
  "answer-studio", "mock-exams", "flashcards", "focus", "subjects", `subjects/${sid}`, "archive", "upload", "progress", "community", "settings", `analysis/${analysis.analysis?.id ?? ""}`];
for (const r of routes) {
  await page.goto(`${WEB}/demo/${r}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
}
// single-filter variants on filterable screens
for (const r of ["observatory", "evidence"]) {
  await page.goto(`${WEB}/demo/${r}`, { waitUntil: "networkidle" });
  const selects = page.locator("main select");
  const n = await selects.count();
  for (let i = 0; i < n; i++) {
    const sel = selects.nth(i);
    const values = await sel.locator("option").evaluateAll((os) => os.map((o) => o.value));
    const initial = await sel.inputValue();
    for (const v of values) {
      if (v === initial) continue;
      await sel.selectOption(v);
      await page.waitForLoadState("networkidle");
    }
    await sel.selectOption(initial);
    await page.waitForLoadState("networkidle");
  }
}
// Observatory tabs and Alternate Futures interactions
await page.goto(`${WEB}/demo/observatory`, { waitUntil: "networkidle" });
for (const name of ["Unit weight over time", "Paper structure"]) { await page.getByRole("tab", { name }).click().catch(() => {}); await page.waitForLoadState("networkidle"); }
await browser.close();

// ---- 3. Original files and page renders (served signed; fetched here as the public viewer)
for (const p of papers) {
  const d = JSON.parse(fs.readFileSync(path.join(OUT, manifest[`GET /papers/${p.id}`]), "utf8"));
  const live = await (await fetch(`${API}/api/papers/${p.id}`)).json();
  const dir = path.join(OUT, "files", p.id);
  fs.mkdirSync(path.join(dir, "pages"), { recursive: true });
  const f = await fetch(`${API}${live.file_url}`);
  fs.writeFileSync(path.join(dir, "file"), Buffer.from(await f.arrayBuffer()));
  const nPages = d.page_count ?? (d.pages?.length ?? 1);
  if (!p.mime.includes("word")) {
    for (let n = 1; n <= nPages; n++) {
      const img = await fetch(`${API}${live.file_url.replace("/file?", `/pages/${n}.png?`)}`);
      if (img.ok) fs.writeFileSync(path.join(dir, "pages", `${n}.png`), Buffer.from(await img.arrayBuffer()));
    }
  }
}

fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest));
fs.writeFileSync(path.join(OUT, "params.json"), JSON.stringify({ subjectId: sid, analysisId: analysis.analysis?.id ?? null, topics: analysis.topics.map((t) => t.key), papers: papers.map((p) => p.id) }));
console.log("recorded", Object.keys(manifest).length, "responses");
