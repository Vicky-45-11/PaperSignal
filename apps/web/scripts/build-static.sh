#!/usr/bin/env bash
# Build the static edition (GitHub Pages) into apps/web-static/out.
#   scripts/build-static.sh <recorded static-api dir> [basePath] [siteUrl]
set -euo pipefail
WEB="$(cd "$(dirname "$0")/.." && pwd)"
REC="$(cd "$1" && pwd)"
BASE="${2:-/PaperSignal}"
SITE="${3:-https://vicky-45-11.github.io/PaperSignal}"
DST="$WEB/../web-static"
rm -rf "$DST" && mkdir -p "$DST"
tar -C "$WEB" --exclude=node_modules --exclude='.next*' --exclude=test-results --exclude=e2e --exclude=out -cf - . | tar -C "$DST" -xf -
ln -s "$WEB/node_modules" "$DST/node_modules"
cd "$DST"
# Server-only areas do not exist in the static edition.
rm -rf app/app app/admin proxy.ts "app/demo/mock-exams/[attemptId]"
cp -r "$REC" public/static-api
node - "$REC/params.json" <<'JS'
const fs = require("fs");
const p = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const body = (name, values, C) => `\nexport const dynamicParams = false;\nexport async function generateStaticParams() {\n  return ${JSON.stringify(values.map((v) => ({ [name]: v })))};\n}\nexport default function Page() {\n  return <${C} />;\n}\n`;
const page = (comp, name, values) => `import Screen from "@/components/env/${comp}";\n` + body(name, values, "Screen");
const named = (comp, exp, name, values) => `import { ${exp} } from "@/components/env/${comp}";\n` + body(name, values, exp);
const read = (f) => fs.readFileSync(f, "utf8");
for (const [route, name, values] of [["topics/[topicId]", "topicId", p.topics], ["papers/[paperId]", "paperId", p.papers], ["subjects/[subjectId]", "subjectId", [p.subjectId]], ["analysis/[analysisId]", "analysisId", [p.analysisId]]]) {
  const f = `app/demo/${route}/page.tsx`;
  const src = read(f);
  let m = src.match(/export \{ default \} from "@\/components\/env\/([\w-]+)"/);
  if (m) { fs.writeFileSync(f, page(m[1], name, values)); continue; }
  m = src.match(/export \{ (\w+) as default \} from "@\/components\/env\/([\w-]+)"/);
  if (m) { fs.writeFileSync(f, named(m[2], m[1], name, values)); continue; }
  throw new Error("Unrecognised page file " + f + ":\n" + src);
}
JS
cat > next.config.ts <<CFG
import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  basePath: "${BASE}",
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  transpilePackages: ["@papersignal/ui", "@papersignal/contracts"],
};
export default config;
CFG
NEXT_PUBLIC_STATIC_DEMO=1 NEXT_PUBLIC_BASE_PATH="$BASE" NEXT_PUBLIC_SITE_URL="$SITE" NEXT_TELEMETRY_DISABLED=1 npx next build
touch out/.nojekyll
echo "Static edition built in $DST/out"
