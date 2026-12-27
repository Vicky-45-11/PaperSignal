# Project status — 27 December 2026

**State:** complete local build. Not pushed to GitHub, not deployed, no paid resources created.

## Working and tested
- Ingestion of PDF, scanned PDF (OCR), JPG/PNG and DOCX, with sandboxed parsing, duplicate detection, retry and cancel.
- Segmentation, metadata, Verification Studio with page overlays and edits.
- Signal Engine (mapping, families, intent, Signal Score, drift, backtesting) and every learning engine.
- The full workspace (six environments), admin area, public demo, landing page, public pages, sign-in/sign-up.
- 42 API tests, 51 end-to-end tests, type check, lint and production build all pass (see TEST_REPORT.md).

## Built but not verified here
- Dockerfiles, Compose stack and the GitHub Actions workflow (no Docker daemon or CI run in this environment).
- The optional sentence-transformers embedding provider (model download blocked).
- Live Claude API calls (no API key configured); the code paths fall back to retrieval-only answers.

## Deployed

- Static read-only edition on GitHub Pages: https://vicky-45-11.github.io/PaperSignal/ (see DEPLOYMENT.md). The full app can run free on Vercel + Supabase (see DEPLOYMENT.md, "Free full deployment"); the Supabase project and schema exist, and the Vercel projects are connected by the owner.

## Known gaps
- Email verification and password reset (need an email provider).
- Rate limiting is per process; needs a shared store for multiple API instances.
- Accuracy has only been measured on our synthetic corpus. Real papers vary far more; a labelled set of real (rights-cleared) papers is the most valuable next step.
- OCR quality on poor phone photos is untested beyond the synthetic scan.
- Privacy policy and terms are drafts for an operator to review.
- Workspace screens were checked on desktop and the public site on mobile; deeper mobile polish of dense workspace views (heatmap, Atlas) is worth another pass.

## Next steps (suggested)
1. Owner review of the local build, then a private GitHub repository (on approval).
2. Collect 30–50 real, rights-cleared papers and extend `tests/eval` with them.
3. Choose hosting; add email (verification, reset) and object storage.
4. Nonce-based CSP and a shared rate limiter before public launch.
