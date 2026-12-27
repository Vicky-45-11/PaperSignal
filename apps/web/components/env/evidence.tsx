"use client";
import type { QuestionRow, SignalScore } from "@papersignal/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, Button, Dialog, ErrorState, Field, Input, Notice, PageHeader, Panel, Section, Select, SkeletonBlock, Tabs, TabPanel, Textarea } from "@/components/ui";
import { ScoreBreakdown } from "@/components/viz";
import { api, ApiError, pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { HEURISTIC_NOTE, NoSubject } from "./common";

type Ev = { topic: string; weight: number; confidence: number; primary: boolean; method: string; evidence: { keywords?: string[]; similarity?: number; keyword_score?: number; combined?: number } };
type Ledger = {
  analysis: { id: string; version: number; engine_version: string; embedding_provider: string; created_at: string; params: Record<string, unknown> };
  rows: (QuestionRow & { evidence: Ev[] })[];
  topic_scores: { key: string; label: string; score: SignalScore }[];
  corrections: { id: string; question_id: string; from_topic: string | null; to_topic: string; note: string | null; created_at: string; status?: string }[];
};
type Versions = { id: string; version: number; created_at: string; papers: number; questions: number; engine_version: string }[];

export default function EvidenceLedger() {
  const { subjectId, demo, base } = useWorkspace();
  const sp = useSearchParams();
  const [topic, setTopic] = React.useState(sp.get("topic") ?? "");
  const [search, setSearch] = React.useState("");
  const [lowOnly, setLowOnly] = React.useState(false);
  const [challenge, setChallenge] = React.useState<Ledger["rows"][number] | null>(null);
  const q = useQuery({ queryKey: ["evidence", subjectId], queryFn: () => api<Ledger>(`/subjects/${subjectId}/evidence`), enabled: !!subjectId });
  const versions = useQuery({ queryKey: ["analyses", subjectId], queryFn: () => api<Versions>(`/subjects/${subjectId}/analyses`), enabled: !!subjectId });
  if (!subjectId) return <NoSubject />;
  if (q.isLoading) return <SkeletonBlock rows={10} />;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data!;
  const labels = Object.fromEntries(d.topic_scores.map((t) => [t.key, t.label]));
  const s = search.trim().toLowerCase();
  const rows = d.rows.filter((r) => (!topic || r.topics.some((t) => t.key === topic)) && (!s || r.text.toLowerCase().includes(s)) && (!lowOnly || (r.evidence[0]?.confidence ?? 0) < 0.6 || !r.topic));
  const shown = rows.slice(0, 200);
  const selected = d.topic_scores.find((t) => t.key === topic);

  return (
    <>
      <PageHeader kicker="The Evidence Ledger" title="Every claim, traceable to a question">
        Each row is one extracted question with the evidence behind its topic assignment: matched syllabus keywords, text similarity and the method used. Analysis v{d.analysis.version}, engine {d.analysis.engine_version}, embeddings {d.analysis.embedding_provider}.
      </PageHeader>

      <Tabs tabs={[{ value: "questions", label: "Question evidence" }, { value: "scores", label: "Score derivations" }, { value: "history", label: "Versions & corrections" }]}>
        <TabPanel value="questions" >
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <label className="text-[12px]"><span className="mb-1 block font-mono uppercase tracking-wider text-faint">Topic</span>
              <Select value={topic} onChange={(e) => setTopic(e.target.value)} className="h-9 w-[260px] text-[13px]">
                <option value="">All topics</option>
                {d.topic_scores.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </Select>
            </label>
            <label className="text-[12px]"><span className="mb-1 block font-mono uppercase tracking-wider text-faint">Search text</span>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. backpropagation" className="h-9 w-[240px] text-[13px]" />
            </label>
            <label className="flex h-9 items-center gap-2 text-[13px]"><input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low confidence or unmapped only</label>
            <span className="ml-auto text-[12.5px] text-muted"><span className="num text-ink">{rows.length}</span> questions{rows.length > 200 && " (first 200 shown)"}</span>
          </div>
          <div className="overflow-x-auto border-y border-line">
            <table className="w-full min-w-[860px] text-[13px]">
              <thead className="bg-surface-2 text-left">
                <tr><th className="px-2.5 py-2 font-medium">Source</th><th className="px-2.5 py-2 font-medium">Question</th><th className="px-2.5 py-2 font-medium">Assigned topic</th><th className="px-2.5 py-2 font-medium">Why</th><th className="px-2.5 py-2 font-medium text-right">Conf.</th><th /></tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const e = r.evidence.find((x) => x.primary) ?? r.evidence[0];
                  return (
                    <tr key={r.id} className="border-t border-line align-top">
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11.5px] text-muted">
                        <Link className="link" href={`${base}/papers/${r.paper_id}?q=${r.id}`}>{r.paper_label}</Link><br />Q{r.number}{r.alternative ? `(${r.alternative})` : ""} · p.{r.page_number} · {r.marks ?? "?"}m
                      </td>
                      <td className="max-w-[380px] px-2.5 py-2">{r.text}</td>
                      <td className="px-2.5 py-2">
                        {r.topics.length ? r.topics.map((t) => (
                          <div key={t.key}><Link className="hover:underline" href={`${base}/topics/${t.key}`}>{t.label}</Link>{!t.primary && <span className="text-[11px] text-faint"> secondary</span>}</div>
                        )) : <Badge tone="warn">unmapped</Badge>}
                      </td>
                      <td className="px-2.5 py-2 text-[12px] text-muted">
                        {e ? <>
                          {e.evidence.keywords?.length ? <>keywords: <span className="text-ink">{e.evidence.keywords.join(", ")}</span><br /></> : null}
                          similarity <span className="num">{e.evidence.similarity?.toFixed(2) ?? "—"}</span> · <span className="font-mono text-[11px]">{e.method}</span>
                        </> : "No topic reached the evidence threshold."}
                      </td>
                      <td className="num px-2.5 py-2 text-right">{e ? pct(e.confidence) : "—"}</td>
                      <td className="px-2.5 py-2">{!demo && <Button size="sm" variant="ghost" onClick={() => setChallenge(r)}>Challenge</Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </TabPanel>

        <TabPanel value="scores" >
          <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
            <ul className="max-h-[70vh] overflow-y-auto border-y border-line">
              {[...d.topic_scores].sort((a, b) => b.score.score - a.score.score).map((t) => (
                <li key={t.key}><button onClick={() => setTopic(t.key)} className={`flex w-full justify-between gap-2 border-b border-line px-2 py-2 text-left text-[13px] ${topic === t.key ? "bg-accent-soft" : "hover:bg-surface-2"}`}><span className="truncate">{t.label}</span><span className="num">{t.score.score.toFixed(1)}</span></button></li>
              ))}
            </ul>
            <div>
              {selected ? (
                <Panel>
                  <h3 className="h3 mb-1">{selected.label}</h3>
                  <p className="mb-4 text-sm text-muted">Score {selected.score.score.toFixed(1)} = sum of the contributions below. {selected.score.evidence_text}</p>
                  <ScoreBreakdown score={selected.score} />
                  <p className="mt-3 text-[12.5px] text-muted">{HEURISTIC_NOTE}</p>
                </Panel>
              ) : <Notice>Select a topic to see exactly how its score is derived.</Notice>}
            </div>
          </div>
        </TabPanel>

        <TabPanel value="history" >
          <div className="grid gap-10 lg:grid-cols-2">
            <Section title="Analysis versions">
              <ul className="divide-y divide-line border-y border-line text-sm">
                {(versions.data ?? []).map((v) => (
                  <li key={v.id} className="flex justify-between py-2"><span>v{v.version} · {new Date(v.created_at).toLocaleString()}</span><span className="num text-muted">{v.papers} papers · {v.questions} q · {v.engine_version}</span></li>
                ))}
              </ul>
              <p className="mt-2 text-[12px] text-faint">Analyses are versioned and reproducible: the same inputs and engine version produce the same result, and reruns with unchanged inputs reuse the cached version.</p>
            </Section>
            <Section title="Your corrections">
              {d.corrections.length ? (
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {d.corrections.map((c) => <li key={c.id} className="py-2">{labels[c.from_topic ?? ""] ?? "Unmapped"} → <b>{labels[c.to_topic] ?? c.to_topic}</b>{c.note && <span className="text-muted"> · {c.note}</span>}<span className="block text-[11px] text-faint">{new Date(c.created_at).toLocaleString()}</span></li>)}
                </ul>
              ) : <p className="text-sm text-muted">No corrections yet. Use “Challenge” on any question to reassign its topic; the next analysis respects it.</p>}
            </Section>
          </div>
        </TabPanel>
      </Tabs>
      {challenge && <ChallengeDialog row={challenge} topics={d.topic_scores} onClose={() => setChallenge(null)} />}
    </>
  );
}

function ChallengeDialog({ row, topics, onClose }: { row: QuestionRow; topics: { key: string; label: string }[]; onClose: () => void }) {
  const { subjectId } = useWorkspace();
  const qc = useQueryClient();
  const [to, setTo] = React.useState(row.topic ?? "");
  const [note, setNote] = React.useState("");
  const m = useMutation({
    mutationFn: () => api(`/subjects/${subjectId}/evidence/challenge`, { method: "POST", json: { question_id: row.id, to_topic_key: to, note: note || null } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["evidence"] }); onClose(); },
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Challenge this assignment" description="Reassign the question to the topic you believe is correct. The analysis reruns with your correction.">
      <p className="mb-4 border-l-2 border-line-strong pl-3 text-sm">{row.text}</p>
      <div className="space-y-4">
        <Field label="Correct topic"><Select value={to} onChange={(e) => setTo(e.target.value)}>{topics.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select></Field>
        <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        {m.error && <p className="text-sm text-danger" role="alert">{m.error instanceof ApiError ? m.error.message : "Could not save."}</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!to || m.isPending} onClick={() => m.mutate()}>Save correction</Button></div>
      </div>
    </Dialog>
  );
}
