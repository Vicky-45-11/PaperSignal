import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { Callout, CtaStrip, DocLayout, H2, PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = {
  title: "Methodology",
  description: "How PaperSignal extracts questions, maps topics, computes the Signal Score and tests itself against simple baselines. Including what it cannot do.",
  alternates: { canonical: "/methodology" },
};

type Metric = { mean: number; std: number };
type Backtest = { targets: number; min_train: number; summary: Record<string, Record<string, Record<string, Metric>>> };

function loadBacktest(): Backtest | null {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), "public", "demo-snapshot.json"), "utf8");
    return JSON.parse(raw).backtest as Backtest;
  } catch { return null; }
}

const METHODS: [string, string][] = [
  ["signal_score", "Signal Score"], ["historical_frequency", "Historical frequency"], ["recent_frequency", "Recent frequency"],
  ["marks_weighted", "Marks weighted"], ["syllabus_weight", "Syllabus weight"], ["uniform_random", "Uniform random"],
];

const TOC = [
  { id: "principles", label: "Principles" }, { id: "extraction", label: "1. Extraction" }, { id: "segmentation", label: "2. Segmentation" },
  { id: "mapping", label: "3. Topic mapping" }, { id: "families", label: "4. Question families" }, { id: "score", label: "5. Signal Score" },
  { id: "backtest", label: "6. Backtesting" }, { id: "planning", label: "7. Planning and practice" }, { id: "ai", label: "8. Use of language models" },
  { id: "limits", label: "Limits" },
];

export default function Methodology() {
  const bt = loadBacktest();
  const pct = (v?: number) => (v == null ? "—" : `${Math.round(v * 100)}%`);
  return (
    <>
      <PageIntro kicker="Methodology" title="How PaperSignal reads the past, and where it stops.">
        <p>Everything PaperSignal shows you is a summary of papers that already exist. This page explains each step, the exact formula behind the Signal Score, and how we check whether the ranking is any better than simple alternatives.</p>
      </PageIntro>
      <DocLayout toc={TOC}>
        <H2 id="principles">Principles</H2>
        <ul>
          <li><strong>No predictions.</strong> PaperSignal never says a question or topic will appear. The Signal Score is a study priority, not a probability.</li>
          <li><strong>Evidence first.</strong> Every number links back to the questions, papers and pages it came from.</li>
          <li><strong>No gambler&apos;s fallacy.</strong> A topic that has been missing for a few papers is never treated as &ldquo;due&rdquo;. Absence can lower a score; it never raises one.</li>
          <li><strong>You can overrule it.</strong> Extractions, metadata and topic assignments can be corrected. Corrections are versioned and respected by the next analysis.</li>
        </ul>

        <H2 id="extraction">1. Extraction</H2>
        <p>PDFs with a text layer are read directly, keeping the position of every line so the Verification Studio can highlight a question on the original page. Pages without usable text (scans, phone photos) are rendered and read with Tesseract OCR; each page records its OCR confidence. Word documents are read in reading order, including tables.</p>
        <p>Parsing runs in an isolated subprocess with memory, time and page limits, so a malformed file cannot affect anyone else. Duplicate uploads are detected by content hash.</p>

        <H2 id="segmentation">2. Segmentation and metadata</H2>
        <p>Rule-based segmentation recognises numbered questions, sub-parts, Part A/B/C sections, either-or alternatives and marks in their common written forms. Paper metadata (course, exam session, year, total marks, duration) is read from the header. Anything the rules are unsure about is flagged as needing review rather than silently guessed.</p>
        <Callout title="Check before you trust">The Verification Studio shows each extracted question next to the original page. Edits, splits and merges are recorded with who made them and when.</Callout>

        <H2 id="mapping">3. Topic mapping</H2>
        <p>When you provide a syllabus, topics come only from it: PaperSignal will not invent a topic that is not in your course. Each question is scored against every syllabus topic using a blend of keyword evidence (62%) and semantic similarity (38%). A question can carry a secondary topic when the runner-up is close. Low-scoring matches are marked uncertain.</p>
        <p>Similarity uses a local <code>lsa-hash-v1</code> embedding: hashed word and character TF-IDF features reduced with latent semantic analysis, blended with direct lexical overlap. It runs on the server, needs no external service, and is honestly lexical-latent rather than a large neural model. Without a syllabus, questions are clustered and the clusters are labelled from their own vocabulary.</p>

        <H2 id="families">4. Question families and intent</H2>
        <p>Questions that ask about the same idea are grouped into a family even when worded differently, using the hybrid similarity above (threshold 0.42) within each topic. Each question also gets an intent (define, explain, compare, derive, design, apply, evaluate, list) from its command words, which drives the Question Fingerprint and the Answer Studio structure.</p>

        <H2 id="score">5. The Signal Score</H2>
        <p>Each topic receives a score from 0 to 100. It is a weighted sum of normalised components, each between 0 and 1:</p>
        <table>
          <thead><tr><th>Component</th><th>Default weight</th><th>What it measures</th></tr></thead>
          <tbody>
            <tr><td>Recurrence</td><td>30</td><td>Share of analysed papers that contained the topic.</td></tr>
            <tr><td>Marks</td><td>25</td><td>Historical marks on the topic relative to the most heavily weighted topic.</td></tr>
            <tr><td>Recent emphasis</td><td>15</td><td>How often it appeared in the most recent papers.</td></tr>
            <tr><td>Syllabus weight</td><td>15</td><td>Teaching hours the syllabus allots, relative to the largest topic.</td></tr>
            <tr><td>Consistency</td><td>5</td><td>How evenly it has appeared over time. Long absences lower this; they never raise the score.</td></tr>
            <tr><td>Mastery gap</td><td>10</td><td>How much of the topic you have not yet mastered, from your reviews and practice.</td></tr>
          </tbody>
        </table>
        <p>When a component has no data (no syllabus hours, no practice yet), its weight is redistributed proportionally across the others, and the breakdown says so. You can change the weights in Settings; the analysis records which weights produced it. Every topic page shows its own breakdown, the papers behind it and an evidence-strength label (strong, moderate, limited, or insufficient when fewer than four papers are analysed) that depends on how many papers it rests on.</p>
        <Callout title="What the score is not" tone="gold">A score of 90 does not mean a 90% chance. It means that, by these weighted measures of the past, this topic deserves more of your preparation time than a topic scoring 40.</Callout>

        <H2 id="backtest">6. Backtesting</H2>
        <p>We test the ranking the only honest way available: replay history. For each paper after the first {bt?.min_train ?? 4}, we compute scores using only the earlier papers, take the top K topics, and measure how much of that held-out paper they covered. The same is done for simple baselines. If the Signal Score does not beat them on your papers, the Evidence Ledger shows that.</p>
        {bt && (
          <>
            <p>Results on the synthetic demo subject ({bt.targets} held-out papers, means across papers):</p>
            <table>
              <thead><tr><th>Method</th><th>Marks covered, top 5</th><th>Top 8</th><th>Top 10</th><th>Precision, top 8</th></tr></thead>
              <tbody>{METHODS.filter(([k]) => bt.summary[k]).map(([k, label]) => (
                <tr key={k}><td>{label}</td><td>{pct(bt.summary[k]["5"]?.marks_coverage.mean)}</td><td>{pct(bt.summary[k]["8"]?.marks_coverage.mean)}</td><td>{pct(bt.summary[k]["10"]?.marks_coverage.mean)}</td><td>{pct(bt.summary[k]["8"]?.precision.mean)}</td></tr>
              ))}</tbody>
            </table>
            <p>On this synthetic data the Signal Score is slightly ahead of plain historical frequency at top 5 and slightly behind at top 8 and 10. Synthetic data was generated by us, so these figures describe the demo only and say nothing about any real course. On your own subject, the Evidence Ledger runs the same test on your papers.</p>
          </>
        )}

        <H2 id="planning">7. Planning and practice</H2>
        <ul>
          <li><strong>Preparation Optimiser:</strong> chooses topics to fit your available hours, maximising historical marks covered per hour. A greedy method and an exact knapsack are both computed; either-or choices count once.</li>
          <li><strong>Alternate Futures:</strong> resamples past papers (bootstrap) to show the range of coverage a preparation set achieved historically. It describes spread in the past, not odds for the future.</li>
          <li><strong>Study plans:</strong> schedule chosen topics by prerequisite order with spaced revision, without exceeding your daily minutes.</li>
          <li><strong>Flashcards:</strong> SM-2 spaced repetition.</li>
          <li><strong>Mock exams:</strong> built from your history in the original paper&apos;s structure. MCQs are graded exactly; descriptive answers receive advisory rubric feedback, never an examiner&apos;s mark.</li>
          <li><strong>Signal Readiness:</strong> combines your mastery weighted by topic priority (45%), study-plan completion (25%) and recent mock results (30%), redistributing weight when a part has no data. It measures your preparation, not your likely result.</li>
        </ul>

        <H2 id="ai">8. Use of language models</H2>
        <p>The core pipeline (extraction, mapping, scoring, backtesting, planning) runs without any language model. A model is optional and, when the operator enables it, used only for: phrasing Copilot answers from retrieved evidence, suggesting answer outlines, and drafting MCQ distractors. Model output is labelled, always cites the questions it used, and never changes a score.</p>
        <p>The supported provider is Anthropic&apos;s Claude (default model <code>claude-opus-5-6</code>). That model requires 30-day data retention at the provider; deployments under zero data retention should configure <code>claude-opus-5-5</code> instead. When no provider is configured, Copilot answers from retrieval alone.</p>

        <H2 id="limits">Limits</H2>
        <ul>
          <li>Two or three papers are not enough to say much. Evidence labels reflect this, and scores resting on few papers are marked limited.</li>
          <li>OCR on poor photos makes mistakes. Low-confidence pages are flagged; please check them.</li>
          <li>Topic mapping is only as good as the syllabus text. Vague syllabus entries produce vague mappings.</li>
          <li>Examiners change, syllabi change, and the past is an imperfect guide. PaperSignal shows the pattern; you decide what to do with it.</li>
        </ul>
      </DocLayout>
      <CtaStrip />
    </>
  );
}
