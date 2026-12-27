"use client";
import Link from "next/link";
/* PaperSignal charts: thin SVG marks, recessive axes, hover tooltips, and a table view for every chart. */
import type { SignalScore } from "@papersignal/contracts";
import * as React from "react";
import { cx } from "@/components/ui";
import { COMPONENT_LABEL } from "@/lib/labels";

export const UNIT_COLOR = (u: number | null | undefined) => `var(--chart-${(((u ?? 1) - 1) % 5) + 1})`;
const COMPONENT_COLOR: Record<string, string> = {
  recurrence: "var(--chart-1)", marks: "var(--chart-2)", recent: "var(--chart-3)", syllabus: "var(--chart-5)",
  mastery_gap: "var(--chart-4)", consistency: "var(--chart-6)",
};
export const COMPONENT_ORDER = ["recurrence", "marks", "recent", "syllabus", "mastery_gap", "consistency"];

/* ----------------------------------------------------------------- tooltip */
type Tip = { x: number; y: number; content: React.ReactNode } | null;
export function useTip() {
  const [tip, setTip] = React.useState<Tip>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const show = (e: React.MouseEvent | React.FocusEvent, content: React.ReactNode) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    let x: number, y: number;
    if ("clientX" in e) { x = e.clientX - box.left; y = e.clientY - box.top; }
    else { const r = (e.target as Element).getBoundingClientRect(); x = r.left + r.width / 2 - box.left; y = r.top - box.top; }
    setTip({ x, y, content });
  };
  const hide = () => setTip(null);
  const layer = tip ? (
    <div role="tooltip" className="pointer-events-none absolute z-20 max-w-[280px] border border-line-strong bg-surface px-2.5 py-1.5 text-xs shadow-lg"
      style={{ left: Math.max(4, tip.x + 12), top: Math.max(4, tip.y - 8), transform: "translateY(-100%)" }}>
      {tip.content}
    </div>
  ) : null;
  return { ref, show, hide, layer };
}

export function TableToggle({ table, children, label = "Show as table" }: { table: React.ReactNode; children: React.ReactNode; label?: string }) {
  const [on, setOn] = React.useState(false);
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button className="font-mono text-[11px] uppercase tracking-wider text-muted hover:text-ink link" onClick={() => setOn(!on)} aria-pressed={on}>
          {on ? "Show chart" : label}
        </button>
      </div>
      {on ? <div className="max-h-[420px] overflow-auto border border-line">{table}</div> : children}
    </div>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number | null)[][] }) {
  return (
    <table className="w-full text-left text-[13px]">
      <thead className="sticky top-0 bg-surface-2"><tr>{head.map((h) => <th key={h} className="px-2.5 py-1.5 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className={cx("px-2.5 py-1.5", typeof c === "number" && "num")}>{c ?? "—"}</td>)}</tr>)}</tbody>
    </table>
  );
}

/* ----------------------------------------------------------------- score breakdown */
export function ScoreBreakdown({ score, compact = false }: { score: SignalScore; compact?: boolean }) {
  const comps = COMPONENT_ORDER.map((k) => [k, score.components[k]] as const).filter(([, c]) => c);
  const { ref, show, hide, layer } = useTip();
  return (
    <div>
      <div ref={ref} className="relative">
        <div className="flex h-3 w-full gap-[2px] bg-surface-2" role="img" aria-label={`Signal Score ${score.score.toFixed(0)} of 100, made of ${comps.filter(([, c]) => c.contribution > 0).map(([k, c]) => `${COMPONENT_LABEL[k]} ${c.contribution.toFixed(1)}`).join(", ")}`}>
          {comps.filter(([, c]) => c.contribution > 0).map(([k, c]) => (
            <div key={k} tabIndex={0} className="h-full outline-none first:rounded-l-[2px] focus:ring-1 focus:ring-ink"
              style={{ width: `${c.contribution}%`, background: COMPONENT_COLOR[k] }}
              onMouseMove={(e) => show(e, <><b>{COMPONENT_LABEL[k]}</b><br />{c.contribution.toFixed(1)} points · weight {(c.effective_weight * 100).toFixed(0)}%</>)}
              onFocus={(e) => show(e, <><b>{COMPONENT_LABEL[k]}</b> {c.contribution.toFixed(1)} pts</>)} onMouseLeave={hide} onBlur={hide} />
          ))}
        </div>
        {layer}
      </div>
      {!compact && (
        <dl className="mt-4 divide-y divide-line border-y border-line">
          {comps.map(([k, c]) => (
            <div key={k} className="grid grid-cols-[14px_1fr_auto] items-baseline gap-x-3 py-2.5">
              <span className="mt-1 h-2.5 w-2.5 rounded-[2px]" style={{ background: COMPONENT_COLOR[k] }} aria-hidden />
              <div>
                <dt className="text-sm font-medium">{COMPONENT_LABEL[k] ?? k}</dt>
                <dd className="text-[12.5px] text-muted">{c.explanation}</dd>
              </div>
              <dd className="text-right">
                <span className="num text-sm">{c.value == null ? "no data" : `+${c.contribution.toFixed(1)}`}</span>
                <span className="block num text-[11px] text-faint">{c.value == null ? "weight redistributed" : `${(c.value * 100).toFixed(0)}% × ${(c.effective_weight * 100).toFixed(0)}% weight`}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- per-paper marks strip */
export function PaperStrip({ timeline, height = 36, className }: { timeline: { paper_id: string; label: string; marks: number }[]; height?: number; className?: string }) {
  const { ref, show, hide, layer } = useTip();
  const max = Math.max(15, ...timeline.map((t) => t.marks));
  return (
    <div ref={ref} className={cx("relative", className)}>
      <div className="flex items-end gap-[2px]" style={{ height }} role="img" aria-label={`Marks per paper: ${timeline.map((t) => `${t.label} ${t.marks}`).join(", ")}`}>
        {timeline.map((t) => (
          <div key={t.paper_id} className="flex h-full flex-1 items-end" onMouseMove={(e) => show(e, <>{t.label}: <b className="num">{t.marks}</b> marks</>)} onMouseLeave={hide}>
            {t.marks > 0 ? <div className="w-full rounded-t-[2px] bg-accent" style={{ height: `${Math.max(8, (t.marks / max) * 100)}%` }} />
              : <div className="h-px w-full bg-line" />}
          </div>
        ))}
      </div>
      {layer}
    </div>
  );
}

/* ----------------------------------------------------------------- heatmap */
export function Heatmap({ rows, cols, onRow, rowHref }: {
  rows: { key: string; label: string; unit: number | null; cells: number[] }[]; cols: { id: string; label: string }[];
  onRow?: (key: string) => void; rowHref?: (key: string) => string;
}) {
  const { ref, show, hide, layer } = useTip();
  const max = Math.max(1, ...rows.flatMap((r) => r.cells));
  const bucket = (v: number) => (v <= 0 ? 0 : v < max * 0.15 ? 1 : v < max * 0.4 ? 2 : v < max * 0.7 ? 3 : 4);
  return (
    <div ref={ref} className="relative overflow-x-auto">
      <table className="w-full border-separate border-spacing-[2px] text-[12px]" aria-label="Marks per topic per paper">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 bg-bg text-left font-normal text-muted">Topic</th>
            {cols.map((c) => <th key={c.id} scope="col" className="h-16 w-7 min-w-7 align-bottom font-normal text-faint"><span className="inline-block origin-bottom-left translate-x-3 -rotate-60 whitespace-nowrap font-mono text-[10px]">{c.label.replace("Apr/May ", "AM ").replace("Nov/Dec ", "ND ")}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="sticky left-0 z-10 max-w-[220px] truncate bg-bg pr-3 text-left font-normal">
                <span className="mr-1.5 inline-block h-2 w-2 rounded-[2px] align-middle" style={{ background: UNIT_COLOR(r.unit) }} aria-hidden />
                {rowHref ? <Link href={rowHref(r.key)} className="hover:underline">{r.label}</Link> : <button onClick={() => onRow?.(r.key)} className="hover:underline">{r.label}</button>}
              </th>
              {r.cells.map((v, i) => (
                <td key={i} className="h-6 rounded-[2px]" style={{ background: `var(--heat-${bucket(v)})` }}
                  onMouseMove={(e) => show(e, <><b>{r.label}</b><br />{cols[i].label}: <span className="num">{v ? `${v} marks` : "not asked"}</span></>)} onMouseLeave={hide}>
                  <span className="sr-only">{cols[i].label}: {v} marks</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex items-center gap-2 text-[11px] text-muted">
        <span>Fewer marks</span>
        {[0, 1, 2, 3, 4].map((b) => <span key={b} className="h-3 w-5 rounded-[2px] border border-line" style={{ background: `var(--heat-${b})` }} />)}
        <span>More marks</span>
      </div>
      {layer}
    </div>
  );
}

/* ----------------------------------------------------------------- stacked unit bars */
export function UnitStack({ timeline, units, height = 200 }: { timeline: { paper_id: string; label: string; units: Record<string, number> }[]; units: Record<string, string>; height?: number }) {
  const { ref, show, hide, layer } = useTip();
  const keys = Object.keys(units).sort();
  const totals = timeline.map((t) => keys.reduce((a, k) => a + (t.units[k] ?? 0), 0));
  const max = Math.max(1, ...totals);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
        {keys.map((k) => <span key={k} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: UNIT_COLOR(+k) }} />{units[k]}</span>)}
      </div>
      <div ref={ref} className="relative">
        <div className="flex items-end gap-[3px] border-b border-line-strong" style={{ height }}>
          {timeline.map((t, i) => (
            <div key={t.paper_id} className="flex h-full flex-1 flex-col-reverse gap-[2px]" style={{ justifyContent: "flex-start" }}
              onMouseMove={(e) => show(e, <><b>{t.label}</b>{keys.map((k) => <div key={k} className="flex justify-between gap-3"><span>{units[k].split(" — ")[0]}</span><span className="num">{(t.units[k] ?? 0).toFixed(0)}</span></div>)}</>)} onMouseLeave={hide}>
              <div style={{ height: `${100 - (totals[i] / max) * 100}%` }} className="order-last" />
              {keys.map((k) => (t.units[k] ?? 0) > 0 && (
                <div key={k} className="w-full first:rounded-t-[2px]" style={{ height: `${((t.units[k] ?? 0) / max) * 100}%`, background: UNIT_COLOR(+k) }} />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-[3px] font-mono text-[10px] text-faint">
          {timeline.map((t, i) => <span key={t.paper_id} className="flex-1 truncate text-center">{i % 2 === 0 || timeline.length < 10 ? t.label.slice(-4) : ""}</span>)}
        </div>
        {layer}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- horizontal bars */
export function HBars({ items, format = (v) => v.toFixed(0), max: maxIn }: { items: { key: string; label: string; value: number; color?: string; href?: string; note?: string }[]; format?: (v: number) => string; max?: number }) {
  const max = maxIn ?? Math.max(1e-9, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2">
      {items.map((it) => (
        <li key={it.key} className="grid grid-cols-[minmax(120px,1fr)_2fr_auto] items-center gap-3 text-[13px]">
          <span className="truncate">{it.href ? <Link href={it.href} className="hover:underline">{it.label}</Link> : it.label}</span>
          <span className="h-2 bg-surface-2"><span className="block h-full rounded-r-[2px]" style={{ width: `${(it.value / max) * 100}%`, background: it.color ?? "var(--accent)" }} /></span>
          <span className="num w-14 text-right text-muted">{format(it.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ----------------------------------------------------------------- histogram */
export function Histogram({ bins, labels, height = 120, highlight }: { bins: number[]; labels: string[]; height?: number; highlight?: number }) {
  const { ref, show, hide, layer } = useTip();
  const max = Math.max(1, ...bins);
  return (
    <div ref={ref} className="relative">
      <div className="flex items-end gap-[2px] border-b border-line-strong" style={{ height }}>
        {bins.map((b, i) => (
          <div key={i} className="flex h-full flex-1 items-end" onMouseMove={(e) => show(e, <>{labels[i]}: <b className="num">{b}</b></>)} onMouseLeave={hide}>
            <div className={cx("w-full rounded-t-[2px]", i === highlight ? "bg-gold" : "bg-accent")} style={{ height: b ? `${Math.max(3, (b / max) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] font-mono text-[10px] text-faint">{labels.map((l, i) => <span key={i} className="flex-1 truncate text-center">{l}</span>)}</div>
      {layer}
    </div>
  );
}

/* ----------------------------------------------------------------- ring */
export function Ring({ value, size = 120, label, sub }: { value: number; size?: number; label: string; sub?: string }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${Math.round(v * 100)} of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={5} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={5} strokeDasharray={`${c * v} ${c}`} strokeLinecap="round" />
      </svg>
      <div className="absolute text-center">
        <div className="num text-3xl leading-none">{Math.round(v * 100)}</div>
        {sub && <div className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted">{sub}</div>}
      </div>
    </div>
  );
}
