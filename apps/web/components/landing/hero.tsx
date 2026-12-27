"use client";
import * as React from "react";
import { cx } from "@/components/ui";
import { UNIT_COLOR } from "@/components/viz";
import { topicMarksByPaper, useSnapshot, type Snapshot } from "./data";

/**
 * The living hero: a recurrence map built from the demo analysis. Rows are topics (by Signal Score),
 * columns are papers in time order, dot area is marks. Hover or focus any dot to read the actual questions.
 */
export function SignalField() {
  const snap = useSnapshot();
  if (!snap.data) return <div className="aspect-[5/4] w-full animate-pulse border border-line bg-surface" aria-label="Loading visualisation" />;
  return <Field s={snap.data} />;
}

function Field({ s }: { s: Snapshot }) {
  const topics = s.topics.slice(0, 10);
  const marks = React.useMemo(() => topicMarksByPaper(s), [s]);
  const [sel, setSel] = React.useState<{ topic: string; paper: string | null }>({ topic: topics[0].key, paper: null });
  const t = s.topics.find((x) => x.key === sel.topic)!;
  const qs = s.questions.filter((q) => q.topic === sel.topic && (!sel.paper || q.paper_id === sel.paper));
  const shown = sel.paper ? qs : Array.from(new Map(qs.map((q) => [q.text, q])).values()).slice(-3);
  const paperLabel = (id: string) => s.papers.find((p) => p.id === id)?.label ?? "";
  const W = 560, rowH = 30, top = 26, left = 168, colW = (W - left - 8) / s.papers.length;
  const H = top + topics.length * rowH + 22;
  return (
    <figure className="relative border border-line-strong bg-surface">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-muted">Recurrence map · {s.subject.name}</span>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-gold-text">synthetic demo</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="group" aria-label={`Marks per topic across ${s.papers.length} papers. Use Tab to move between topics.`}>
        {s.papers.map((p, i) => (i % 2 === 0) && (
          <text key={p.id} x={left + i * colW + colW / 2} y={16} textAnchor="middle" fontSize={9} fontFamily="var(--font-mono)" fill="var(--text-faint)">{String(p.year).slice(2)}</text>
        ))}
        {topics.map((tp, r) => {
          const y = top + r * rowH + rowH / 2;
          const active = tp.key === sel.topic;
          return (
            <g key={tp.key}>
              <rect x={0} y={y - rowH / 2} width={W} height={rowH} fill={active ? "var(--accent-soft)" : "transparent"} />
              <g tabIndex={0} role="button" aria-pressed={active} aria-label={`${tp.label}: appeared in ${tp.stats.papers_with} of ${tp.stats.papers_analysed} papers`}
                onFocus={() => setSel({ topic: tp.key, paper: null })} onMouseEnter={() => setSel({ topic: tp.key, paper: null })} className="cursor-pointer outline-none">
                <rect x={0} y={y - rowH / 2} width={left - 6} height={rowH} fill="transparent" />
                <circle cx={10} cy={y} r={3.5} fill={UNIT_COLOR(tp.unit_position)} />
                <text x={20} y={y + 4} fontSize={11.5} fill="var(--text)" fontWeight={active ? 600 : 400}>{tp.label.length > 24 ? tp.label.slice(0, 23) + "…" : tp.label}</text>
              </g>
              <line x1={left} x2={W - 8} y1={y} y2={y} stroke="var(--chart-grid)" />
              {s.papers.map((p, i) => {
                const m = marks[tp.key]?.[p.id] ?? 0;
                if (!m) return null;
                const cx = left + i * colW + colW / 2;
                const on = active && sel.paper === p.id;
                return (
                  <circle key={p.id} cx={cx} cy={y} r={Math.min(12, 2.5 + Math.sqrt(m) * 2)} fill={UNIT_COLOR(tp.unit_position)} fillOpacity={active ? 0.95 : 0.55}
                    stroke={on ? "var(--text)" : "var(--surface)"} strokeWidth={on ? 2 : 1.5} className="cursor-pointer"
                    onMouseEnter={() => setSel({ topic: tp.key, paper: p.id })} onClick={() => setSel({ topic: tp.key, paper: p.id })}>
                    <title>{`${tp.label}, ${p.label}: ${m} marks`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>
      <figcaption className="border-t border-line px-4 py-3.5" aria-live="polite">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-[14px] font-semibold">{t.label}</span>
          <span className="num text-[12px] text-muted">Signal Score {t.score.score.toFixed(0)} · in {t.stats.papers_with}/{t.stats.papers_analysed} papers</span>
        </div>
        <ul className="mt-2 min-h-[66px] space-y-1">
          {shown.map((q) => (
            <li key={q.id} className="flex gap-3 text-[12.5px] leading-snug">
              <span className="w-[74px] shrink-0 font-mono text-[10.5px] text-faint">{paperLabel(q.paper_id)}</span>
              <span className={cx("flex-1", sel.paper ? "text-ink" : "text-muted")}>{q.text}</span>
              <span className="num shrink-0 text-[11px] text-faint">{q.marks}m</span>
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
