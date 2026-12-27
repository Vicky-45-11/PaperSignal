"use client";
import type { FuturesResult, OptimiserResult, Plan, StudyTask, WarRoom as WarRoomData } from "@papersignal/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, Button, Empty, ErrorState, Field, Input, LinkButton, Notice, PageHeader, Panel, ProgressBar, Section, Select, SkeletonBlock, Stat, cx } from "@/components/ui";
import { Histogram } from "@/components/viz";
import { useAnalysis, useLink, useSubject } from "@/hooks/data";
import { api, ApiError, pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { DemoReadOnly, NoSubject, WithAnalysis } from "./common";

const STRATEGY_LABEL: Record<string, string> = { balanced: "Balanced", max_marks: "Maximise marks", weak_topics: "Weak topics first", full_coverage: "Full coverage", emergency: "Emergency" };

/* ================================================================= Signal Optimiser */
export function Optimiser() {
  const { subjectId } = useWorkspace();
  const [hours, setHours] = React.useState(12);
  const [strategy, setStrategy] = React.useState("balanced");
  const [buffer, setBuffer] = React.useState(0.15);
  const q = useQuery({
    queryKey: ["optimise", subjectId, hours, strategy, buffer],
    queryFn: () => api<OptimiserResult>(`/subjects/${subjectId}/optimise`, { method: "POST", json: { hours, strategy, revision_buffer: buffer } }),
    enabled: !!subjectId, placeholderData: (p) => p,
  });
  if (!subjectId) return <NoSubject />;
  const d = q.data;
  const selected = d ? d.order.map((k) => [k, d.topics[k]] as const) : [];
  const dropped = d ? Object.entries(d.topics).filter(([, t]) => !t.selected).sort((a, b) => b[1].value - a[1].value) : [];
  return (
    <>
      <PageHeader kicker="The Strategy Room" title="Signal Optimiser">
        Given the hours you actually have, choose the set of topics with the most value. Value blends Signal Score, historical marks and your mastery gap; hours shrink as mastery grows. Prerequisites are bundled with what they unlock.
      </PageHeader>
      <div className="grid gap-10 xl:grid-cols-[300px_1fr]">
        <Panel className="h-fit space-y-5 xl:sticky xl:top-20">
          <Field label={`Hours available: ${hours}`}>
            <input type="range" min={1} max={80} step={0.5} value={hours} onChange={(e) => setHours(+e.target.value)} className="w-full accent-[var(--accent)]" />
          </Field>
          <Field label="Strategy">
            <Select value={strategy} onChange={(e) => setStrategy(e.target.value)}>{Object.entries(STRATEGY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          {d?.strategies && <p className="-mt-3 text-[12.5px] text-muted">{d.strategies[strategy]}</p>}
          <Field label={`Revision buffer: ${pct(buffer)}`} hint="Time held back for revision and slippage.">
            <input type="range" min={0} max={0.4} step={0.05} value={buffer} onChange={(e) => setBuffer(+e.target.value)} className="w-full accent-[var(--accent)]" />
          </Field>
          {q.isFetching && <p className="text-[12px] text-faint">Solving…</p>}
        </Panel>
        <div className="min-w-0">
          {q.error ? <ErrorState error={q.error} /> : !d ? <SkeletonBlock rows={8} /> : (
            <>
              <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
                <Stat label="Topics chosen" value={selected.length} hint={`of ${Object.keys(d.topics).length}`} />
                <Stat label="Study hours used" value={d.comparison[d.solver].hours.toFixed(1)} hint={`${(d.budget_hours * (1 - d.revision_buffer)).toFixed(1)} available after buffer`} />
                <Stat label="Historical marks covered" value={pct(d.historical_marks_coverage)} hint="averaged over past papers" />
                <Stat label="Solver" value={<span className="text-lg">{d.solver === "knapsack" ? "Knapsack (exact)" : "Greedy"}</span>} hint={`greedy ${d.comparison.greedy.objective.toFixed(2)} vs exact ${d.comparison.knapsack.objective.toFixed(2)}`} />
              </div>
              <Section className="mt-10" kicker="In order of study" title="Your selection">
                <ol className="divide-y divide-line border-y border-line">
                  {selected.map(([k, t], i) => (
                    <li key={k} className="grid gap-x-4 py-3 sm:grid-cols-[28px_1fr_80px]">
                      <span className="num text-faint">{i + 1}</span>
                      <div><div className="text-[14.5px]">{t.label}</div><div className="text-[12px] text-muted">{t.reasons.join(" · ")}</div></div>
                      <span className="num text-right text-sm">{t.hours.toFixed(1)} h</span>
                    </li>
                  ))}
                </ol>
              </Section>
              {dropped.length > 0 && (
                <Section kicker="Left out" title="Would come next with more time">
                  <ul className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">{dropped.slice(0, 10).map(([k, t]) => <li key={k} className="flex justify-between border-b border-line py-1.5"><span>{t.label}</span><span className="num text-muted">{t.hours.toFixed(1)} h</span></li>)}</ul>
                </Section>
              )}
              <p className="text-[12.5px] text-muted">{d.disclaimer}</p>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/* ================================================================= Alternate Futures */
export function AlternateFutures() {
  const { subjectId } = useWorkspace();
  return <WithAnalysis>{(a) => <FuturesView topics={a.topics.map((t) => ({ key: t.key, label: t.label, score: t.score.score }))} subjectId={subjectId!} />}</WithAnalysis>;
}

function FuturesView({ topics, subjectId }: { topics: { key: string; label: string; score: number }[]; subjectId: string }) {
  const sorted = [...topics].sort((a, b) => b.score - a.score);
  const [prepared, setPrepared] = React.useState<string[]>(sorted.slice(0, 6).map((t) => t.key));
  const m = useQuery({
    queryKey: ["futures", subjectId, [...prepared].sort().join(",")],
    queryFn: () => api<FuturesResult>(`/subjects/${subjectId}/futures`, { method: "POST", json: { prepared, scenarios: 400 } }),
    placeholderData: (p) => p,
  });
  const d = m.data;
  const toggle = (k: string) => setPrepared((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  return (
    <>
      <PageHeader kicker="The Strategy Room" title="Alternate Futures">
        Stress-test your preparation. PaperSignal builds hundreds of hypothetical papers that follow your exam’s structure and the historical topic mix, then measures how many marks your prepared topics could answer in each. These are practice scenarios, not forecasts.
      </PageHeader>
      <div className="grid gap-10 xl:grid-cols-[320px_1fr]">
        <div>
          <div className="mb-2 flex items-center justify-between"><h2 className="h4">Topics I have prepared</h2><span className="num text-sm text-muted">{prepared.length}</span></div>
          <ul className="max-h-[64vh] overflow-y-auto border-y border-line">
            {sorted.map((t) => (
              <li key={t.key}><label className="flex cursor-pointer items-center gap-2.5 border-b border-line px-1 py-1.5 text-[13.5px] hover:bg-surface-2">
                <input type="checkbox" checked={prepared.includes(t.key)} onChange={() => toggle(t.key)} className="accent-[var(--accent)]" />
                <span className="flex-1 truncate">{t.label}</span><span className="num text-[11px] text-faint">{t.score.toFixed(0)}</span>
              </label></li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          {m.error ? <ErrorState error={m.error} /> : !d ? <SkeletonBlock rows={6} /> : (
            <>
              <Notice tone="info" title="Simulation, not prediction">{d.label}</Notice>
              <div className="mt-6 grid grid-cols-2 gap-6 md:grid-cols-4">
                <Stat label="Typical scenario" value={pct(d.p50)} hint="median answerable marks" />
                <Stat label="Tough scenario" value={pct(d.p10)} hint="10th percentile" />
                <Stat label="Kind scenario" value={pct(d.p90)} hint="90th percentile" />
                <Stat label="On real past papers" value={pct(d.historical_coverage)} hint="same topics, actual history" />
              </div>
              <Section className="mt-8" title={`Answerable marks across ${d.scenarios} scenarios`}>
                <Histogram bins={d.histogram} labels={d.histogram.map((_, i) => `${i * 10}–${i * 10 + 10}%`)} height={150} highlight={Math.min(9, Math.floor(d.p50 * 10))} />
                <p className="mt-2 text-[12px] text-faint">Bars count scenarios by the share of answerable marks. The gold bar holds the median.</p>
              </Section>
              <div className="grid gap-10 lg:grid-cols-2">
                <Section kicker="Most robust next topics" title="Best gain per hour">
                  <ul className="divide-y divide-line border-y border-line">
                    {d.robust_additions.slice(0, 6).map((r) => (
                      <li key={r.topic} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{r.label}</span>
                        <span className="flex items-center gap-3"><span className="num text-[12px] text-muted">+{pct(r.gain, 1)} · {r.hours}h</span><Button size="sm" variant="quiet" onClick={() => toggle(r.topic)}>Add</Button></span>
                      </li>
                    ))}
                  </ul>
                </Section>
                <Section kicker="Exposure" title="Most often unprepared">
                  <ul className="divide-y divide-line border-y border-line">
                    {d.most_uncovered.slice(0, 6).map((r) => <li key={r.topic} className="flex justify-between py-2 text-sm"><span>{r.label}</span><span className="num text-[12px] text-muted">in {r.scenarios} questions</span></li>)}
                  </ul>
                </Section>
              </div>
              <Section kicker="One sample scenario" title="What a hypothetical paper looked like">
                <ol className="grid gap-1.5 text-[13px] sm:grid-cols-2">
                  {d.sample.flat().slice(0, 18).map((q, i) => (
                    <li key={i} className="flex justify-between gap-2 border-b border-line py-1">
                      <span className="truncate">{q.alternatives.map((k) => d.labels[k] ?? k).join(" or ")}</span>
                      <span className="flex shrink-0 items-center gap-2"><span className="num text-muted">{q.marks}m</span>{q.alternatives.some((k) => prepared.includes(k)) ? <Badge tone="accent">ready</Badge> : <Badge>gap</Badge>}</span>
                    </li>
                  ))}
                </ol>
              </Section>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/* ================================================================= Strategy Room (plan builder) */
export function StrategyRoom() {
  const { subjectId, demo, base } = useWorkspace();
  const router = useRouter();
  const qc = useQueryClient();
  const subject = useSubject();
  const [days, setDays] = React.useState(7);
  const [custom, setCustom] = React.useState("");
  const [daily, setDaily] = React.useState(120);
  const [strategy, setStrategy] = React.useState("balanced");
  const [session, setSession] = React.useState(50);
  const plans = useQuery({ queryKey: ["plans", subjectId], queryFn: () => api<{ id: string; name: string; status: string; days: number; strategy: string; created_at: string }[]>(`/subjects/${subjectId}/plans`), enabled: !!subjectId && !demo });
  const nDays = custom ? Math.max(1, Math.min(90, +custom || 1)) : days;
  const preview = useQuery({
    queryKey: ["optimise", subjectId, nDays, daily, strategy],
    queryFn: () => api<OptimiserResult>(`/subjects/${subjectId}/optimise`, { method: "POST", json: { hours: (nDays * daily * (session / (session + 10))) / 60, strategy, revision_buffer: 0.18 } }),
    enabled: !!subjectId, placeholderData: (p) => p,
  });
  const create = useMutation({
    mutationFn: () => api<Plan>(`/subjects/${subjectId}/plans`, { method: "POST", json: { days: nDays, daily_minutes: daily, strategy, session_minutes: session, break_minutes: 10 } }),
    onSuccess: () => { qc.invalidateQueries(); router.push(`${base}/study-plan`); },
  });
  if (!subjectId) return <NoSubject />;
  const p = preview.data;
  return (
    <>
      <PageHeader kicker="The Strategy Room" title="Plan the time you actually have"
        actions={<><LinkButton href={`${base}/optimiser`} size="sm" variant="quiet">Optimiser</LinkButton><LinkButton href={`${base}/alternate-futures`} size="sm" variant="quiet">Alternate Futures</LinkButton><LinkButton href={`${base}/war-room`} size="sm" variant="quiet">War Room</LinkButton></>}>
        Choose a horizon and daily time. The plan never schedules more than your daily limit, spaces revision at 1, 3 and 7 days, and keeps a buffer before the exam.
        {subject.data?.exam_date && <> Exam on {new Date(subject.data.exam_date).toLocaleDateString()}.</>}
      </PageHeader>
      <div className="grid gap-10 xl:grid-cols-[380px_1fr]">
        <Panel className="h-fit space-y-5">
          <div>
            <div className="mb-2 text-[13px] font-medium">Horizon</div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Plan length">
              {[1, 3, 5, 7, 14, 30].map((n) => (
                <button key={n} role="radio" aria-checked={!custom && days === n} onClick={() => { setDays(n); setCustom(""); }}
                  className={cx("h-9 min-w-12 border px-3 text-sm", !custom && days === n ? "border-accent bg-accent text-accent-contrast" : "border-line hover:border-line-strong")}>{n}d</button>
              ))}
              <Input aria-label="Custom days" placeholder="custom" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} className="h-9 w-24" />
            </div>
          </div>
          <Field label={`Study time per day: ${Math.floor(daily / 60)}h ${daily % 60 ? `${daily % 60}m` : ""}`}>
            <input type="range" min={30} max={600} step={15} value={daily} onChange={(e) => setDaily(+e.target.value)} className="w-full accent-[var(--accent)]" />
          </Field>
          <Field label="Session length"><Select value={session} onChange={(e) => setSession(+e.target.value)}>{[25, 40, 50, 60, 90].map((m) => <option key={m} value={m}>{m} minutes + 10 min break</option>)}</Select></Field>
          <Field label="Strategy"><Select value={strategy} onChange={(e) => setStrategy(e.target.value)}>{Object.entries(STRATEGY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          {demo ? <DemoReadOnly what="Saving a study plan" /> : (
            <Button variant="primary" size="lg" className="w-full" onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? "Building plan…" : `Create ${nDays}-day plan`}</Button>
          )}
          {create.error && <p className="text-sm text-danger" role="alert">{create.error instanceof ApiError ? create.error.message : "Could not create plan."}</p>}
        </Panel>
        <div className="min-w-0">
          <Section kicker="Preview" title={p ? `${p.order.length} topics fit in ${nDays} day${nDays > 1 ? "s" : ""}` : "Preview"}>
            {!p ? <SkeletonBlock rows={5} /> : (
              <>
                <ol className="divide-y divide-line border-y border-line">
                  {p.order.map((k, i) => <li key={k} className="flex justify-between gap-3 py-2 text-sm"><span><span className="num mr-3 text-faint">{i + 1}</span>{p.topics[k].label}</span><span className="num text-muted">{p.topics[k].hours.toFixed(1)} h</span></li>)}
                </ol>
                <p className="mt-3 text-sm">Historical marks covered by this selection: <b className="num">{pct(p.historical_marks_coverage)}</b>. <span className="text-muted">{p.disclaimer}</span></p>
              </>
            )}
          </Section>
          {!demo && (plans.data?.length ?? 0) > 0 && (
            <Section title="Your plans">
              <ul className="divide-y divide-line border-y border-line text-sm">{plans.data!.map((pl) => <li key={pl.id} className="flex justify-between py-2"><Link href={`${base}/study-plan?plan=${pl.id}`} className="hover:underline">{pl.name}</Link><span className="text-muted">{pl.days} days · {STRATEGY_LABEL[pl.strategy] ?? pl.strategy} · <Badge tone={pl.status === "active" ? "accent" : "neutral"}>{pl.status}</Badge></span></li>)}</ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

/* ================================================================= Study plan */
export function StudyPlan() {
  const { subjectId, demo, base } = useWorkspace();
  const qc = useQueryClient();
  const plans = useQuery({ queryKey: ["plans", subjectId], queryFn: () => api<{ id: string; status: string }[]>(`/subjects/${subjectId}/plans`), enabled: !!subjectId && !demo });
  const sp = useSearchParams();
  const planId = sp.get("plan") ?? plans.data?.find((p) => p.status === "active")?.id ?? plans.data?.[0]?.id;
  const plan = useQuery({ queryKey: ["plan", planId], queryFn: () => api<Plan>(`/plans/${planId}`), enabled: !!planId });
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<StudyTask> }) => api(`/tasks/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["plan", planId] }),
  });
  const rebalance = useMutation({ mutationFn: () => api(`/plans/${planId}/rebalance`, { method: "POST", json: {} }), onSuccess: () => qc.invalidateQueries({ queryKey: ["plan", planId] }) });
  if (demo) return <><PageHeader kicker="The Strategy Room" title="Study plan" /><DemoReadOnly what="A saved study plan" /><p className="mt-4 text-sm">Preview what a plan would cover in the <Link className="link" href={`${base}/strategy`}>Strategy Room</Link>.</p></>;
  if (!subjectId) return <NoSubject />;
  if (plans.isLoading || plan.isLoading) return <SkeletonBlock rows={8} />;
  if (!planId) return <><PageHeader kicker="The Strategy Room" title="Study plan" /><Empty title="No plan yet" action={<LinkButton href={`${base}/strategy`} variant="primary">Build a plan</LinkButton>}>Plans are built from your analysis and the time you have.</Empty></>;
  if (plan.error) return <ErrorState error={plan.error} />;
  const p = plan.data!;
  const byDay = Array.from({ length: p.days }, (_, d) => p.tasks.filter((t) => t.day_index === d));
  return (
    <>
      <PageHeader kicker="The Strategy Room" title={p.name}
        actions={<><Button size="sm" variant="quiet" onClick={() => rebalance.mutate()} disabled={rebalance.isPending}>{rebalance.isPending ? "Rebalancing…" : "Rebalance missed work"}</Button><a className="inline-flex h-8 items-center border border-line px-3 text-[13px] hover:border-line-strong" href={`/api/plans/${p.id}/calendar.ics`}>Export to calendar</a></>}>
        {STRATEGY_LABEL[p.strategy] ?? p.strategy} · {p.days} days · up to {p.daily_minutes} minutes a day · started {new Date(p.start_date).toLocaleDateString()}
      </PageHeader>
      <div className="mb-8 grid max-w-3xl grid-cols-3 gap-6">
        <div className="col-span-3 sm:col-span-1"><ProgressBar value={p.completion} label="Plan completion" /><div className="mt-1 text-[12px] text-muted">{pct(p.completion)} complete</div></div>
        <Stat label="Today" value={`Day ${Math.min(p.days, p.today_index + 1)}`} />
        <Stat label="Missed tasks" value={p.missed} hint={p.missed ? "Rebalance moves them forward" : "On track"} />
      </div>
      <div className="flex snap-x gap-4 overflow-x-auto pb-4">
        {byDay.map((tasks, d) => {
          const mins = tasks.filter((t) => t.kind !== "break").reduce((a, t) => a + t.minutes, 0);
          return (
            <section key={d} className={cx("w-[300px] shrink-0 snap-start border bg-surface", d === p.today_index ? "border-line-strong" : "border-line")} aria-label={`Day ${d + 1}`}>
              <header className="flex items-baseline justify-between border-b border-line px-3 py-2">
                <span className="text-sm font-semibold">Day {d + 1}{d === p.today_index && <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-accent">today</span>}</span>
                <span className="num text-[12px] text-muted">{mins}/{p.daily_minutes} min</span>
              </header>
              <ul className="divide-y divide-line">
                {tasks.filter((t) => t.kind !== "break").map((t) => (
                  <li key={t.id} className="px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      <input type="checkbox" aria-label={`Mark “${t.objective}” done`} checked={t.status === "done"} onChange={() => patch.mutate({ id: t.id, body: { status: t.status === "done" ? "pending" : "done" } })} className="mt-1 accent-[var(--accent)]" />
                      <div className="min-w-0 flex-1">
                        <p className={cx("text-[13.5px] leading-snug", t.status === "done" && "text-muted line-through")}>{t.objective}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5"><Badge tone={t.kind === "learn" ? "accent" : t.kind === "revise" ? "gold" : "neutral"}>{t.kind}</Badge><span className="num text-[11px] text-muted">{t.minutes}m</span>
                          {t.topic_key && <Link className="link text-[11px] text-muted" href={`${base}/focus?task=${t.id}`}>Focus</Link>}</div>
                        {t.recall_prompt && <p className="mt-1.5 text-[12px] text-muted">Recall: {t.recall_prompt}</p>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}

/* ================================================================= War Room */
export function WarRoom() {
  const { subjectId, base } = useWorkspace();
  const link = useLink();
  const q = useQuery({ queryKey: ["war-room", subjectId], queryFn: () => api<WarRoomData>(`/subjects/${subjectId}/war-room`), enabled: !!subjectId });
  const analysis = useAnalysis();
  if (!subjectId) return <NoSubject />;
  if (q.isLoading) return <SkeletonBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data!;
  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-3.5rem)] bg-[#101512] px-4 pb-16 pt-8 text-[#e9e8df] sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-8 lg:px-10" data-theme="observatory">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-[#2c3831] pb-6">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#77a68b]">Exam War Room</div>
            <h1 className="h2 mt-2">The final stretch, distilled.</h1>
            <p className="mt-2 max-w-xl text-[#9aa79e]">Only what matters most from your analysis. No new material, no noise.</p>
          </div>
          <div className="text-right">
            {d.days_remaining != null ? <><div className="num text-6xl leading-none">{Math.max(0, Math.ceil(d.days_remaining))}</div><div className="font-mono text-[11px] uppercase tracking-wider text-[#9aa79e]">days remaining</div></>
              : <Link href={`${base}/settings`} className="text-sm text-[#9aa79e] underline">Set your exam date</Link>}
          </div>
        </div>
        {d.next_action && (
          <Link href={link(d.next_action.link)} className="mt-8 block border border-[#77a68b] px-5 py-4 hover:bg-[#19211c]">
            <div className="font-mono text-[11px] uppercase tracking-wider text-[#77a68b]">Do this next</div>
            <div className="mt-1 text-lg">{d.next_action.text}</div>
          </Link>
        )}
        <div className="mt-10 grid gap-10 lg:grid-cols-3">
          <section className="lg:col-span-2">
            <h2 className="h4 mb-4">Priority by unit</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {d.groups.map((g) => (
                <div key={g.unit} className="border border-[#2c3831] bg-[#19211c] p-4">
                  <div className="font-mono text-[10.5px] uppercase tracking-wider text-[#9aa79e]">{g.unit.split(" — ")[0]}</div>
                  <div className="text-[13px] text-[#9aa79e]">{g.unit.split(" — ")[1]}</div>
                  <ul className="mt-3 space-y-2">
                    {g.topics.map((t) => (
                      <li key={t.key}><Link href={`${base}/topics/${t.key}`} className="flex items-center justify-between gap-2 text-sm hover:underline"><span>{t.label}</span><span className="num text-[#c4a66d]">{t.score.toFixed(0)}</span></Link>
                        <div className="mt-1 h-1 bg-[#26312b]"><div className="h-full bg-[#77a68b]" style={{ width: `${t.mastery * 100}%` }} /></div></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[12px] text-[#87948b]">Gold numbers are Signal Scores; green bars are your measured mastery.</p>
          </section>
          <aside className="space-y-8">
            <div><h2 className="h4 mb-3">Not yet covered</h2><ul className="space-y-1 text-sm text-[#9aa79e]">{d.uncovered.slice(0, 8).map((u) => <li key={u.key}>· {u.label}</li>)}</ul></div>
            <div className="border border-[#2c3831] p-4"><div className="num text-3xl">{d.flashcards_due}</div><div className="text-sm text-[#9aa79e]">flashcards due</div></div>
            <p className="border-l-2 border-[#c4a66d] pl-3 text-sm text-[#9aa79e]">{d.wellbeing}</p>
          </aside>
        </div>
        <div className="mt-12 grid gap-10 lg:grid-cols-3">
          <WarList title="Essential definitions" items={d.essential_definitions.map((x) => ({ id: x.id, text: x.text, meta: x.topic }))} />
          <WarList title="Long answers to rehearse" items={d.long_answers.map((x) => ({ id: x.id, text: x.text, meta: `${x.marks}m · ${x.paper}` }))} />
          <WarList title="Derivations and applications" items={d.formula_questions.map((x) => ({ id: x.id, text: x.text, meta: x.topic }))} />
        </div>
        {d.emergency_plan.length > 0 && (
          <section className="mt-12"><h2 className="h4 mb-3">Emergency sequence</h2>
            <ol className="grid gap-2 sm:grid-cols-2">{d.emergency_plan.map((e, i) => <li key={i} className="border border-[#2c3831] p-3 text-sm"><span className="num mr-2 text-[#77a68b]">{e.minutes}m</span>{e.label}<div className="text-[12px] text-[#9aa79e]">{e.focus}</div></li>)}</ol>
          </section>
        )}
        <p className="mt-12 text-[12px] text-[#87948b]">Built from analysis v{analysis.data?.analysis.version ?? "—"}. Priorities reflect past papers, not a forecast of this one.</p>
      </div>
    </div>
  );
}

function WarList({ title, items }: { title: string; items: { id: string; text: string; meta: string }[] }) {
  const { base } = useWorkspace();
  return (
    <section>
      <h2 className="h4 mb-3">{title}</h2>
      <ul className="space-y-3">{items.slice(0, 8).map((x) => <li key={x.id} className="border-b border-[#2c3831] pb-2 text-[13.5px]"><Link href={`${base}/fingerprints?q=${x.id}`} className="hover:underline">{x.text}</Link><div className="font-mono text-[10.5px] text-[#87948b]">{x.meta}</div></li>)}</ul>
    </section>
  );
}
