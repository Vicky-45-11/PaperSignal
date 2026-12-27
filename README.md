<p align="center"><img src="docs/assets/github-banner.png" alt="PaperSignal — Find the signal in the past." width="100%"></p>

# PaperSignal

**Academic intelligence for past examination papers.** Upload years of papers (PDF, scans, photos or Word files) and PaperSignal extracts every question, maps it to your syllabus, shows how topics have recurred and shifted, and turns that history into an explainable study plan.

PaperSignal never predicts exam questions. Its **Signal Score** is a transparent study-priority heuristic, not a probability, and every number links back to the questions it came from.

**Live static demo:** https://vicky-45-11.github.io/PaperSignal/ — the landing page, public pages and a read-only demo built from synthetic papers. It is a static export of responses recorded from the real API, so accounts, uploads, search, combined filters and free-form Copilot questions are not available there. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#static-edition-github-pages).

## What is in this repository

| Path | What it is |
|---|---|
| `apps/web` | Next.js 16 app: landing page, public pages, the workspace (six environments), admin area, Playwright tests |
| `apps/api` | FastAPI service: ingestion, Signal Engine, learning engines, auth, durable job queue, pytest suite |
| `apps/worker` | How to run the job worker (it shares code with the API) |
| `packages/ui` | Brand components: symbol, wordmark, Signal Line |
| `packages/contracts` | TypeScript types shared by the web app |
| `packages/config` | Shared TypeScript config |
| `infrastructure/docker` | Docker Compose stack (Postgres + pgvector, API, workers, web) |
| `tests/eval` | Evaluation harness and latest results on the labelled synthetic corpus |
| `docs/` | Product spec, architecture, design system, methodology, security, deployment, status, decisions, test report |

## Quick start (local development)

Requirements: Node 22 with pnpm 10, Python 3.13, PostgreSQL 16 with pgvector, Tesseract OCR.

```bash
pnpm install
pip install -r apps/api/requirements-dev.txt

# database
createuser papersignal --pwprompt          # password: papersignal (or set PAPERSIGNAL_DATABASE_URL)
createdb -O papersignal papersignal
cd apps/api
alembic upgrade head
python -m papersignal.seed                 # synthetic demo subject (16 papers)

# API with an in-process worker
PAPERSIGNAL_INLINE_WORKER=1 uvicorn papersignal.main:app --port 8000

# web (another terminal, repository root)
pnpm --filter @papersignal/web dev         # http://localhost:3000
```

Or run everything in containers: `cp .env.example .env`, set `PAPERSIGNAL_SECRET_KEY`, then
`docker compose -f infrastructure/docker/compose.yml --env-file .env up --build`.

## Tests

```bash
cd apps/api && python -m pytest tests -q                     # 42 tests, needs a papersignal_test database
python tests/eval/evaluate_corpus.py                          # evaluation on the synthetic corpus
cd apps/web && npx playwright test --trace off               # 51 end-to-end tests, needs API + web running
pnpm --filter @papersignal/web typecheck && pnpm --filter @papersignal/web lint
```

Results from the latest run are in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Language models

Everything works without a language model. Optionally, set `PAPERSIGNAL_LLM_PROVIDER=anthropic` and an API key to let Copilot and the Answer Studio phrase answers from retrieved evidence. The default model is `claude-opus-5-6`, which requires 30-day data retention at Anthropic; under zero data retention configure `claude-opus-5-5`.

## Status

A working local build, not yet deployed. See [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) for what is complete, what is limited, and what is next.

## Documentation

[Product spec](docs/PRODUCT_SPEC.md) · [Architecture](docs/ARCHITECTURE.md) · [Design system](docs/DESIGN_SYSTEM.md) · [AI methodology](docs/AI_METHODOLOGY.md) · [Security](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Decisions](docs/DECISIONS.md) · [Changelog](docs/CHANGELOG.md) · [Test report](docs/TEST_REPORT.md)
