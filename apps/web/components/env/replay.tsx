"use client";
import type { Backtest, ReplayPaper } from "@papersignal/contracts";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import * as React from "react";
import { Badge, ErrorState, Notice, PageHeader, Panel, Section, Select, SkeletonBlock, cx } from "@/components/ui";
import { DataTable, TableToggle, useTip } from "@/components/viz";
import { api, pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { NoSubject } from "./common";

const METHODS: [string, string, string][] = [
  ["signal_score", "Signal Score", "var(--chart-1)"],
  ["historical_frequency", "Historical frequency", "var(--chart-2)"],
  ["recent_frequency", "Recent frequency", "var(--chart-3)"],
  ["uniform_random", "Uniform random", "var(--chart-6)"],
];
const METRICS: [string, string][] = [["marks_coverage", "Marks coverage"], ["precision", "Precision"], ["recall", "Recall"], ["ndcg", "NDCG"]];

export default function ExamReplay() {
  const { subjectId } = useWorkspace();
  const bt = useQuery({ queryKey: ["replay", subjectId], queryFn: () => api<Backtest & { rows: NonNullable<Backtest["rows"]> }>(`/subjects/${subjectId}/replay`), enabled: !!subjectId });
  const [k, setK] = React.useState("8");
  const [metric, setMetric] = React.useState("marks_coverage");
  const [paper, setPaper] = React.useState<string | null>(null);
  if (!subjectId) return <NoSubject />;
  if (bt.isLoading) return <SkeletonBlock rows={8} />;
  if (bt.error) return <ErrorState error={bt.error} retry={() => bt.refetch()} />;
  const d = bt.data!;
  if (!d.targets) return <><PageHeader kicker="Exam Time Machine" title="Not enough history yet" /><Notice>Backtesting needs at least {d.min_train ?? 4} earlier papers before a held-out paper. Upload more years to unlock it.</Notice></>;
  const target = paper ?? d.rows.at(-1)!.paper_id;

  return (
    <>
      <PageHeader kicker="Exam Time Machine" title="Go back in time. Rank with only what you knew then.">
        For each past paper, PaperSignal pretends it has not happened yet: it scores topics using only the papers before it, then checks what that paper actually asked. This is how we test the method honestly, against simple baselines.
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-end gap-4">
        <label className="text-[12px]"><span className="mb-1 block font-mono uppercase tracking-wider text-faint">Top K topics</span>
          <Select value={k} onChange={(e) => setK(e.target.value)} className="h-9 w-24 text-[13px]">{d.ks.map((x) => <option key={x} value={String(x)}>{x}</option>)}</Select></label>
        <label className="text-[12px]"><span className="mb-1 block font-mono uppercase tracking-wider text-faint">Metric</span>
          <Select value={metric} onChange={(e) => setMetric(e.target.value)} className="h-9 w-44 text-[13px]">{METRICS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></label>
        <p className="ml-auto max-w-md text-[12.5px] text-muted">{d.targets} held-out papers, each scored from at least {d.min_train} earlier ones.</p>
      </div>

      <div className="grid gap-10 xl:grid-cols-[1fr_360px]">
        <Section title="Across every held-out paper">
          <TableToggle table={<DataTable head={["Paper", ...METHODS.map((m) => m[1])]} rows={d.rows.map((r) => [r.label, ...METHODS.map(([m]) => +((r.metrics[m]?.[k] as Record<string, number> | undefined)?.[metric] ?? 0).toFixed(3))])} />}>
            <ReplayChart rows={d.rows} k={k} metric={metric} onPick={setPaper} active={target} />
          </TableToggle>
        </Section>
        <Panel>
          <div className="kicker mb-3">Mean over {d.targets} papers · top {k}</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wider text-faint"><th className="pb-2 font-normal">Method</th><th className="pb-2 text-right font-normal">Mean</th><th className="pb-2 text-right font-normal">± sd</th></tr></thead>
            <tbody>
              {METHODS.map(([m, l, c]) => {
                const v = d.summary[m]?.[k]?.[metric as "precision"];
                return <tr key={m} className="border-t border-line"><td className="py-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-[2px] align-middle" style={{ background: c }} />{l}</td><td className="num py-2 text-right">{pct(v?.mean)}</td><td className="num py-2 text-right text-muted">{pct(v?.std)}</td></tr>;
              })}
            </tbody>
          </table>
          <ul className="mt-4 space-y-1.5 text-[12px] text-muted">{d.leakage_controls.map((l) => <li key={l}>· {l}</li>)}</ul>
          {d.warnings.map((w) => <p key={w} className="mt-2 text-[12px] text-warn">{w}</p>)}
        </Panel>
      </div>

      <ReplayDetail paperId={target} k={k} rows={d.rows} onPick={setPaper} />
    </>
  );
}

function ReplayChart({ rows, k, metric, onPick, active }: { rows: NonNullable<Backtest["rows"]>; k: string; metric: string; onPick: (id: string) => void; active: string }) {
  const { ref, show, hide, layer } = useTip();
  const W = 720, H = 240, P = { l: 36, r: 12, t: 12, b: 34 };
  const x = (i: number) => P.l + (i / Math.max(1, rows.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - v) * (H - P.t - P.b);
  const val = (r: (typeof rows)[number], m: string) => (r.metrics[m]?.[k] as unknown as Record<string, number> | undefined)?.[metric] ?? 0;
  return (
    <div ref={ref} className="relative">
      <div className="mb-2 flex flex-wrap gap-4 text-[12px]">{METHODS.map(([, l, c]) => <span key={l} className="flex items-center gap-1.5"><span className="h-0.5 w-4" style={{ background: c }} />{l}</span>)}</div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Backtest metric per held-out paper for each method">
        {[0, 0.25, 0.5, 0.75, 1].map((g) => <g key={g}><line x1={P.l} x2={W - P.r} y1={y(g)} y2={y(g)} stroke="var(--chart-grid)" /><text x={P.l - 6} y={y(g) + 3} textAnchor="end" className="fill-[var(--text-faint)] font-mono text-[10px]">{g * 100}</text></g>)}
        {METHODS.map(([m, , c]) => (
          <polyline key={m} fill="none" stroke={c} strokeWidth={m === "signal_score" ? 2.25 : 1.5} strokeDasharray={m === "uniform_random" ? "4 3" : undefined} points={rows.map((r, i) => `${x(i)},${y(val(r, m))}`).join(" ")} />
        ))}
        {rows.map((r, i) => (
          <g key={r.paper_id}>
            <circle cx={x(i)} cy={y(val(r, "signal_score"))} r={r.paper_id === active ? 5 : 3.5} fill={r.paper_id === active ? "var(--text)" : "var(--chart-1)"} stroke="var(--surface)" strokeWidth={2} />
            <rect x={x(i) - 18} y={P.t} width={36} height={H - P.t - P.b} fill="transparent" className="cursor-pointer" onClick={() => onPick(r.paper_id)}
              onMouseMove={(e) => show(e, <><b>{r.label}</b> · trained on {r.train_papers}{METHODS.map(([m, l]) => <div key={m} className="flex justify-between gap-3"><span>{l}</span><span className="num">{pct(val(r, m))}</span></div>)}<i className="text-muted">Click to replay</i></>)} onMouseLeave={hide} />
            {(i % 2 === 0 || rows.length < 9) && <text x={x(i)} y={H - 14} textAnchor="middle" className="fill-[var(--text-faint)] font-mono text-[10px]">{r.label.replace("Apr/May ", "AM").replace("Nov/Dec ", "ND")}</text>}
          </g>
        ))}
      </svg>
      {layer}
    </div>
  );
}

function ReplayDetail({ paperId, k, rows, onPick }: { paperId: string; k: string; rows: NonNullable<Backtest["rows"]>; onPick: (id: string) => void }) {
  const { subjectId, base } = useWorkspace();
  const q = useQuery({ queryKey: ["replay-paper", subjectId, paperId, k], queryFn: () => api<ReplayPaper>(`/subjects/${subjectId}/replay/${paperId}?k=${k}`), enabled: !!paperId });
  const d = q.data;
  return (
    <section className="mt-14 border-t border-line-strong pt-8" aria-label="Replay of one paper">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="kicker mb-1">Replay</div>
          <h2 className="h2">{d?.paper.label ?? "…"}</h2>
          {d && <p className="mt-2 max-w-2xl text-sm text-muted">Scored from {d.train_papers.length} earlier papers ({d.train_papers[0]} to {d.train_papers.at(-1)}). Nothing from {d.paper.label} or later was used.</p>}
        </div>
        <Select value={paperId} onChange={(e) => onPick(e.target.value)} className="h-9 w-48 text-[13px]" aria-label="Choose a paper to replay">
          {rows.map((r) => <option key={r.paper_id} value={r.paper_id}>{r.label}</option>)}
        </Select>
      </div>
      {q.isLoading || !d ? <SkeletonBlock rows={6} /> : (
        <>
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <h3 className="h4 mb-3">What the history said to prioritise (top {d.k})</h3>
              <ol className="divide-y divide-line border-y border-line">
                {d.prioritised.map((p, i) => (
                  <li key={p.topic} className="grid grid-cols-[24px_1fr_auto_auto] items-center gap-3 py-2 text-sm">
                    <span className="num text-faint">{i + 1}</span>
                    <Link className="hover:underline" href={`${base}/topics/${p.topic}`}>{p.label}</Link>
                    <span className="num text-[12px] text-muted">{p.score.toFixed(0)}</span>
                    {p.appeared ? <Badge tone="accent">asked · {p.marks}m</Badge> : <Badge>not asked</Badge>}
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h3 className="h4 mb-3">What {d.paper.label} actually asked</h3>
              <ul className="divide-y divide-line border-y border-line">
                {d.actual_topics.map((a) => (
                  <li key={a.topic} className={cx("grid grid-cols-[1fr_auto_auto] items-center gap-3 py-2 text-sm", a.rank != null && a.rank > d.k && "text-ink")}>
                    <span>{a.label}</span>
                    <span className="num text-[12px] text-muted">{a.marks}m</span>
                    <span className="num w-20 text-right text-[12px]">{a.rank == null ? <Badge tone="warn">new</Badge> : a.rank <= d.k ? `rank ${a.rank}` : <span className="text-warn">rank {a.rank}</span>}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-px border border-line bg-line md:grid-cols-4">
            {METHODS.map(([m, l]) => (
              <div key={m} className="bg-surface p-4">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-faint">{l}</div>
                <div className="num mt-1 text-2xl">{pct(d.metrics[m]?.marks_coverage)}</div>
                <div className="text-[11.5px] text-muted">marks covered · precision {pct(d.metrics[m]?.precision)}</div>
              </div>
            ))}
          </div>
          <Notice className="mt-6">{d.caveat}</Notice>
        </>
      )}
    </section>
  );
}
