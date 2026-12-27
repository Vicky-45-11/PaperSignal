/**
 * Static edition support. When NEXT_PUBLIC_STATIC_DEMO=1 the app is exported as plain files
 * (GitHub Pages) and every API call is answered from responses recorded from the real API
 * on the demo subject (scripts/record-static-api.mjs). Nothing is invented: a request that
 * was not recorded fails with a clear message instead of showing other data.
 */
export const STATIC_DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === "1";
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const OPT_HOURS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 50, 60, 70, 80];
export const OPT_BUFFERS = [0, 0.15, 0.3];
const nearest = (v: number, grid: number[]) => grid.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** Canonical key for a request. Must match scripts/record-static-api.mjs. */
export function staticKey(method: string, path: string, body?: unknown): string {
  const p = path.replace(/^\/api/, "");
  if (method === "GET") return `GET ${p}`;
  const b = (body ?? {}) as Record<string, unknown>;
  if (/\/optimise$/.test(p)) {
    return `POST ${p} ${nearest(Number(b.hours ?? 12), OPT_HOURS)}|${b.strategy ?? "balanced"}|${nearest(Number(b.revision_buffer ?? 0.15), OPT_BUFFERS)}`;
  }
  if (/\/copilot$/.test(p)) return `POST ${p} ${String(b.message ?? "").trim().toLowerCase()}`;
  return `${method} ${p} ${JSON.stringify(b)}`;
}

let manifest: Promise<Record<string, string>> | null = null;
function loadManifest() {
  manifest ??= fetch(`${BASE_PATH}/static-api/manifest.json`).then((r) => r.json());
  return manifest;
}

export class StaticUnavailable extends Error {}

export async function staticFetch(method: string, path: string, body?: unknown): Promise<unknown> {
  const m = await loadManifest();
  const file = m[staticKey(method, path, body)];
  if (!file) {
    if (method === "GET" && path.includes("?")) throw new StaticUnavailable("This filter or search needs the full app. The static demo includes the unfiltered views and single filters.");
    if (/\/copilot$/.test(path)) throw new StaticUnavailable("In the static demo, Copilot answers only the suggested questions.");
    if (method !== "GET") throw new StaticUnavailable("This is a read-only static demo. Changes, uploads and accounts need the full app.");
    throw new StaticUnavailable("This view is not included in the static demo.");
  }
  const res = await fetch(`${BASE_PATH}/static-api/${file}`);
  return res.json();
}

/** Prefix a site-relative URL (public files) with the deployment base path. */
export const withBase = (u: string) => (u.startsWith("/") ? `${BASE_PATH}${u}` : u);
