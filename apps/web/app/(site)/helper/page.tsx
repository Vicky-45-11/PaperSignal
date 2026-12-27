import type { Metadata } from "next";
import Link from "next/link";

/* Content from The Helper (thehelpers.tech), added at its owner's request. Links go to the live Helper site. */

export const metadata: Metadata = {
  title: "The Helper",
  description: "THE HELPER, the SRMIST academic companion: notes, PYQs, CT papers, Prep Kits, ENDGAME mock papers and study tools.",
  alternates: { canonical: "/helper" },
};

const H = "https://www.thehelpers.tech";
const SEMS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
const SUBJECTS: [string, string[], string][] = [
  ["Machine Learning", ["Notes", "Syllabus"], "/semesters/5/subjects/Machine%20Learning"],
  ["Operating Systems", ["PYQs", "Notes", "Syllabus"], "/semesters/3/subjects/Operating%20Systems"],
  ["Calculus And Linear Algebra", ["PYQs", "Notes", "Syllabus"], "/semesters/1/subjects/Calculus%20And%20Linear%20Algebra"],
];
const FAQ: [string, string][] = [
  ["Do I need an account?", "Browse notes and PYQs directly, no account needed. Only Prep Kits need a quick email login."],
  ["Where can I find notes and PYQs?", "Choose your semester, open your subject, and pick a resource category."],
  ["How do I report missing material?", "Use Share feedback on the subject page to tell us what is missing."],
];

const btn = "inline-flex h-11 items-center px-5 text-[14px]";
const solid = `${btn} bg-accent font-medium text-accent-contrast hover:brightness-110`;
const line = `${btn} border border-line-strong hover:bg-ink hover:text-bg`;

const INTERNAL: Record<string, string> = { "/": "/helper", "/semesters": "/helper/semesters", "/ct-papers": "/helper/ct-papers", "/kits": "/helper/kits", "/academia-revanced": "/helper/academia-revanced", "/study-plus": "/tools", "/contributors": "/help#feedback" };
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Every Helper section opens inside PaperSignal; only true external sites (Chrome Web Store) leave. */
function Ext({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const sem = href.match(/^\/semesters\/(\d)(?:\/subjects\/(.+))?$/);
  const local = sem ? (sem[2] ? `/helper/semesters/${sem[1]}/${slugify(decodeURIComponent(sem[2]))}` : `/helper/semesters/${sem[1]}`) : INTERNAL[href];
  if (local) return <Link href={local} className={className}>{children}</Link>;
  return <a href={href.startsWith("http") ? href : `${H}${href}`} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;
}

export default function Helper() {
  return (
    <>
      <div className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-3 text-[14px] sm:px-8">
          <p><strong>Enrollment coming up?</strong> Fill your course feedback in one click with Academia ReVanced. Marks, attendance and timetable too.</p>
          <div className="flex gap-3"><Ext href="https://chromewebstore.google.com/detail/academia-revanced/kkhjcadiccbncoajcohhndhdiijpgmdj" className="text-accent hover:underline">Add to Chrome, free</Ext><Ext href="/academia-revanced" className="text-muted hover:text-ink">See features</Ext></div>
        </div>
      </div>

      <section className="mx-auto max-w-[1240px] px-5 pb-16 pt-16 sm:px-8 lg:pt-24" aria-labelledby="helper-h">
        <p className="kicker">Made for your semester</p>
        <h1 id="helper-h" className="display mt-6 max-w-[12ch]">Your notes. <span className="text-accent">Organized.</span></h1>
        <p className="mt-6 max-w-[46ch] text-[17px] leading-relaxed text-muted">Welcome to THE HELPERS. Your semester. Sorted. Find notes, PYQs and study resources.</p>
        <div className="mt-9 flex flex-wrap gap-3"><Ext href="/semesters" className={solid}>Browse resources</Ext><Ext href="/ct-papers" className={line}>CT Papers</Ext><Ext href="/kits" className={line}>Prep Kits</Ext></div>
      </section>

      <section className="border-t border-line-strong py-20" aria-labelledby="sem-h">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h2 id="sem-h" className="h1">Choose your semester</h2>
          <ul className="mt-10 grid grid-cols-2 gap-px border border-line-strong bg-line-strong sm:grid-cols-4">
            {SEMS.map((s, i) => (
              <li key={s}><Ext href={`/semesters/${i + 1}`} className="block bg-bg p-6 hover:bg-surface"><span className="font-mono text-[13px] text-faint">{String(i + 1).padStart(2, "0")}</span><span className="mt-2 block font-serif text-[1.5rem]">Semester {s}</span></Ext></li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[14.5px]"><Ext href="/semesters" className="text-accent hover:underline">Find a subject, note or paper</Ext><Ext href="/ct-papers" className="text-accent hover:underline">First year? All CT papers 2026</Ext><Ext href="/study-plus" className="text-accent hover:underline">Explore study tools</Ext></div>
        </div>
      </section>

      <section className="border-t border-line-strong bg-surface py-20" aria-labelledby="subj-h">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4"><h2 id="subj-h" className="h1">Find your starting point.</h2><Ext href="/semesters" className={line}>Browse all subjects</Ext></div>
          <ul className="mt-10 grid gap-6 md:grid-cols-3">
            {SUBJECTS.map(([name, tags, href]) => (
              <li key={name} className="border border-line-strong bg-bg p-6">
                <p className="font-serif text-[1.5rem] leading-tight">{name}</p>
                <p className="mt-3 flex flex-wrap gap-2">{tags.map((t) => <span key={t} className="border border-line px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em] text-muted">{t}</span>)}</p>
                <Ext href={href} className="mt-5 inline-block text-[14px] text-accent hover:underline">Open subject</Ext>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-line-strong py-20" aria-labelledby="kits-h">
        <div className="mx-auto grid max-w-[1240px] gap-12 px-5 sm:px-8 lg:grid-cols-2">
          <div>
            <p className="kicker">New · End-sem Prep Kits</p>
            <h2 id="kits-h" className="h1 mt-3">Exam close? Study what comes.</h2>
            <p className="mt-5 text-[17px] leading-relaxed text-muted">Each kit turns past end-sem papers into one revision plan for your subject. Even if you are starting from zero, you know exactly where to begin.</p>
            <ul className="mt-6 list-disc space-y-2 pl-5 text-[15.5px]">
              <li>Topics starred by how often they came in past papers</li>
              <li>Worked answers for short and long questions (first years: new 2026 pattern)</li>
              <li>Unit-wise notes, key formulas and practice questions</li>
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-4"><Ext href="/kits" className={solid}>Get your Prep Kit</Ext><span className="text-[14px] text-muted">₹25 per subject · surge pricing</span></div>
            <p className="mt-4 border-l-2 border-gold bg-surface px-4 py-3 text-[14px] text-muted"><strong className="text-ink">Surge pricing.</strong> Thank you for the huge response! Our servers are under very high load right now, so every Prep Kit is ₹25 for now.</p>
          </div>
          <div className="border border-line-strong bg-surface p-8">
            <p className="kicker">Prep Kits</p>
            <h3 className="mt-3 font-serif text-[2rem] leading-tight">ENDGAME mock papers</h3>
            <p className="mt-4 text-[15.5px] leading-relaxed text-muted">3 to 5 mock end-sem papers for each subject, set the way SRM sets them. Each one comes with its answer key.</p>
            <ul className="mt-5 space-y-2 text-[15px]">
              <li>20 MCQs, 5 eight-markers, 1 fifteen-marker. 75 marks, 3 hours.</li>
              <li>Next to each question: the paper it came in, or NEW.</li>
              <li>Out now for TBVP, Discrete Maths, NMA, COA, DSA, OS, FLA and CN.</li>
            </ul>
            <Ext href="/kits" className={`${solid} mt-7`}>Get the kit</Ext>
            <p className="mt-3 text-[13.5px] text-muted">Bought the kit already? Open it, the papers are there.</p>
          </div>
        </div>
      </section>

      <section className="border-t border-line-strong bg-surface py-20" aria-labelledby="study-h">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
          <h2 id="study-h" className="h1">A clearer way to study.</h2>
          <ul className="mt-10 grid gap-px border border-line-strong bg-line-strong md:grid-cols-3">
            <li className="bg-bg p-6"><p className="kicker">HelperGPA+</p><p className="mt-2 font-serif text-[1.5rem]">Plan your academics.</p><Link href="/tools" className="mt-4 inline-block text-[14px] text-accent hover:underline">GPA, CGPA &amp; grade predictor</Link></li>
            <li className="bg-bg p-6"><p className="kicker">Focus timer</p><p className="mt-2 font-serif text-[1.5rem]">Stay in the zone.</p><Link href="/tools" className="mt-4 inline-block text-[14px] text-accent hover:underline">Start focus</Link></li>
            <li className="bg-bg p-6"><p className="kicker">Quick notes</p><p className="mt-2 font-serif text-[1.5rem]">Jot things down, anytime.</p><Link href="/tools" className="mt-4 inline-block text-[14px] text-accent hover:underline">Saved on this device.</Link></li>
          </ul>
        </div>
      </section>

      <section className="border-t border-line-strong py-20" aria-labelledby="ar-h">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-5 sm:px-8 md:grid-cols-2 md:items-center">
          <div>
            <p className="kicker">Academia ReVanced</p>
            <h2 id="ar-h" className="h1 mt-3">A clearer view of Academia.</h2>
            <p className="mt-5 text-[17px] text-muted">A student-built browser extension for your academic dashboard.</p>
            <div className="mt-5 flex gap-2">{["Timetable", "Attendance"].map((t) => <span key={t} className="border border-line px-2 py-0.5 font-mono text-[11px] uppercase tracking-[0.1em] text-muted">{t}</span>)}</div>
            <Ext href="/academia-revanced" className={`${line} mt-7`}>Explore the extension</Ext>
          </div>
          <div className="border border-line-strong bg-ink p-10 text-bg">
            <p className="font-serif text-[2.2rem] leading-tight">Built by students.<br />Made to be shared.</p>
            <p className="mt-4 text-bg/80">Good resources get better when we build them together.</p>
            <div className="mt-6 flex flex-wrap gap-4 text-[14px]"><Ext href="/contributors" className="underline">Meet the contributors</Ext><Link href="/help#feedback" className="underline">Share feedback</Link></div>
          </div>
        </div>
      </section>

      <section className="border-t border-line-strong bg-surface py-20" aria-labelledby="hfaq-h">
        <div className="mx-auto max-w-[900px] px-5 sm:px-8">
          <h2 id="hfaq-h" className="h1">A few things, answered.</h2>
          <div className="mt-8 divide-y divide-line border-y border-line">
            {FAQ.map(([q, a]) => <details key={q} className="group py-5"><summary className="cursor-pointer list-none font-serif text-[1.35rem]">{q}</summary><p className="mt-3 text-[15.5px] text-muted">{a}</p></details>)}
          </div>
          <p className="mt-10 text-[13px] text-faint">A student-run project. Independent of SRMIST. Original site: <a href="https://www.thehelpers.tech" target="_blank" rel="noopener noreferrer" className="underline">thehelpers.tech</a></p>
        </div>
      </section>
    </>
  );
}
