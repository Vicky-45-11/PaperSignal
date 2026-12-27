# Architecture

```
Browser ──► Next.js (apps/web) ──/api/* rewrite──► FastAPI (apps/api) ──► PostgreSQL 16 + pgvector
              │  public pages, demo, workspace           │   auth, archive, intelligence,      ▲
              │  proxy.ts guards /app and /admin         │   strategy, study, platform         │
              │                                          ▼                                     │
              │                                   analysis_jobs (durable queue) ◄── workers ───┘
              │                                          │        (python -m papersignal.jobs.worker)
              └── static demo-snapshot.json              ▼
                  (landing page visualisations)    private file storage (per-owner directories)
```

## Web (`apps/web`)
- **Next.js 16.5** (App Router, Turbopack, `proxy.ts`), React 19, Tailwind CSS 4, TanStack Query, Zustand (persisted preferences), Radix primitives, cmdk, React Flow (Atlas), Recharts/d3 for a few charts, Motion.
- Route groups: `(site)` public pages with header/footer, `(auth)` sign-in/sign-up, `app/` workspace, `demo/` the same screens read-only on the demo subject, `admin/`.
- `/app/*` and `/demo/*` route files re-export the same components from `components/env/*`. A `WorkspaceContext` (`subjectId`, `demo`, `base`) decides data source and whether writes are offered.
- The API is reached same-origin through a rewrite (`/api/*` → `PAPERSIGNAL_API_ORIGIN`), so cookies stay first-party and no API origin is exposed to the browser.
- The landing page reads `public/demo-snapshot.json`, exported from a real analysis of the synthetic corpus (`apps/api/scripts/export_demo_snapshot.py`), so it works without the API.

## API (`apps/api/papersignal`)
| Module | Responsibility |
|---|---|
| `config.py` | Settings from `PAPERSIGNAL_*` environment variables |
| `models.py` | 36 SQLAlchemy tables (users, subjects, syllabus, papers, questions, analyses, topics, families, plans, mock exams, flashcards, mastery, community, audit, flags…) |
| `security.py` | Argon2id passwords, JWT session cookie, double-submit CSRF, HMAC-signed file links, rate limiter, trusted-proxy client IP, audit log |
| `engine/extract.py` | PDF text with positions (PyMuPDF), OCR fallback (Tesseract), images, DOCX |
| `engine/sandbox.py` | Runs extraction in a subprocess with memory, CPU, file-size and wall-clock limits |
| `engine/segment.py` | Questions, sub-parts, sections, either-or groups, marks, paper metadata |
| `engine/embeddings.py` | `lsa-hash-v1` (hashed TF-IDF + LSA); optional sentence-transformers provider |
| `engine/topics.py` | Syllabus-constrained mapping, clustering without a syllabus, families |
| `engine/history.py` | Topic statistics, Signal Score, evidence strength, drift, backtesting |
| `engine/optimiser.py` | Greedy and exact knapsack preparation optimiser |
| `engine/learning.py` | Study plans, SM-2, Alternate Futures bootstrap, mock assembly, rubric feedback |
| `engine/retrieval.py` | Hybrid BM25 + vector retrieval for Copilot and search |
| `engine/llm.py` | Optional Anthropic client with budget and timeout; never required |
| `jobs/queue.py` | Postgres job queue: idempotency keys, `FOR UPDATE SKIP LOCKED`, retries with backoff, dead letter, cancel |
| `jobs/pipeline.py` | ingest → segment → store; debounced, fingerprinted analysis runs |
| `routers/*` | 108 HTTP endpoints in six routers |

### Processing flow
1. Upload: size and type are checked by content (magic bytes), duplicates by SHA-256, the file goes to private storage and an `ingest` job is queued.
2. A worker claims the job, extracts in the sandbox, OCRs pages without text, segments questions and reads metadata, and stores everything with page positions.
3. When a subject's inputs change, an `analyse` job is queued with a fingerprint of the inputs; identical inputs are never re-analysed.
4. Analysis embeds questions, maps them to syllabus topics, builds families, computes statistics, scores, drift and the backtest, and writes a new immutable `analysis_versions` row.

### Data isolation
Every query is scoped to the authenticated owner in code (`services.get_subject` and friends return 404 for others' data). PostgreSQL row-level security policies (`alembic/versions/a1b2c3d4e5f6_row_level_security.py`) add defence in depth for any other database role; the API itself connects as the schema owner.
