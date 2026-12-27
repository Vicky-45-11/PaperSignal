import Link from "next/link";
import type { Metadata } from "next";
import { FeedbackForm } from "@/components/site/feedback-form";
import { DocLayout, H2, PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = { title: "Help", description: "Getting started with PaperSignal: uploading papers, checking extractions, reading the Signal Score and building a plan.", alternates: { canonical: "/help" } };

const TOC = [{ id: "start", label: "Getting started" }, { id: "upload", label: "Uploading papers" }, { id: "verify", label: "Checking extractions" }, { id: "score", label: "Reading the Signal Score" }, { id: "plan", label: "Making a plan" }, { id: "shortcuts", label: "Keyboard shortcuts" }, { id: "trouble", label: "Troubleshooting" }, { id: "feedback", label: "Send feedback" }];

export default function Help() {
  return (
    <>
      <PageIntro kicker="Help centre" title="Getting the most from your papers." />
      <DocLayout toc={TOC}>
        <H2 id="start">Getting started</H2>
        <ol>
          <li>Create an account and a subject, for example &ldquo;Deep Learning, Semester 5&rdquo;.</li>
          <li>Paste the syllabus. Units, topics and teaching hours make topic mapping far more accurate.</li>
          <li>Upload at least three past papers. More papers mean stronger evidence.</li>
          <li>Check the Verification Studio for anything flagged, then open the Observatory.</li>
        </ol>
        <H2 id="upload">Uploading papers</H2>
        <p>PDF, scanned PDF, JPG, PNG and DOCX are supported, up to 20 files at once, 20 MB and 60 pages each. Photos work best flat, in good light, with the whole page visible. Duplicates are recognised by content and skipped. You can cancel a file while it uploads and retry any file that failed.</p>
        <H2 id="verify">Checking extractions</H2>
        <p>Open a paper from the Archive to see each question highlighted on its original page. Select a question to edit its text, marks or section, split it at the cursor, or mark it as reviewed. Pages read by OCR show their confidence; low-confidence pages deserve a closer look.</p>
        <H2 id="score">Reading the Signal Score</H2>
        <p>The Signal Score ranks topics for study, from 0 to 100. Open any topic to see exactly how its score was built and which questions support it. It is never a probability. See the <Link href="/methodology#score">methodology</Link> for the formula.</p>
        <H2 id="plan">Making a plan</H2>
        <p>In the Strategy Room, enter the days and daily minutes you have. The Preparation Optimiser picks the topics that covered the most historical marks for that time; the study plan arranges them with prerequisites first and spaced revision.</p>
        <H2 id="shortcuts">Keyboard shortcuts</H2>
        <table>
          <tbody>
            <tr><td><code>⌘K</code> / <code>Ctrl K</code></td><td>Command palette</td></tr>
            <tr><td><code>⌘J</code> / <code>Ctrl J</code></td><td>Ask Copilot</td></tr>
            <tr><td><code>⌘\</code></td><td>Collapse the sidebar</td></tr>
            <tr><td><code>g</code> then a letter</td><td>Go to a section (shown in the sidebar)</td></tr>
            <tr><td><code>?</code></td><td>Show all shortcuts</td></tr>
          </tbody>
        </table>
        <H2 id="trouble">Troubleshooting</H2>
        <ul>
          <li><strong>A paper is stuck processing:</strong> large scans can take a minute. If it fails, use Retry; the error message says why.</li>
          <li><strong>Questions are merged or split wrongly:</strong> fix them in the Verification Studio, then re-run the analysis from the Archive.</li>
          <li><strong>A topic looks wrong:</strong> challenge it from the Evidence Ledger. The correction is kept in future analyses.</li>
        </ul>
        <H2 id="feedback">Send feedback</H2>
        <FeedbackForm />
      </DocLayout>
    </>
  );
}
