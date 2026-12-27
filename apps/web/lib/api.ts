/* Same-origin API client. Cookie session + double-submit CSRF header on writes. */
import { STATIC_DEMO, StaticUnavailable, staticFetch } from "./static-demo";

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors?: { field: string; message: string }[]) {
    super(message);
  }
}

function csrf(): string {
  if (typeof document === "undefined") return "";
  const m = document.cookie.match(/(?:^|; )ps_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  if (STATIC_DEMO) {
    try {
      return (await staticFetch((init.method ?? "GET").toUpperCase(), path, init.json)) as T;
    } catch (e) {
      throw new ApiError(e instanceof StaticUnavailable ? 403 : 0, e instanceof Error ? e.message : "Unavailable in the static demo.");
    }
  }
  const headers = new Headers(init.headers);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.json);
  }
  const method = (init.method ?? "GET").toUpperCase();
  if (method !== "GET") headers.set("x-csrf-token", csrf());
  let res: Response;
  try {
    res = await fetch(path.startsWith("/api") ? path : `/api${path}`, { ...init, method, headers, body, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "You appear to be offline. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get("content-type") ?? "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof data === "object" && data && "detail" in data ? String((data as { detail: unknown }).detail) : `Request failed (${res.status})`;
    if (res.status === 401 && typeof window !== "undefined" && window.location.pathname.startsWith("/app")) {
      // A full reload on expiry is deliberate: it drops every cached query from the old session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}&expired=1`);
    }
    throw new ApiError(res.status, msg, (data as { errors?: { field: string; message: string }[] })?.errors);
  }
  return data as T;
}

export const pct = (v: number | null | undefined, d = 0) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
export const fmt = (v: number | null | undefined, d = 0) => (v == null ? "—" : v.toFixed(d));
