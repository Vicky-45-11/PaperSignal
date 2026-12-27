"use client";
import { SignalLine } from "@papersignal/ui";
import * as React from "react";
import { cx } from "@/components/ui";
import { COMPONENT_ORDER, UNIT_COLOR } from "@/components/viz";
import { COMPONENT_LABEL } from "@/lib/labels";
import { greedyPlan, useSnapshot, type Snapshot } from "./data";

const CHAPTERS = [
  { n: "01", title: "The Archive", head: "Years of papers, finally in one place.", body: "Drop in PDFs, scanned pages, phone photos or Word files. PaperSignal reads each one, OCRs what it has to, and splits it into numbered questions with marks, sections and either-or choices, then shows you the original page beside every extraction so you can check it." },
  { n: "02", title: "The Signal", head: "The same idea, asked a different way.", body: "Examiners rarely repeat a question word for word. PaperSignal groups questions by meaning, not wording, and maps each one to your syllabus, so a topic that keeps returning in new clothes is recognised every time." },
  { n: "03", title: "The Intelligence", head: "Priorities you can argue with.", body: "Each topic gets a Signal Score from recurrence, marks, recent emphasis, syllabus weight and your own mastery. Every point is itemised and every claim links to the questions behind it. It is a study priority, never a probability." },
  { n: "04", title: "The Strategy", head: "A plan sized to the hours you actually have.", body: "Tell PaperSignal how many days and hours you have. It chooses the topics that cover the most historical marks for that time, keeps prerequisites together, and schedules spaced revision without ever overfilling a day." },
  { n: "05", title: "The Outcome", head: "Practice that feeds back into the plan.", body: "Timed mock papers built from your own history, concept MCQs, spaced flashcards from your mistakes, and a readiness measure built only from what you have actually done." },
];

export function Story() {
  const snap = useSnapshot();
  const [active, setActive] = React.useState(0);
  const refs = React.useRef<(HTMLElement | null)[]>([]);
  React.useEffect(() => {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
    }, { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <section aria-labelledby="story-h" className="border-t border-line-strong">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <h2 id="story-h" className="sr-only">How PaperSignal works, in five chapters</h2>
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
          <div>
            {CHAPTERS.map((c, i) => (
              <article key={c.n} ref={(el) => { refs.current[i] = el; }} data-i={i} className="flex min-h-[78vh] flex-col justify-center py-16 lg:min-h-[92vh]">
                <div className="font-mono text-[12px] uppercase tracking-[0.16em] text-accent">Chapter {c.n} — {c.title}</div>
                <h3 className="h2 mt-4 max-w-[14ch]">{c.head}</h3>
                <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-muted">{c.body}</p>
                <div className="mt-8 lg:hidden">{snap.data && <ChapterVisual i={i} s={snap.data} />}</div>
              </article>
            ))}
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-[12vh] flex h-[76vh] flex-col justify-center">
              <div className="mb-4 flex gap-1.5" aria-hidden>{CHAPTERS.map((c, i) => <span key={c.n} className={cx("h-[3px] flex-1 transition-colors duration-500", i <= active ? "bg-accent" : "bg-line")} />)}</div>
              <div className="relative min-h-[460px] border border-line bg-surface p-6">
                {snap.data && CHAPTERS.map((c, i) => (
                  <div key={c.n} className={cx("absolute inset-6 transition-opacity duration-500", i === active ? "opacity-100" : "pointer-events-none opacity-0")} aria-hidden={i !== active}>
                    <ChapterVisual i={i} s={snap.data!} />
                  </div>
                ))}
              </div>
              <SignalLine progress={(active + 1) / CHAPTERS.length} width={600} height={46} rows={3} className="mt-4 w-full text-line-strong" accent="var(--accent)" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function ChapterVisual({ i, s }: { i: number; s: Snapshot }) {
  if (i === 0) return <ArchiveVisual s={s} />;
  if (i === 1) return <SignalVisual s={s} />;
  if (i === 2) return <IntelligenceVisual s={s} />;
  if (i === 3) return <StrategyVisual s={s} />;
  return <OutcomeVisual s={s} />;
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">{children}</div>;
}

function ArchiveVisual({ s }: { s: Snapshot }) {
  const counts = Object.fromEntries(s.papers.map((p) => [p.id, s.questions.filter((q) => q.paper_id === p.id).length]));
  return (
    <div>
      <Label>{s.papers.length} papers · {s.analysis.questions} questions extracted</Label>
      <div className="grid grid-cols-4 gap-2.5">
        {s.papers.map((p, k) => (
          <div key={p.id} className="relative h-[84px] border border-line bg-bg p-2" style={{ transitionDelay: `${k * 30}ms` }}>
            <div className="font-mono text-[9.5px] text-muted">{p.label}</div>
            <div className="mt-2 space-y-[5px]">{Array.from({ length: 4 }).map((_, j) => <div key={j} className="h-[2px] bg-line-strong/40" style={{ width: `${55 + ((j * 37 + k * 13) % 40)}%` }} />)}</div>
            <div className="absolute bottom-1.5 right-2 font-mono text-[10px] text-accent">{counts[p.id]} q</div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[12px] text-faint">One of these is a scanned image read by OCR; one is a Word document.</p>
    </div>
  );
}

function SignalVisual({ s }: { s: Snapshot }) {
  const fam = React.useMemo(() => {
    const by: Record<string, Snapshot["questions"]> = {};
    for (const q of s.questions) if (q.family) (by[q.family] ??= []).push(q);
    const distinct = (v: Snapshot["questions"]) => new Set(v.map((q) => q.text)).size;
    return Object.entries(by).sort((a, b) => distinct(b[1]) - distinct(a[1]) || b[1].length - a[1].length)[0];
  }, [s]);
  const groups = React.useMemo(() => {
    const m = new Map<string, Snapshot["questions"]>();
    for (const q of fam[1]) m.set(q.text, [...(m.get(q.text) ?? []), q]);
    return Array.from(m.entries()).slice(0, 3);
  }, [fam]);
  const texts = groups.map((g) => g[0]);
  const words = new Set(texts.flatMap((t) => t.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => texts.every((t) => t.toLowerCase().includes(w))));
  const topic = s.topics.find((t) => t.key === fam[0].split("::")[0]);
  const seen = new Set(fam[1].map((q) => q.paper_id));
  return (
    <div>
      <Label>One question family · {topic?.label}</Label>
      <ol className="space-y-4">
        {groups.map(([t, qs], k) => (
          <li key={k} className="border-l-2 pl-3" style={{ borderColor: UNIT_COLOR(topic?.unit_position) }}>
            <p className="font-serif text-[20px] leading-snug">{t.split(/(\s+)/).map((w, j) => words.has(w.toLowerCase().replace(/[^a-z]/g, "")) ? <mark key={j} className="highlight-concept bg-transparent text-ink">{w}</mark> : <span key={j}>{w}</span>)}</p>
            <span className="font-mono text-[10.5px] text-muted">{qs.length === 1 ? s.papers.find((p) => p.id === qs[0].paper_id)?.label : `worded this way in ${qs.length} papers`} · {qs[0].marks} marks</span>
          </li>
        ))}
      </ol>
      <div className="mt-6">
        <p className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-faint">Asked in {seen.size} of {s.papers.length} papers</p>
        <div className="flex gap-[3px]">{s.papers.map((p) => <span key={p.id} title={p.label} className="h-5 flex-1" style={{ background: seen.has(p.id) ? UNIT_COLOR(topic?.unit_position) : "var(--line)" }} />)}</div>
      </div>
    </div>
  );
}

function IntelligenceVisual({ s }: { s: Snapshot }) {
  const t = s.topics[0];
  const COLORS: Record<string, string> = { recurrence: "var(--chart-1)", marks: "var(--chart-2)", recent: "var(--chart-3)", syllabus: "var(--chart-5)", mastery_gap: "var(--chart-4)", consistency: "var(--chart-6)" };
  const comps = COMPONENT_ORDER.filter((k) => t.score.components[k]);
  return (
    <div>
      <Label>Signal Score · {t.label}</Label>
      <div className="flex items-end gap-4"><span className="num text-6xl leading-none">{t.score.score.toFixed(0)}</span><span className="pb-1 text-[13px] text-muted">{t.score.evidence_text}</span></div>
      <div className="mt-5 flex h-3 gap-[2px]">{comps.filter((k) => t.score.components[k].contribution > 0).map((k) => <div key={k} style={{ width: `${t.score.components[k].contribution}%`, background: COLORS[k] }} />)}</div>
      <ul className="mt-5 space-y-2">
        {comps.map((k) => {
          const c = t.score.components[k];
          return <li key={k} className="flex items-center justify-between gap-3 text-[13.5px]"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: COLORS[k] }} />{COMPONENT_LABEL[k]}</span><span className="num text-muted">{c.value == null ? "no data, weight redistributed" : `+${c.contribution.toFixed(1)}`}</span></li>;
        })}
      </ul>
      <p className="mt-5 text-[12px] text-faint">A study-priority heuristic from past papers. Not the chance a topic will appear.</p>
    </div>
  );
}

function StrategyVisual({ s }: { s: Snapshot }) {
  const plan = greedyPlan(s, 12);
  const days: { label: string; hours: number }[][] = [[], [], [], [], []];
  let d = 0, used = 0;
  for (const t of plan.chosen) {
    if (used + t.hours > 2.6 && d < 4) { d++; used = 0; }
    days[d].push({ label: t.label, hours: t.hours }); used += t.hours;
  }
  return (
    <div>
      <Label>Example · 5 days × 2.5 hours, computed from the demo analysis</Label>
      <div className="grid grid-cols-5 gap-2">
        {days.map((ts, k) => (
          <div key={k} className="min-h-[200px] border border-line bg-bg p-2">
            <div className="mb-2 font-mono text-[10.5px] text-muted">Day {k + 1}</div>
            {ts.map((t) => <div key={t.label} className="mb-1.5 border-l-2 border-accent bg-surface px-1.5 py-1 text-[11.5px] leading-tight" style={{ minHeight: t.hours * 22 }}>{t.label}<span className="block font-mono text-[9.5px] text-faint">{t.hours}h</span></div>)}
            {k > 0 && <div className="mb-1.5 border-l-2 border-gold px-1.5 py-1 text-[11px] text-muted">Revise day {k}</div>}
          </div>
        ))}
      </div>
      <p className="mt-4 text-[13px]">These topics covered <b className="num">{Math.round(plan.coverage * 100)}%</b> of answerable marks across the {s.papers.length} past papers. <span className="text-muted">History, not a promise.</span></p>
    </div>
  );
}

function OutcomeVisual({ s }: { s: Snapshot }) {
  const q = s.questions.find((x) => (x.marks ?? 0) >= 13 && x.alternative === "a") ?? s.questions[0];
  return (
    <div className="grid gap-3">
      <Label>Interface preview · practice, recall, mastery</Label>
      <div className="border border-line bg-bg p-4">
        <div className="flex justify-between font-mono text-[10.5px] text-muted"><span>Mock paper · Part B · Q{q.number}</span><span>01:24:10 left</span></div>
        <p className="mt-2 text-[14px]">{q.text} <span className="num text-muted">({q.marks})</span></p>
        <div className="mt-3 h-10 border border-line bg-surface" />
        <p className="mt-2 text-[11.5px] text-muted">After you submit: the points your answer covered and missed, marked as advisory.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="border border-line bg-bg p-4"><div className="font-mono text-[10.5px] text-muted">Flashcard · due today</div><p className="mt-2 font-serif text-[18px] leading-snug">{s.questions.find((x) => x.intent === "define")?.text}</p></div>
        <div className="border border-line bg-bg p-4">
          <div className="font-mono text-[10.5px] text-muted">Mastery by unit</div>
          {[0.72, 0.55, 0.38, 0.61, 0.24].map((v, k) => <div key={k} className="mt-1.5 flex items-center gap-2 text-[11px]"><span className="w-10 font-mono text-muted">U{k + 1}</span><span className="h-1.5 flex-1 bg-surface-2"><span className="block h-full" style={{ width: `${v * 100}%`, background: UNIT_COLOR(k + 1) }} /></span></div>)}
          <p className="mt-2 text-[10.5px] text-faint">Example values</p>
        </div>
      </div>
    </div>
  );
}
