import type { Metadata } from "next";
import Link from "next/link";
import { CtaStrip, PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = {
  title: "Features",
  description: "The Archive, Observatory, Atlas, Strategy Room, Study Studio and Evidence Ledger: every part of PaperSignal, explained.",
  alternates: { canonical: "/features" },
};

const ENVS: { n: string; name: string; line: string; items: [string, string, string?][] }[] = [
  { n: "01", name: "The Archive", line: "Where your papers live, and where you check what was read.", items: [
    ["Multi-format upload", "PDF, scanned PDF, JPG, PNG and DOCX. Up to 20 files at once, with progress, cancel, retry and duplicate detection.", "/demo/archive"],
    ["Verification Studio", "Each extracted question beside its original page, with marks, section, either-or groups and confidence. Edit, split or merge in place.", "/demo/archive"],
    ["Subjects and syllabus", "Paste your syllabus once; topics, units and teaching hours become the vocabulary for every analysis.", "/demo/subjects"],
  ] },
  { n: "02", name: "The Observatory", line: "The shape of your exam history, at a glance and in detail.", items: [
    ["Recurrence heatmap", "Every topic against every paper, by marks. Switch to unit share or exam structure.", "/demo/observatory"],
    ["Emerging and fading topics", "Topics whose share of marks has grown or shrunk, with the papers that show it.", "/demo/observatory"],
    ["Exam Replay", "Step through the papers in order and watch topic shares evolve.", "/demo/exam-replay"],
    ["Question Fingerprints", "The intent, depth and wording of each question, and its family of rewordings across years.", "/demo/fingerprints"],
  ] },
  { n: "03", name: "The Atlas", line: "How topics connect, so you study them in a sensible order.", items: [
    ["Knowledge Atlas", "A prerequisite map of your syllabus, coloured by unit and sized by Signal Score, with an accessible list view.", "/demo/atlas"],
    ["Topic pages", "Every question ever asked on a topic, its score breakdown and the drift in its share of marks.", "/demo/observatory"],
  ] },
  { n: "04", name: "The Strategy Room", line: "Turning a ranking into a plan for the time you actually have.", items: [
    ["Preparation Optimiser", "Pick hours and a strategy; get the set of topics that covered the most historical marks per hour.", "/demo/optimiser"],
    ["Alternate Futures", "Bootstrap past papers to see how a preparation set held up across many replays of history.", "/demo/alternate-futures"],
    ["Study plans", "Day-by-day schedules with prerequisites, breaks and spaced revision.", "/demo/strategy"],
    ["War Room", "A calm, dark last-week view: what is left, what matters most, what to drop.", "/demo/war-room"],
  ] },
  { n: "05", name: "The Study Studio", line: "Practice that feeds back into your priorities.", items: [
    ["Mock exams", "Timed papers in the original structure: full, unit, topic, weak-area or MCQ. Autosaved as you write.", "/demo/mock-exams"],
    ["Answer Studio", "Structure an answer from the question's intent and marks, with advisory feedback.", "/demo/answer-studio"],
    ["Flashcards", "Spaced repetition (SM-2) from your topics and your mistakes.", "/demo/flashcards"],
    ["Focus Room", "A distraction-free timer that logs sessions against topics.", "/demo/focus"],
  ] },
  { n: "06", name: "The Evidence Ledger", line: "Every claim, traceable. Every correction, recorded.", items: [
    ["Score derivations", "The exact components and weights behind each topic's Signal Score.", "/demo/evidence"],
    ["Backtesting", "The method replayed against history and compared with simple baselines, on your own papers.", "/demo/evidence"],
    ["Challenges and versions", "Disagree with a topic assignment; the correction is versioned and respected next time.", "/demo/evidence"],
  ] },
];

export default function Features() {
  return (
    <>
      <PageIntro kicker="Features" title="Six rooms, one question: what has mattered?">
        <p>PaperSignal is organised as six environments. Each one is open in the live demo, built on sixteen synthetic papers for a fictional Deep Learning course.</p>
      </PageIntro>
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        {ENVS.map((e) => (
          <section key={e.n} className="grid gap-8 border-t border-line py-14 lg:grid-cols-[1fr_2fr]" aria-labelledby={`env-${e.n}`}>
            <div>
              <p className="font-mono text-[12px] text-accent">{e.n}</p>
              <h2 id={`env-${e.n}`} className="mt-2 font-serif text-[2.2rem] leading-tight">{e.name}</h2>
              <p className="mt-3 max-w-[34ch] text-muted">{e.line}</p>
            </div>
            <ul className="grid gap-px border border-line bg-line sm:grid-cols-2 sm:[&>li:last-child:nth-child(odd)]:col-span-2">
              {e.items.map(([t, d, href]) => (
                <li key={t} className="bg-bg p-5">
                  <h3 className="font-medium">{t}</h3>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-muted">{d}</p>
                  {href && <Link href={href} className="mt-3 inline-block text-[13.5px] text-accent underline-offset-4 hover:underline">See it in the demo</Link>}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="grid gap-8 border-t border-line py-14 lg:grid-cols-[1fr_2fr]">
          <div><p className="font-mono text-[12px] text-accent">Across everything</p><h2 className="mt-2 font-serif text-[2.2rem] leading-tight">Command Centre and Copilot</h2></div>
          <div className="prose-ps"><p className="!mt-0">The Command Centre brings together your next study block, Signal Readiness, recent uploads and what changed in the latest analysis. Copilot answers questions about your papers using only retrieved evidence, cites every claim, and asks before it creates a plan or a deck. Press <code>⌘K</code> anywhere to jump, and <code>⌘J</code> to ask.</p>
          <p>Your Academic Passport records what you have practised and mastered. The Community Archive lets you share papers you have the right to share, after review.</p></div>
        </section>
      </div>
      <CtaStrip />
    </>
  );
}
