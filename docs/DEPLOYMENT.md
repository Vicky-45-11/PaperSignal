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
