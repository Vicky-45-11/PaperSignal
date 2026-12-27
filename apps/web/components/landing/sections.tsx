"use client";
import Link from "next/link";
import * as React from "react";
import { cx } from "@/components/ui";
import { UNIT_COLOR } from "@/components/viz";
import { INTENT_LABEL } from "@/lib/labels";
import { FAQ_ITEMS } from "./faq-data";
import { greedyPlan, topicMarksByPaper, useSnapshot, type Snapshot } from "./data";

export function SectionHead({ kicker, title, children, id }: { kicker: string; title: React.ReactNode; children?: React.ReactNode; id: string }) {
  return (
    <div className="mb-10 grid gap-4 md:grid-cols-[1fr_1fr] md:items-end">
      <div><div className="kicker mb-3">{kicker}</div><h2 id={id} className="h1 max-w-[16ch]">{title}</h2></div>
      {children && <p className="max-w-[52ch] text-[17px] leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

/* ================================================================= Playground */
const TABS = [["recurrence", "Historical recurrence"], ["fingerprint", "Question Fingerprint"], ["atlas", "Knowledge Atlas"], ["optimiser", "Preparation Optimiser"]] as const;

export function Playground() {
  const snap = useSnapshot();
  const [tab, setTab] = React.useState<(typeof TABS)[number][0]>("recurrence");
  return (
    <section aria-labelledby="play-h" className="border-t border-line-strong py-24">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionHead id="play-h" kicker="Product playground" title="Try it on sixteen papers.">
          Everything here is computed from the demo analysis: synthetic papers for a fictional Deep Learning course, run through the real pipeline. Nothing is a mock-up.
        </SectionHead>
        <div role="tablist" aria-label="Playground" className="flex flex-wrap gap-x-6 gap-y-2 border-b border-line">
          {TABS.map(([v, l]) => <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={cx("-mb-px border-b-2 pb-3 text-[15px]", tab === v ? "border-line-strong text-ink" : "border-transparent text-muted hover:text-ink")}>{l}</button>)}
        </div>
        <div role="tabpanel" className="min-h-[440px] pt-8">
          {!snap.data ? <div className="h-[400px] animate-pulse bg-surface" /> : tab === "recurrence" ? <Recurrence s={snap.data} /> : tab === "fingerprint" ? <FingerprintDemo s={snap.data} /> : tab === "atlas" ? <AtlasPreview s={snap.data} /> : <OptimiserPreview s={snap.data} />}
        </div>
      </div>
    </section>
  );
}

function Recurrence({ s }: { s: Snapshot }) {
  const [k, setK] = React.useState(s.topics.find((t) => t.key === "transformer")?.key ?? s.topics[0].key);
  const marks = topicMarksByPaper(s)[k] ?? {};
  const t = s.topics.find((x) => x.key === k)!;
  const max = Math.max(15, ...Object.values(marks));
  const drift = s.drift?.changes.filter((c) => c.label === t.label) ?? [];
  return (
    <div className="grid gap-10 lg:grid-cols-[300px_1fr]">
      <label className="block text-sm"><span className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-muted">Topic</span>
        <select value={k} onChange={(e) => setK(e.target.value)} className="h-11 w-full border border-line-strong bg-surface px-3">{s.topics.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>
        <dl className="mt-6 space-y-3 text-[14px]">
          <div className="flex justify-between"><dt className="text-muted">Appeared in</dt><dd className="num">{t.stats.papers_with}/{t.stats.papers_analysed} papers</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Share of marks</dt><dd className="num">{(t.stats.marks_share * 100).toFixed(1)}%</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Last 4 papers</dt><dd className="num">{Math.round(t.stats.recent_rate * 100)}%</dd></div>
          <div className="flex justify-between"><dt className="text-muted">Last seen</dt><dd>{t.stats.last_seen}</dd></div>
        </dl>
        {drift.map((d, i) => <p key={i} className="mt-4 border-l-2 border-gold pl-3 text-[13px] text-muted">{d.detail}</p>)}
      </label>
      <div>
        <div className="flex h-[300px] items-end gap-[3px] border-b border-line-strong" role="img" aria-label={`Marks for ${t.label} in each paper`}>
          {s.papers.map((p) => {
            const m = marks[p.id] ?? 0;
            return (
              <div key={p.id} className="group relative flex h-full flex-1 items-end">
                {m > 0 ? <div className="w-full rounded-t-[3px] transition-[height] duration-500" style={{ height: `${(m / max) * 100}%`, background: UNIT_COLOR(t.unit_position) }} /> : <div className="h-[2px] w-full bg-line" />}
                <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap border border-line-strong bg-surface px-1.5 py-0.5 font-mono text-[10.5px] group-hover:block">{p.label}: {m}m</span>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex gap-[3px] font-mono text-[10px] text-faint">{s.papers.map((p, i) => <span key={p.id} className="flex-1 text-center">{i % 2 === 0 ? p.year : ""}</span>)}</div>
        <p className="mt-4 text-[13px] text-muted">Bars are marks offered on this topic in each paper. Either-or choices count at full value because a student could answer either.</p>
      </div>
    </div>
  );
}

function FingerprintDemo({ s }: { s: Snapshot }) {
  const pool = React.useMemo(() => {
    const seen = new Set<string>();
    return s.questions.filter((q) => q.family && (q.marks ?? 0) >= 6 && !seen.has(q.family) && seen.add(q.family)).slice(0, 8);
  }, [s]);
  const [id, setId] = React.useState(pool[0]?.id);
  const q = pool.find((x) => x.id === id) ?? pool[0];
  const t = s.topics.find((x) => x.key === q.topic);
  const fam = s.questions.filter((x) => x.family === q.family).sort((a, b) => a.year - b.year || a.month_index - b.month_index);
  const distinct = Array.from(new Map(fam.map((x) => [x.text, x])).values());
  const depth = (q.marks ?? 0) >= 13 ? "extended answer" : (q.marks ?? 0) >= 6 ? "structured answer" : "short answer";
  return (
    <div className="grid gap-10 lg:grid-cols-[340px_1fr]">
      <ul className="border-y border-line">{pool.map((x) => <li key={x.id}><button onClick={() => setId(x.id)} className={cx("block w-full border-b border-line px-3 py-2.5 text-left text-[13.5px]", x.id === q.id ? "bg-accent-soft" : "hover:bg-surface-2")}>{x.text}</button></li>)}</ul>
      <div>
        <p className="font-serif text-[clamp(1.5rem,1.3rem+0.8vw,2.2rem)] leading-snug">“{q.text}”</p>
        <dl className="mt-6 grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
          {[["Concept", t?.label ?? "—"], ["Intent", INTENT_LABEL[q.intent ?? ""] ?? "—"], ["Depth", depth], ["Asked", `${fam.length}× since ${fam[0]?.year}`]].map(([k, v]) => <div key={k} className="bg-surface p-3"><dt className="font-mono text-[10.5px] uppercase tracking-wider text-faint">{k}</dt><dd className="mt-1 text-[15px]">{v}</dd></div>)}
        </dl>
        <h3 className="mt-8 mb-3 text-sm font-semibold">Every wording in this family</h3>
        <ol className="space-y-2 border-l border-line pl-4">{distinct.map((x) => <li key={x.id} className="text-[14px]"><span className="mr-2 font-mono text-[11px] text-muted">{s.papers.find((p) => p.id === x.paper_id)?.label}</span>{x.text}</li>)}</ol>
      </div>
    </div>
  );
}

function AtlasPreview({ s }: { s: Snapshot }) {
  const pre = s.relationships.filter((r) => r.kind === "prerequisite");
  const depth: Record<string, number> = {};
  const d = (k: string, seen = new Set<string>()): number => {
    if (depth[k] != null) return depth[k];
    if (seen.has(k)) return 0; seen.add(k);
    const ps = pre.filter((r) => r.target === k).map((r) => r.source);
    return (depth[k] = ps.length ? 1 + Math.max(...ps.map((p) => d(p, seen))) : 0);
  };
  s.topics.forEach((t) => d(t.key));
  const rows: Record<number, string[]> = {};
  s.topics.forEach((t) => (rows[depth[t.key]] ??= []).push(t.key));
  const W = 1000, rowH = 70;
  const pos: Record<string, { x: number; y: number }> = {};
  Object.entries(rows).forEach(([r, ks]) => ks.forEach((k, i) => (pos[k] = { x: ((i + 0.5) / ks.length) * W, y: 30 + +r * rowH })));
  const H = 30 + Object.keys(rows).length * rowH;
  const [hover, setHover] = React.useState<string | null>("transformer");
  const near = new Set(hover ? [hover, ...pre.filter((r) => r.source === hover || r.target === hover).flatMap((r) => [r.source, r.target])] : []);
  const label = (k: string) => s.topics.find((t) => t.key === k)!;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Prerequisite graph of syllabus topics">
        {pre.map((r, i) => {
          const a = pos[r.source], b = pos[r.target];
          if (!a || !b) return null;
          const on = hover && near.has(r.source) && near.has(r.target);
          return <path key={i} d={`M${a.x} ${a.y} C ${a.x} ${(a.y + b.y) / 2}, ${b.x} ${(a.y + b.y) / 2}, ${b.x} ${b.y}`} fill="none" stroke={on ? "var(--text)" : "var(--chart-grid)"} strokeWidth={on ? 1.6 : 1} />;
        })}
        {s.topics.map((t) => {
          const p = pos[t.key];
          const on = !hover || near.has(t.key);
          return (
            <g key={t.key} onMouseEnter={() => setHover(t.key)} onFocus={() => setHover(t.key)} tabIndex={0} className="cursor-pointer outline-none" opacity={on ? 1 : 0.3}>
              <circle cx={p.x} cy={p.y} r={5 + t.score.score / 14} fill={UNIT_COLOR(t.unit_position)} stroke="var(--surface)" strokeWidth={2} />
              <text x={p.x} y={p.y + 22 + t.score.score / 14} textAnchor="middle" fontSize={11} fill="var(--text)">{t.label.length > 20 ? t.label.slice(0, 19) + "…" : t.label}</text>
            </g>
          );
        })}
      </svg>
      {hover && <p className="mt-2 text-[14px]"><b>{label(hover).label}</b> <span className="text-muted">needs {pre.filter((r) => r.target === hover).map((r) => label(r.source).label).join(", ") || "nothing first"}; unlocks {pre.filter((r) => r.source === hover).map((r) => label(r.target).label).join(", ") || "no later topics"}.</span></p>}
    </div>
  );
}

function OptimiserPreview({ s }: { s: Snapshot }) {
  const [h, setH] = React.useState(10);
  const plan = greedyPlan(s, h);
  return (
    <div className="grid gap-10 lg:grid-cols-[340px_1fr]">
      <div>
        <label className="block"><span className="font-mono text-[11px] uppercase tracking-wider text-muted">Hours you have</span>
          <div className="num mt-1 text-6xl leading-none">{h}</div>
          <input type="range" min={2} max={45} value={h} onChange={(e) => setH(+e.target.value)} className="mt-4 w-full accent-[var(--accent)]" /></label>
        <div className="mt-8 border-t border-line-strong pt-4">
          <div className="num text-4xl">{Math.round(plan.coverage * 100)}%</div>
          <p className="text-[13px] text-muted">of answerable marks on the {s.papers.length} past papers would have been covered by these {plan.chosen.length} topics.</p>
        </div>
        <p className="mt-4 text-[12px] text-faint">A simplified greedy preview. The full optimiser also solves an exact knapsack, bundles prerequisites and adjusts hours by your mastery.</p>
      </div>
      <ol className="columns-1 gap-8 sm:columns-2">
        {plan.chosen.map((t, i) => <li key={t.key} className="mb-2 flex break-inside-avoid items-baseline justify-between gap-3 border-b border-line pb-2 text-[14px]"><span><span className="num mr-2 text-faint">{i + 1}</span>{t.label}</span><span className="num text-muted">{t.hours}h</span></li>)}
      </ol>
    </div>
  );
}

/* ================================================================= Evidence */
export function EvidenceSection() {
  const snap = useSnapshot();
  const bt = snap.data?.backtest;
  const rows: [string, string][] = [["signal_score", "Signal Score"], ["historical_frequency", "Historical frequency"], ["recent_frequency", "Recent frequency"], ["uniform_random", "Uniform random"]];
  return (
    <section aria-labelledby="ev-h" className="border-t border-line-strong bg-surface py-24">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionHead id="ev-h" kicker="Evidence and transparency" title="We test the method. Then we show you the result.">
          Before we ask you to trust a ranking, we replay history: rank topics using only the papers before each exam, then check what that exam asked. If the method does not beat simple baselines on your papers, you will see that too.
        </SectionHead>
        <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            {bt && (
              <table className="w-full text-[15px]">
                <caption className="mb-3 text-left text-[13px] text-muted">Demo subject, {bt.targets} held-out papers, top 8 topics. Mean share of the next paper’s marks covered.</caption>
                <thead><tr className="border-b border-line-strong text-left font-mono text-[11px] uppercase tracking-wider text-muted"><th className="py-2 font-normal">Method</th><th className="py-2 text-right font-normal">Marks covered</th><th className="py-2 text-right font-normal">Precision</th></tr></thead>
                <tbody>{rows.map(([k, l]) => <tr key={k} className="border-b border-line"><td className="py-3">{l}</td><td className="num py-3 text-right">{Math.round((bt.summary[k]?.["8"]?.marks_coverage?.mean ?? 0) * 100)}%</td><td className="num py-3 text-right">{Math.round((bt.summary[k]?.["8"]?.precision?.mean ?? 0) * 100)}%</td></tr>)}</tbody>
              </table>
            )}
            {bt && <p className="mt-4 text-[13px] text-muted">{compareNote(bt)}</p>}
          </div>
          <ul className="space-y-5">
            {[
              ["Every number traces to questions", "Scores, charts and Copilot answers link back to the exact questions and pages they came from."],
              ["Probabilities are never invented", "The Signal Score ranks study priority. PaperSignal never states the chance that a topic will appear."],
              ["Absence is not a signal", "A topic missing for a few papers is never treated as “due”. That gambler’s fallacy is designed out."],
              ["You can overrule the engine", "Challenge any topic assignment. Corrections are versioned and respected by the next analysis."],
            ].map(([t, d]) => <li key={t} className="border-l-2 border-accent pl-4"><div className="font-semibold">{t}</div><p className="text-[14.5px] text-muted">{d}</p></li>)}
          </ul>
        </div>
        <Link href="/methodology" className="mt-10 inline-block link text-[15px]">Read the full methodology</Link>
      </div>
    </section>
  );
}

function compareNote(bt: Snapshot["backtest"]) {
  const m = (k: string, n: string) => bt.summary[k]?.[n]?.marks_coverage?.mean ?? 0;
  const parts = ["5", "8", "10"].map((n) => {
    const d = Math.round((m("signal_score", n) - m("historical_frequency", n)) * 100);
    return `${d > 0 ? "+" : ""}${d} points at top ${n}`;
  });
  return `Synthetic data, so these figures describe this demo only. Against plain historical frequency the Signal Score is ${parts.join(", ")}. We show it as it is, including where it does not win.`;
}

/* ================================================================= Formats, privacy, philosophy */
export function FormatsPrivacy() {
  const formats = [["PDF", "Native text, positions kept for side-by-side verification."], ["Scanned PDF", "Pages without text are read with OCR, with per-page confidence."], ["JPG / PNG", "Phone photos of papers, read with OCR."], ["DOCX", "Word files, in reading order."]];
  return (
    <section aria-labelledby="fmt-h" className="border-t border-line-strong py-24">
      <div className="mx-auto grid max-w-[1240px] gap-16 px-5 sm:px-8 lg:grid-cols-2">
        <div>
          <div className="kicker mb-3">Supported formats</div>
          <h2 id="fmt-h" className="h2">Bring papers as they are.</h2>
          <dl className="mt-8 divide-y divide-line border-y border-line">{formats.map(([f, d]) => <div key={f} className="grid grid-cols-[130px_1fr] gap-4 py-4"><dt className="font-mono text-[13px]">{f}</dt><dd className="text-[15px] text-muted">{d}</dd></div>)}</dl>
          <p className="mt-4 text-[13px] text-faint">Up to 20 files at once, 20 MB and 60 pages each. Duplicates are detected by content, not by filename.</p>
        </div>
        <div>
          <div className="kicker mb-3">Document privacy</div>
          <h2 className="h2">Your papers stay yours.</h2>
          <ul className="mt-8 space-y-4 text-[15.5px]">
            {["Files are stored privately and served only through short-lived signed links.", "Every document is parsed in an isolated process with strict memory, time and size limits.", "Administrators see masked filenames, never your documents.", "Nothing is shared unless you choose to, and shared papers are reviewed and redacted first.", "Export everything, or delete everything, from your account page at any time."].map((x) => <li key={x} className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 bg-accent" />{x}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function Philosophy() {
  return (
    <section aria-labelledby="phil-h" className="border-t border-line-strong bg-ink py-28 text-bg">
      <div className="mx-auto max-w-[980px] px-5 sm:px-8">
        <div className="font-mono text-[12px] uppercase tracking-[0.16em] text-gold">Product philosophy</div>
        <h2 id="phil-h" className="mt-5 font-serif text-[clamp(2rem,1.4rem+3vw,4rem)] leading-[1.05]">The past is evidence, not a prophecy.</h2>
        <div className="mt-10 grid gap-8 text-[16.5px] leading-relaxed text-bg/75 md:grid-cols-2">
          <p>Past papers are the best record we have of what a course values. Reading them carefully, across years, is how good students have always prepared. PaperSignal makes that careful reading fast, complete and honest.</p>
          <p>It will not tell you what is coming. It will show you what has mattered, how sure that pattern is, and how to spend the time you have. Then it gets out of the way so you can learn.</p>
        </div>
      </div>
    </section>
  );
}

/* ================================================================= FAQ + CTA */


export function ToolsTeaser() {
  const tools: [string, string][] = [
    ["GPA and CGPA", "Credit-weighted semester GPA, and where it leaves your overall CGPA."],
    ["Target planner", "The GPA you need next semester to reach the CGPA you want."],
    ["Focus timer", "Short focus blocks with breaks, without leaving the page."],
    ["Quick notes", "A scratchpad that saves in your browser as you type."],
  ];
  return (
    <section aria-labelledby="tools-h" className="border-t border-line-strong bg-surface py-24">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionHead id="tools-h" kicker="Free study tools" title="The small things, handled.">
          Alongside the paper analysis, a few everyday tools for the semester. Free, no account, and nothing leaves your browser.
        </SectionHead>
        <ul className="grid gap-px border border-line-strong bg-line-strong sm:grid-cols-2 lg:grid-cols-4">
          {tools.map(([t, d]) => <li key={t} className="bg-bg p-6"><p className="font-serif text-[1.4rem]">{t}</p><p className="mt-2 text-[14.5px] text-muted">{d}</p></li>)}
        </ul>
        <Link href="/tools" className="mt-8 inline-flex h-11 items-center border border-line-strong px-5 text-[14px] hover:bg-ink hover:text-bg">Open the study tools</Link>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section aria-labelledby="faq-h" className="border-t border-line-strong py-24">
      <div className="mx-auto grid max-w-[1240px] gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_1.6fr]">
        <div><div className="kicker mb-3">Questions</div><h2 id="faq-h" className="h1">Asked often.</h2></div>
        <div className="divide-y divide-line border-y border-line">
          {FAQ_ITEMS.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 text-[18px]">{q}<span className="font-mono text-muted transition-transform group-open:rotate-45" aria-hidden>+</span></summary>
              <p className="mt-3 max-w-[62ch] text-[15.5px] leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section aria-labelledby="cta-h" className="border-t border-line-strong py-28">
      <div className="mx-auto max-w-[1240px] px-5 text-center sm:px-8">
        <h2 id="cta-h" className="display mx-auto max-w-[14ch]">Start with the papers you already have.</h2>
        <p className="mx-auto mt-6 max-w-[48ch] text-[18px] text-muted">Upload two or more past papers and see your first analysis in minutes.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="inline-flex h-12 items-center bg-accent px-6 text-[15px] font-medium text-accent-contrast hover:brightness-110">Analyse your first paper</Link>
          <Link href="/demo/observatory" className="inline-flex h-12 items-center border border-line-strong px-6 text-[15px] hover:bg-ink hover:text-bg">Explore the Observatory</Link>
        </div>
      </div>
    </section>
  );
}
