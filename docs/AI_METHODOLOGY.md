# AI methodology

The public, reader-friendly version is the `/methodology` page. This document records the technical detail behind it.

## Principles
1. PaperSignal describes the past. It never states or implies that a question will appear.
2. The Signal Score is a weighted heuristic, shown with its components, never as a probability.
3. Absence never raises a score (no gambler's fallacy).
4. Every claim is traceable to questions, papers and pages.
5. The core pipeline is deterministic and needs no language model.

## Extraction
- PyMuPDF text with line boxes; pages with too little text are rendered at 220 dpi in greyscale and read by Tesseract (`--psm 4`), keeping per-line confidence.
- DOCX via python-docx, paragraphs and tables in reading order.
- Runs in `engine/sandbox.py`: `RLIMIT_AS`, `RLIMIT_CPU`, `RLIMIT_FSIZE`, wall-clock timeout, page cap (60).

## Segmentation
Rules for question numbers (`1.`, `11. (a) (i)`, `Q3`), section headers (`PART A`), `Or` markers, marks in brackets and section-level marks (`10 x 2 = 20`). Uncertain items are flagged `needs_review`. Metadata (institution, session, year, code, duration, total marks) is parsed from the header with per-field confidence.

## Embeddings: `lsa-hash-v1`
Hashed word and character 3–5-gram TF-IDF (2^18 buckets each, sublinear tf), reduced with truncated SVD (LSA) fit per subject, L2-normalised. Similarity used for families and retrieval is `0.55 × latent cosine + 0.45 × lexical TF-IDF cosine`; Copilot retrieval additionally uses BM25. This is honestly lexical-latent: it captures shared vocabulary and co-occurrence, not deep paraphrase. A sentence-transformers provider is implemented (`PAPERSIGNAL_EMBEDDING_PROVIDER=sbert`) but was not evaluated here because model downloads were unavailable in the build environment.

## Topic mapping
With a syllabus: `score = 0.62 × keyword evidence + 0.38 × similarity to topic description`; primary topic if `score ≥ 0.06`; a secondary topic if within 72% of the best. Topics outside the syllabus are never created. Without a syllabus: agglomerative clustering (threshold 0.22) with c-TF-IDF labels. User corrections are stored and force the topic on later analyses.

## Families and intent
Families: within a topic, questions linked at hybrid similarity ≥ 0.42. Intent: command-word rules (define, explain, compare, derive, design, apply, evaluate, list, analyse).

## Signal Score
`score = 100 × Σ wᵢ·cᵢ / Σ wᵢ` over components with data. Defaults: recurrence 0.30, marks 0.25, recent 0.15, syllabus 0.15, consistency 0.05, mastery gap 0.10. Missing components are excluded and their weight redistributed; the breakdown reports effective weights. Evidence strength: insufficient (fewer than 4 papers), strong (≥ 8 papers and ≥ 3 appearances), moderate (≥ 2 appearances), limited. Weights are configurable per subject and recorded with each analysis.

## Backtesting
For each paper after the first 4, scores are computed from earlier papers only; the top-K topics are compared with the held-out paper (precision, recall, answerable-marks coverage counting either-or groups once, nDCG). Baselines: historical frequency, recent frequency, uniform random (200 trials). Results are stored per analysis and shown in the Evidence Ledger, including when the Signal Score loses.

## Learning engines
- Optimiser: value per hour from score, marks share and mastery gap by strategy; greedy and exact 0/1 knapsack (0.25 h resolution); prerequisites bundled.
- Alternate Futures: bootstrap resampling of past papers; reports spread of historical coverage.
- SM-2 with one modification: intervals capped at 60% of days to the exam so cards recur before it.
- Mock exams: assembled in the paper's own schema; MCQs graded exactly; descriptive answers get advisory rubric feedback from intent and topic keywords.
- Signal Readiness: 45% priority-weighted mastery, 25% plan completion, 30% recent mock results, weights redistributed when missing.

## Language models
Optional (`PAPERSIGNAL_LLM_PROVIDER=anthropic`). Used only to phrase Copilot answers from retrieved evidence, outline answers and draft MCQ distractors. Output is labelled, cites its sources and never changes scores. Default model `claude-opus-5-6` (requires 30-day data retention; use `claude-opus-5-5` under zero data retention). Monthly token budget and timeout are enforced. Not exercised against the live API in this build because no key was configured.

## Measured quality
See [TEST_REPORT.md](TEST_REPORT.md). All figures are on synthetic data we generated, so they validate the pipeline, not real-world accuracy.
