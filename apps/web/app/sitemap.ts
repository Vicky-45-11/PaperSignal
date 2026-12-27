import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const PAGES: [string, number][] = [
  ["/", 1], ["/demo", 0.9], ["/features", 0.8], ["/tools", 0.7], ["/helper", 0.6], ["/methodology", 0.8], ["/help", 0.6],
  ["/changelog", 0.4], ["/privacy", 0.3], ["/terms", 0.3], ["/signup", 0.5], ["/login", 0.3],
  ["/demo/observatory", 0.7], ["/demo/atlas", 0.6], ["/demo/optimiser", 0.6], ["/demo/evidence", 0.6],
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-27");
  return PAGES.map(([p, priority]) => ({ url: `${SITE}${p}`, lastModified, priority }));
}
