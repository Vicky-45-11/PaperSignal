# Deployment

PaperSignal is **not deployed**. This guide describes how it could be; nothing here has been run against a hosting provider, and any paid resources need the owner's approval first.

## Components
1. PostgreSQL 16 with the `vector` extension.
2. API container (`apps/api/Dockerfile`): runs migrations then Uvicorn on port 8000.
3. One or more workers (same image, command `python -m papersignal.jobs.worker`).
4. Web container (`apps/web/Dockerfile`) with `PAPERSIGNAL_API_ORIGIN` pointing at the API.
5. Persistent storage for `/data/storage`, shared by API and workers (a volume, or replace `papersignal/storage.py` with an object-store backend).

## Required configuration
See `.env.example`. At minimum: `PAPERSIGNAL_ENV=production`, `PAPERSIGNAL_SECRET_KEY` (32+ random characters), `PAPERSIGNAL_DATABASE_URL`, `PAPERSIGNAL_COOKIE_SECURE=true`, `PAPERSIGNAL_TRUSTED_PROXIES` (the web server's address), `NEXT_PUBLIC_SITE_URL`.

## Single host with Docker Compose
```bash
cp .env.example .env    # fill in secrets
docker compose -f infrastructure/docker/compose.yml --env-file .env up -d --build
docker compose -f infrastructure/docker/compose.yml exec api python -m papersignal.seed   # demo data
```
Put a TLS-terminating reverse proxy in front of port 3000. The Dockerfiles and compose file were written for this build but **have not been built or run** in the development environment.

## Managed platforms
Any platform that runs containers and offers managed Postgres with pgvector works (for example a container service plus a managed Postgres). Supabase can host the database: point `PAPERSIGNAL_DATABASE_URL` at it; the row-level security policies also cover Supabase's `authenticated` role.

## After deploying
- Create the first admin by listing their email in `PAPERSIGNAL_ADMIN_EMAILS` before they sign up.
- Review `/privacy` and `/terms` for your jurisdiction and fill in the operator details.
- Back up the database and the storage volume.

## Static edition (GitHub Pages)

A free, read-only edition is published at https://vicky-45-11.github.io/PaperSignal/ from the `gh-pages` branch.

How it is built:

1. Run the API and web app locally with the synthetic demo seeded.
2. `node apps/web/scripts/record-static-api.mjs /tmp/static-api /PaperSignal` calls the real API for every demo view (topic, paper and fingerprint details, replay, an optimiser grid, the suggested Copilot questions) and crawls every demo route, saving each response plus original files and page images.
3. `apps/web/scripts/build-static.sh /tmp/static-api` copies the web app to `apps/web-static`, removes the signed-in workspace, admin and server proxy, and builds a static export with `NEXT_PUBLIC_STATIC_DEMO=1`.
4. Copy `apps/web-static/out` (it includes `.nojekyll`) to the root of the `gh-pages` branch and push.

In static mode `lib/api.ts` answers from `/static-api/manifest.json`. A request that was not recorded shows a clear "not available in the static demo" message; nothing is invented. Not available: accounts, uploads, writes, search, more than one filter at a time, and Copilot questions beyond the suggested ones. GitHub Pages is free only while the repository is public.

## Free full deployment (Vercel + Supabase)

The full app (accounts, uploads, analysis, Copilot, search and filters) runs on free tiers:

| Piece | Where | Notes |
|---|---|---|
| Database and file storage | Supabase free project | Files live in the `stored_files` table (`PAPERSIGNAL_STORAGE_BACKEND=db`), so no storage key is needed. Free projects pause after a week without traffic. |
| API (FastAPI) | Vercel project with root `apps/api` | `api/index.py` + `vercel.json`. No background worker: the browser calls `POST /api/jobs/pump` while jobs are pending. |
| Web (Next.js) | Vercel project with root `apps/web` | Rewrites `/api/*` to the API project, so cookies stay first-party. |

The database schema was applied as the `papersignal_app` role, which owns every table. Row level security is on for all tables and Supabase's `anon` and `authenticated` roles have no grants, so the Supabase REST API exposes nothing.

API project environment variables:

```
PAPERSIGNAL_ENV=production
PAPERSIGNAL_SECRET_KEY=<48+ random characters>
PAPERSIGNAL_DATABASE_URL=postgresql+psycopg://papersignal_app.<project-ref>:<password>@<pooler-host>:6543/postgres
PAPERSIGNAL_DB_NULL_POOL=1
PAPERSIGNAL_STORAGE_BACKEND=db
PAPERSIGNAL_JOB_PUMP_ENABLED=1
PAPERSIGNAL_AUTO_SEED_DEMO=1
PAPERSIGNAL_OCR_ENABLED=0
PAPERSIGNAL_MAX_UPLOAD_MB=20
PAPERSIGNAL_UPLOAD_CHUNK_MB=3.5
PAPERSIGNAL_COOKIE_SECURE=1
PAPERSIGNAL_SANDBOX_RLIMITS=0
```

Web project environment variable: `PAPERSIGNAL_API_ORIGIN=https://<api-project>.vercel.app`.

What differs from a server with Docker:

- **OCR runs in the browser.** Tesseract does not fit in a Vercel function, so scanned pages and photos are read with Tesseract.js (self-hosted under `/ocr`) before upload, and their text is sent with the original file. The server treats that text as untrusted, like any document text.
- **Large files are sent in parts** (`/api/uploads/chunk`) because Vercel limits a request body to 4.5 MB. Responses have the same limit, so "Open original" fails for files over about 4 MB; page images still work.
- **The demo seeds itself** on the first visit to `/api/demo` (about 20–60 seconds; other visitors get "being prepared, try again").
- Processing happens only while a signed-in user has the app open.
