"use client";
import type { TopicDetail } from "@papersignal/contracts";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import * as React from "react";
import { Badge, ErrorState, EvidenceBadge, LinkButton, Notice, PageHeader, Panel, Section, SkeletonBlock, Stat } from "@/components/ui";
import { PaperStrip, ScoreBreakdown, UNIT_COLOR } from "@/components/viz";
import { api, pct } from "@/lib/api";
import { INTENT_LABEL } from "@/lib/labels";
import { useWorkspace } from "@/lib/subject-context";
import { HEURISTIC_NOTE } from "./common";

export default function TopicPage() {
  const { topicId } = useParams<{ topicId: string }>();
  const { subjectId, base } = useWorkspace();
  const q = useQuery({ queryKey: ["topic", subjectId, topicId], queryFn: () => api<TopicDetail>(`/subjects/${subjectId}/topics/${topicId}`), enabled: !!subjectId });
  const [family, setFamily] = React.useState<string | null>(null);
  if (q.isLoading) return <SkeletonBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const { topic: t, questions, families, relationships, drift } = q.data!;
  const s = t.stats;
  const shown = family ? questions.filter((x) => families.find((f) => f.key === family)?.members.includes(x.id)) : questions;
  const prereqs = relationships.filter((r) => r.direction === "in");
  const leadsTo = relationships.filter((r) => r.direction === "out");

  return (
    <>
      <PageHeader kicker={t.unit ?? "Topic"} title={t.label}
        actions={<div className="text-right"><div className="num text-5xl leading-none">{t.score.score.toFixed(0)}</div><div className="font-mono text-[11px] uppercase tracking-wider text-muted">Signal Score · rank {t.score.rank}</div></div>}>
        <span className="flex flex-wrap items-center gap-2">
          <EvidenceBadge strength={t.score.evidence_strength} /> <span>{t.score.evidence_text}</span>
          {t.source === "cluster" && <Badge tone="warn">Discovered from questions, no syllabus match</Badge>}
        </span>
      </PageHeader>

      <div className="grid gap-10 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-10">
          <Section kicker="Why this score" title="Every point, accounted for">
            <ScoreBreakdown score={t.score} />
            {t.score.notes.map((n) => <p key={n} className="mt-2 text-[12.5px] text-muted">{n}</p>)}
            <p className="mt-2 text-[12.5px] text-muted">{HEURISTIC_NOTE}</p>
          </Section>

          <Section kicker="History" title="Marks in each paper">
            {s.timeline && <PaperStrip timeline={s.timeline} height={64} />}
            <div className="mt-1 flex justify-between font-mono text-[10px] text-faint"><span>{s.timeline?.[0]?.label}</span><span>{s.timeline?.at(-1)?.label}</span></div>
          </Section>

          <Section kicker="Evidence" title={`${questions.length} questions`} aside={family && <button className="link text-sm" onClick={() => setFamily(null)}>Show all</button>}>
            {families.length > 1 && (
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Question families">
                {families.map((f) => (
                  <button key={f.key} onClick={() => setFamily(family === f.key ? null : f.key)} aria-pressed={family === f.key}
                    className={`max-w-[320px] truncate border px-2.5 py-1 text-left text-[12.5px] ${family === f.key ? "border-accent bg-accent-soft" : "border-line hover:border-line-strong"}`}>
                    <span className="num mr-1.5 text-muted">{f.members.length}×</span>{f.label}
                  </button>
                ))}
              </div>
            )}
            <ul className="divide-y divide-line border-y border-line">
              {shown.map((x) => (
                <li key={x.id} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[110px_1fr_auto]">
                  <span className="font-mono text-[11.5px] text-muted">{x.paper_label}<br />Q{x.number}{x.alternative ? `(${x.alternative})` : ""}{x.sub_label ? ` ${x.sub_label}` : ""} · p.{x.page_number}</span>
                  <span className="text-[14px] leading-snug">{x.text}
                    <span className="mt-1 flex flex-wrap gap-1.5">{x.intent && <Badge>{INTENT_LABEL[x.intent] ?? x.intent}</Badge>}{x.topics.length > 1 && <Badge tone="gold">shared with {x.topics.filter((y) => y.key !== t.key).map((y) => y.label).join(", ")}</Badge>}</span>
                  </span>
                  <span className="flex items-start gap-3 sm:flex-col sm:items-end">
                    <span className="num text-sm">{x.marks ?? "—"} m</span>
                    <Link className="link text-[12px] text-muted" href={`${base}/fingerprints?q=${x.id}`}>Fingerprint</Link>
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <aside className="space-y-8">
          <div className="grid grid-cols-2 gap-5">
            <Stat label="Appeared in" value={`${s.papers_with}/${s.papers_analysed}`} hint="papers" />
            <Stat label="Marks share" value={pct(s.marks_share, 1)} hint={`${s.marks_total} marks total`} />
            <Stat label="Recent" value={pct(s.recent_rate)} hint={`last ${s.recent_window} papers`} />
            <Stat label="Last seen" value={<span className="text-lg">{s.last_seen ?? "never"}</span>} />
            <Stat label="Avg. marks" value={s.marks_per_appearance?.toFixed(1)} hint="per appearance" />
            <Stat label="Wording variety" value={s.wording_diversity == null ? "—" : pct(s.wording_diversity)} hint="1 = always new wording" />
          </div>
          {t.mastery != null && <Panel><div className="kicker mb-1">Your mastery</div><div className="num text-3xl">{pct(t.mastery)}</div></Panel>}
          <Panel>
            <div className="kicker mb-2">Intents asked</div>
            <ul className="space-y-1 text-sm">{Object.entries(s.intents ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between"><span>{INTENT_LABEL[k] ?? k}</span><span className="num text-muted">{v}</span></li>)}</ul>
          </Panel>
          {(prereqs.length > 0 || leadsTo.length > 0) && (
            <Panel>
              <div className="kicker mb-2">Connections</div>
              {prereqs.length > 0 && <><div className="text-[12px] text-muted">Learn first</div><ul className="mb-3">{prereqs.map((r) => <li key={r.other}><Link className="text-sm hover:underline" href={`${base}/topics/${r.other}`}>{r.other_label}</Link> {!r.verified && <Badge tone="warn">inferred</Badge>}</li>)}</ul></>}
              {leadsTo.length > 0 && <><div className="text-[12px] text-muted">Leads to / related</div><ul>{leadsTo.map((r) => <li key={r.other + r.kind}><Link className="text-sm hover:underline" href={`${base}/topics/${r.other}`}>{r.other_label}</Link> <span className="text-[11px] text-faint">{r.kind.replace("_", " ")}</span> {!r.verified && <Badge tone="warn">inferred</Badge>}</li>)}</ul></>}
              <LinkButton href={`${base}/atlas?focus=${t.key}`} size="sm" variant="quiet" className="mt-3">Open in the Atlas</LinkButton>
            </Panel>
          )}
          {drift.length > 0 && <Notice tone="warn" title="Syllabus drift">{drift.map((d) => d.detail).join(" ")}</Notice>}
          <Panel>
            <div className="kicker mb-2">Syllabus keywords</div>
            <div className="flex flex-wrap gap-1.5">{t.keywords.map((k) => <span key={k} className="border border-line px-1.5 py-0.5 text-[12px]">{k}</span>)}</div>
            {t.hours != null && <p className="mt-2 text-[12px] text-muted">{t.hours} teaching hours in the syllabus.</p>}
            <span className="mt-2 block h-1" style={{ background: UNIT_COLOR(t.unit_position) }} aria-hidden />
          </Panel>
        </aside>
      </div>
    </>
  );
}
