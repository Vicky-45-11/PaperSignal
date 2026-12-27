# Test report

Run on 27 December 2026 in the development container (Python 3.13, Node 22, PostgreSQL 16 + pgvector, Tesseract 5, Chromium). Every result below comes from a command that was actually run; nothing is estimated.

## Summary
| Suite | Command | Result |
|---|---|---|
| API unit + integration | `cd apps/api && python -m pytest tests -q` | **42 passed**, 0 failed (≈75 s) |
| End-to-end (Playwright) | `cd apps/web && npx playwright test --trace off` | **51 passed**, 0 failed (desktop + mobile projects) |
| Type check | `pnpm --filter @papersignal/web typecheck` | pass |
| Lint | `pnpm --filter @papersignal/web lint` | pass, 0 warnings |
| Production build | `next build` | pass (all routes compiled) |
| Evaluation | `python tests/eval/evaluate_corpus.py` | see below; raw output in `tests/eval/latest-results.json` |

Not run: Docker image builds and `docker compose up`, the GitHub Actions workflow, the optional sentence-transformers provider, and live Claude API calls (no key configured).

## What the API tests cover
- **Engine:** segmentation recovers every question and its marks from PDF and DOCX; metadata; file-type sniffing rejects executables; score bounds and ordering; absence never raises a score; missing components redistribute weight; configurable weights; backtest uses only earlier papers; either-or groups counted once; optimiser respects budgets and required topics, knapsack never worse than greedy; SM-2 schedule, lapses and exam cap.
- **HTTP (against Postgres, migrated with Alembic):** sign-up validation, duplicate email, generic login errors, CSRF enforcement, unauthenticated refusal, sign out everywhere; full upload → ingest → analyse pipeline with syllabus-constrained mapping (> 80% accuracy asserted); duplicate and invalid uploads; signed file links (tamper, other user, anonymous); tenant isolation on reads, writes and uploads; demo read-only; account deletion removes stored files; export contains only the caller's data and no password hash; admin gating; anonymous feedback; trusted-proxy client IPs.
- **Learning flows:** optimiser endpoint, deterministic Alternate Futures with a seed, study plans within daily minutes plus calendar export, flashcard review scheduling, mock exam submission (exact MCQ grading, idempotent), Copilot cites questions and does not predict, dashboard, OCR of a scanned paper.

## What the E2E tests cover
Landing hero copy and live map, intro skip and once-per-session, reduced motion, every public page renders without console errors, methodology content, robots and sitemap, 404 page, ten demo screens load real data, heatmap table alternative, optimiser in the demo, read-only demo writes, command palette, protected-route redirect, sign-up → onboarding → upload → processed paper, admin closed to students, skip link and landmarks, labelled SVGs, no horizontal overflow on mobile.

## Evaluation (synthetic corpus)
The corpus is **16 synthetic papers we generated** for a fictional Deep Learning course (14 native PDFs, 1 scanned PDF read by OCR, 1 DOCX; 392 questions with ground truth). These numbers show the pipeline works on well-formed papers; they are not evidence of accuracy on real examinations.

| Measure | Result |
|---|---|
| Questions found | 392 / 392 (no extras) |
| Exact question text | 100% |
| Marks correct | 100% |
| Metadata (year, code, total marks, duration) | 16 / 16 each |
| Primary topic accuracy | 0.949 (true topic in assigned set: 0.977; 9 unmapped) |
| Intent accuracy | 0.967 |
| Family topic purity | 0.988 (85 families) |
| Clustering without syllabus (ARI) | 0.522 |

Backtest, mean share of the held-out paper's answerable marks covered by the top-K topics (12 held-out papers):

| Method | Top 5 | Top 8 | Top 10 |
|---|---|---|---|
| Signal Score | 49.6% | 62.8% | 70.8% |
| Historical frequency | 46.6% | 64.1% | 71.8% |
| Recent frequency | 46.3% | 63.2% | 71.5% |
| Uniform random | 36.7% | 54.3% | 64.7% |

The Signal Score is ahead of the frequency baselines at top 5 and slightly behind at top 8 and 10. Both clearly beat random.

## Bugs found by the tests and fixed
- Questions the engine could not map to any topic were silently missing from question lists; they are now listed as unmapped.
- The production secret-key check could never fire because a random default was always generated; production now refuses to start without an explicit key.
- Rate limiting saw every visitor as the web server's address; the API now reads `X-Forwarded-For` from trusted proxies only.
