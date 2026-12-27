# Product specification

**PaperSignal, the Academic Intelligence Operating System.** It turns a student's collection of past examination papers into evidence-backed topic patterns, explainable study priorities and a personal preparation plan.

## Users
University and college students preparing for semester or board examinations who have several years of past papers; secondarily, tutors who prepare students.

## Non-negotiables
- Never predict or promise exam questions. The Signal Score is a priority heuristic, never a probability.
- Every insight links to the questions, papers and pages behind it.
- Private by default; users can export and delete everything.
- No invented statistics, testimonials or adoption numbers anywhere in the product or its marketing.

## Environments and features
| Environment | Features |
|---|---|
| Command Centre | Today's study block, Signal Readiness, recent uploads, what changed in the latest analysis, Copilot (`⌘J`), command palette (`⌘K`) |
| The Archive | Subjects with syllabus and exam date; multi-file upload (PDF, scanned PDF, JPG, PNG, DOCX) with progress, cancel, retry, duplicate detection; Verification Studio (page overlays, edit, split, merge, confirm) |
| The Observatory | Recurrence heatmap, unit share, exam structure, emerging and fading topics, coverage gaps, question families, intent mix; Exam Time Machine (replay); Question Fingerprints |
| The Atlas | Knowledge Atlas (prerequisite graph with list alternative); topic pages with every question, score breakdown and drift |
| The Strategy Room | Preparation Optimiser, Alternate Futures, study plans (calendar export), Strategy Room overview, Exam War Room |
| The Study Studio | Mock exams (full, unit, topic, weak, MCQ, mixed) with timer and autosave; Answer Studio; flashcards (SM-2); Focus Room |
| The Evidence Ledger | Score derivations, backtests against baselines, analysis versions and comparison, topic challenges |
| Account | Academic Passport (progress), Community Archive (share with rights confirmation, moderation, reports), settings (theme, motion, profile, score weights), export, delete |
| Admin | Overview, users, documents (masked), jobs, moderation, usage, system health and feature flags |
| Public | Landing page, live demo on 16 synthetic papers, features, methodology, help (with feedback), changelog, privacy, terms, sign-in, sign-up |

## Out of scope (for now)
Predicting questions; scraping university portals or anything behind authentication; grading descriptive answers as an examiner; social features beyond the moderated Community Archive.
