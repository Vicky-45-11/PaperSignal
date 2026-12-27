import type { Metadata } from "next";
import { PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = { title: "Changelog", description: "What has changed in PaperSignal.", alternates: { canonical: "/changelog" } };

const ENTRIES: { v: string; date: string; title: string; items: string[] }[] = [
  { v: "0.1.0", date: "27 December 2026", title: "First release", items: [
    "Ingestion for PDF, scanned PDF (OCR), JPG, PNG and DOCX, with sandboxed parsing, duplicate detection and a durable job queue.",
    "Question segmentation with sections, sub-parts, either-or alternatives, marks and paper metadata.",
    "Verification Studio with page overlays, edits, splits and versioned corrections.",
    "Signal Engine: syllabus-constrained topic mapping, question families, intent, Signal Score with configurable weights, drift and backtesting.",
    "Observatory, Exam Replay, Question Fingerprints, Knowledge Atlas and topic pages.",
    "Preparation Optimiser, Alternate Futures, study plans and the War Room.",
    "Mock exams, Answer Studio, SM-2 flashcards and the Focus Room.",
    "Evidence Ledger, Copilot with citations, Command Centre and Signal Readiness.",
    "Academic Passport, Community Archive with moderation, and an administration area.",
    "Public demo on sixteen synthetic papers.",
  ] },
];

export default function Changelog() {
  return (
    <>
      <PageIntro kicker="Changelog" title="What changed, and when." />
      <div className="mx-auto max-w-[1240px] px-5 pb-20 sm:px-8">
        {ENTRIES.map((e) => (
          <article key={e.v} className="grid gap-6 border-t border-line py-10 lg:grid-cols-[220px_1fr]">
            <div><p className="font-mono text-[13px] text-accent">v{e.v}</p><p className="mt-1 text-[14px] text-muted">{e.date}</p></div>
            <div className="prose-ps"><h2 className="font-serif text-[1.8rem] text-ink">{e.title}</h2><ul>{e.items.map((i) => <li key={i}>{i}</li>)}</ul></div>
          </article>
        ))}
      </div>
    </>
  );
}
