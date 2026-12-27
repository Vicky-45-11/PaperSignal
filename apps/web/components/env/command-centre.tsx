"use client";
import type { Analysis } from "@papersignal/contracts";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Badge, EvidenceBadge, LinkButton, Notice, PageHeader, Panel, Section, SkeletonBlock, Stat } from "@/components/ui";
import { HBars, Ring, UNIT_COLOR } from "@/components/viz";
import { useAnalysis, useLink, useSubject } from "@/hooks/data";
import { api, pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { AnalysisMeta, HEURISTIC_NOTE, NoSubject, WithAnalysis } from "./common";

type Dash = {
  subjects: {
    subject: { id: string; name: string; exam_date: string | null };
    days_remaining: number | null; analysis: { version: number; papers: number; questions: number; created_at: string } | null;
    today: { id: string; objective: string; minutes: number; kind: string; status: string; topic_key: string | null }[];
    plan: { id: string; name: string } | null; flashcards_due: number;
    topics: { key: string; label: string; score: number | null; mastery: number; unit: number | null }[];
    practice: { at: string; score: number | null; max: number | null }[];
    readiness: { value: number | null; components: Record<string, { value: number | null; weight: number; explanation: string }>; note?: string };
    next_action: { text: string; link: string } | null; historical_coverage_mastered: number | null;
  }[];
  user: { display_name: string | null };
};

export default function CommandCentre() {
  const { demo, subjectId } = useWorkspace();
  if (!subjectId && !demo) return <><PageHeader kicker="Command Centre" title="Welcome to PaperSignal" /><NoSubject /></>;
  return demo ? <DemoCentre /> : <UserCentre />;
}

function TopPriorities({ a, n = 8 }: { a: Analysis; n?: number }) {
  const { base } = useWorkspace();
  const top = [...a.topics].sort((x, y) => (y.score?.score ?? 0) - (x.score?.score ?? 0)).slice(0, n);
  return (
    <ol className="divide-y divide-line border-y border-line">
      {top.map((t, i) => (
        <li key={t.key}>
          <Link href={`${base}/topics/${t.key}`} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 py-2.5 hover:bg-surface-2">
            <span className="num text-sm text-faint">{String(i + 1).padStart(2, "0")}</span>
            <span className="min-w-0">
              <span className="block truncate text-[14.5px]">{t.label}</span>
              <span className="flex items-center gap-2 text-[11.5px] text-muted"><span className="h-2 w-2 rounded-[2px]" style={{ background: UNIT_COLOR(t.unit_position) }} />{t.unit?.split(" — ")[0]} · {t.score?.evidence_text}</span>
            </span>
            <span className="num text-lg">{t.score?.score?.toFixed(0)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function DemoCentre() {
  const subject = useSubject();
  const { base } = useWorkspace();
  return (
    <WithAnalysis>
      {(a) => {
        const bt = a.backtest && "summary" in a.backtest ? a.backtest : null;
        const sig = bt?.summary?.signal_score?.["8"]; const freq = bt?.summary?.historical_frequency?.["8"]; const uni = bt?.summary?.uniform_random?.["8"];
        const changes = a.drift?.changes?.filter((c) => c.source === "official") ?? [];
        return (
          <>
            <PageHeader kicker="Command Centre · demo" title={subject.data?.name ?? "Demo subject"}
              actions={<><LinkButton href={`${base}/observatory`} variant="primary">Open the Observatory</LinkButton><LinkButton href={`${base}/exam-replay`}>Replay a past exam</LinkButton></>}>
              {subject.data?.institution}. Sixteen synthetic papers, processed end to end by the same pipeline you would use: extraction, OCR for the scanned paper, segmentation, topic mapping and scoring.
            </PageHeader>
            <div className="grid gap-10 xl:grid-cols-[1.4fr_1fr]">
              <div>
                <Section kicker="Topic priority" title="Where the past papers put their weight" aside={<Link className="link text-sm" href={`${base}/evidence`}>See the evidence</Link>}>
                  <TopPriorities a={a} />
                  <p className="mt-3 text-[12.5px] text-muted">{HEURISTIC_NOTE}</p>
                </Section>
              </div>
              <div className="space-y-8">
                <Panel>
                  <div className="kicker mb-3">Signal Readiness</div>
                  <div className="flex items-center gap-5">
                    <Ring value={0} label="Signal Readiness" sub="no activity" size={104} />
                    <p className="text-sm text-muted">Readiness is built only from what a student actually does: mastery from flashcards and mock exams, plan completion and recent practice. The demo has no student activity, so it reads zero rather than inventing progress.</p>
                  </div>
                </Panel>
                {sig && freq && uni && (
                  <Panel>
                    <div className="kicker mb-1">Backtest · top 8 topics</div>
                    <p className="mb-4 text-sm text-muted">Ranked using only earlier papers, then checked against the paper that followed. {bt?.targets} held-out papers.</p>
                    <HBars format={(v) => pct(v)} max={1} items={[
                      { key: "s", label: "Signal Score", value: sig.marks_coverage.mean },
                      { key: "f", label: "Historical frequency", value: freq.marks_coverage.mean, color: "var(--chart-6)" },
                      { key: "u", label: "Uniform random", value: uni.marks_coverage.mean, color: "var(--chart-6)" },
                    ]} />
                    <p className="mt-3 text-[12px] text-faint">Mean marks coverage of the next paper. Measured on synthetic data; it says how the method behaved on this history, not what a future paper will contain.</p>
                  </Panel>
                )}
                {changes.length > 0 && (
                  <Panel>
                    <div className="kicker mb-3">Syllabus drift</div>
                    <ul className="space-y-2 text-sm">
                      {changes.map((c, i) => <li key={i} className="flex gap-2"><Badge tone={c.kind === "topic_removed" ? "danger" : "accent"}>{c.kind === "topic_removed" ? "Removed" : "Added"}</Badge><span>{c.label}. <span className="text-muted">{c.detail}</span></span></li>)}
                    </ul>
                  </Panel>
                )}
              </div>
            </div>
            <div className="mt-8"><AnalysisMeta a={a} /></div>
          </>
        );
      }}
    </WithAnalysis>
  );
}

function UserCentre() {
  const { subjectId, base } = useWorkspace();
  const link = useLink();
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dash>("/dashboard") });
  const analysis = useAnalysis();
  if (dash.isLoading) return <SkeletonBlock rows={8} />;
  const s = dash.data?.subjects.find((x) => x.subject.id === subjectId) ?? dash.data?.subjects[0];
  if (!s) return <><PageHeader kicker="Command Centre" title="Welcome" /><NoSubject /></>;
  const name = dash.data?.user.display_name;
  const r = s.readiness;
  const doneToday = s.today.filter((t) => t.status === "done").length;
  return (
    <>
      <PageHeader kicker="Command Centre" title={name ? `Good to see you, ${name.split(" ")[0]}.` : s.subject.name}
        actions={s.days_remaining != null ? <div className="text-right"><div className="num text-4xl leading-none">{Math.max(0, Math.ceil(s.days_remaining))}</div><div className="font-mono text-[11px] uppercase tracking-wider text-muted">days to exam</div></div> : <LinkButton href={`${base}/settings`} size="sm">Set exam date</LinkButton>}>
        {s.subject.name}{s.analysis ? ` · analysis v${s.analysis.version} from ${s.analysis.papers} papers` : " · no analysis yet"}
      </PageHeader>

      {s.next_action && (
        <Link href={link(s.next_action.link)} className="group mb-10 flex items-center justify-between gap-6 border border-line-strong bg-surface px-5 py-4 hover:bg-ink hover:text-bg">
          <div><div className="kicker mb-1 group-hover:text-bg">Recommended next</div><div className="text-lg">{s.next_action.text}</div></div>
          <span className="font-mono text-sm">Start →</span>
        </Link>
      )}

      <div className="grid gap-10 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-10">
          <Section kicker="Today" title={s.plan ? `Today's objectives · ${doneToday}/${s.today.length} done` : "No active plan"} aside={s.plan && <Link className="link text-sm" href={`${base}/study-plan`}>Open plan</Link>}>
            {s.today.length ? (
              <ul className="divide-y divide-line border-y border-line">
                {s.today.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className={t.status === "done" ? "text-muted line-through" : ""}>{t.objective}</span>
                    <span className="flex shrink-0 items-center gap-2"><Badge>{t.kind}</Badge><span className="num text-muted">{t.minutes}m</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">{s.analysis ? <>Build a plan in the <Link className="link" href={`${base}/strategy`}>Strategy Room</Link>.</> : "Upload papers first; plans are built from your analysis."}</p>}
          </Section>
          <Section kicker="Priorities" title="Topics to focus on">
            {analysis.data ? <TopPriorities a={analysis.data} n={6} /> : <p className="text-sm text-muted">Priorities appear after the first analysis.</p>}
          </Section>
        </div>
        <div className="space-y-8">
          <Panel>
            <div className="kicker mb-3">Signal Readiness</div>
            <div className="flex items-start gap-5">
              <Ring value={r.value ?? 0} label="Signal Readiness" sub={r.value == null ? "not enough data" : "readiness"} size={110} />
              <dl className="flex-1 space-y-2 text-[13px]">
                {Object.entries(r.components).map(([k, c]) => (
                  <div key={k}><dt className="flex justify-between"><span>{k.replace(/_/g, " ")}</span><span className="num">{c.value == null ? "—" : pct(c.value)}</span></dt><dd className="text-[11.5px] text-faint">{c.explanation}</dd></div>
                ))}
              </dl>
            </div>
            <p className="mt-3 text-[12px] text-faint">Built from your reviews, practice and plan completion. It is not a predicted exam score.</p>
          </Panel>
          <div className="grid grid-cols-2 gap-5">
            <Stat label="Flashcards due" value={s.flashcards_due} hint={<Link className="link" href={`${base}/flashcards`}>Review</Link>} />
            <Stat label="Mock attempts" value={s.practice.length} hint={s.practice.length ? `Last ${pct((s.practice.at(-1)!.score ?? 0) / (s.practice.at(-1)!.max || 1))}` : "None yet"} />
            <Stat label="Coverage of mastered topics" value={pct(s.historical_coverage_mastered)} hint="Of historical marks" />
            <Stat label="Papers analysed" value={s.analysis?.papers ?? 0} />
          </div>
          {s.topics.length > 0 && (
            <Panel>
              <div className="kicker mb-3">Mastery map</div>
              <div className="grid grid-cols-6 gap-[2px]">
                {s.topics.map((t) => (
                  <Link key={t.key} href={`${base}/topics/${t.key}`} title={`${t.label}: mastery ${pct(t.mastery)}`} className="aspect-square rounded-[2px] border border-line" style={{ background: `var(--heat-${Math.min(4, Math.round(t.mastery * 4))})` }}>
                    <span className="sr-only">{t.label} mastery {pct(t.mastery)}</span>
                  </Link>
                ))}
              </div>
              <p className="mt-2 text-[11.5px] text-faint">Ordered by Signal Score. Darker means higher measured mastery.</p>
            </Panel>
          )}
          {analysis.data?.analysis.warnings?.length ? <Notice tone="warn" title="Analysis notes">{analysis.data.analysis.warnings.join(" ")}</Notice> : null}
        </div>
      </div>
      <div className="mt-8">{analysis.data && <><EvidenceBadge strength={analysis.data.topics[0]?.score?.evidence_strength} /> <AnalysisMeta a={analysis.data} /></>}</div>
    </>
  );
}
