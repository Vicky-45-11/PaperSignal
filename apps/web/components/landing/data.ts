"use client";
import { withBase } from "@/lib/static-demo";
import { useQuery } from "@tanstack/react-query";

export type SnapTopic = {
  key: string; label: string; unit: string; unit_position: number; hours: number; keywords: string[];
  score: { score: number; rank: number; evidence_strength: string; evidence_text: string; notes: string[]; components: Record<string, { value: number | null; contribution: number; effective_weight: number }> };
  stats: { papers_analysed: number; papers_with: number; appearances: number; recurrence_rate: number; marks_share: number; recent_rate: number; last_seen: string; consistency: number };
};
export type SnapQuestion = { id: string; paper_id: string; year: number; month_index: number; text: string; marks: number | null; topic: string | null; intent: string | null; family: string | null; section: string; number: string; alternative: string | null; sub_label: string | null; group_key: string | null };
export type Snapshot = {
  notice: string; subject: { name: string; code: string; institution: string };
  analysis: { version: number; engine_version: string; embedding_provider: string; papers: number; questions: number };
  topics: SnapTopic[]; relationships: { source: string; target: string; kind: string; verified: boolean }[];
  papers: { id: string; label: string; year: number; month_index: number }[]; questions: SnapQuestion[];
  backtest: { targets: number; min_train: number; summary: Record<string, Record<string, Record<string, { mean: number; std: number }>>> };
  drift: { changes: { kind: string; source: string; label: string; detail: string }[] };
};

export function useSnapshot() {
  return useQuery({ queryKey: ["snapshot"], queryFn: async () => (await fetch(withBase("/demo-snapshot.json"))).json() as Promise<Snapshot>, staleTime: Infinity });
}

/** Marks a topic contributed to each paper (either-or alternatives counted once per topic per paper). */
export function topicMarksByPaper(s: Snapshot) {
  const m: Record<string, Record<string, number>> = {};
  for (const q of s.questions) {
    if (!q.topic) continue;
    ((m[q.topic] ??= {})[q.paper_id] ??= 0);
    m[q.topic][q.paper_id] += q.marks ?? 0;
  }
  return m;
}

/** Greedy selection by score per hour, then marks coverage on each past paper. Mirrors the server optimiser's greedy pass, simplified. */
export function greedyPlan(s: Snapshot, hours: number) {
  const ranked = [...s.topics].filter((t) => !t.score.notes.some((n) => n.includes("Not in the latest"))).sort((a, b) => b.score.score / b.hours - a.score.score / a.hours);
  const chosen: SnapTopic[] = [];
  let used = 0;
  for (const t of ranked) if (used + t.hours <= hours) { chosen.push(t); used += t.hours; }
  const keys = new Set(chosen.map((t) => t.key));
  const per = s.papers.map((p) => {
    const qs = s.questions.filter((q) => q.paper_id === p.id && q.marks);
    // answerable marks: either-or groups count once at the best option
    const groups: Record<string, { marks: number; ok: boolean }> = {};
    let total = 0, got = 0;
    for (const q of qs) {
      const g = q.group_key ?? q.id;
      const ok = !!q.topic && keys.has(q.topic);
      if (!groups[g]) groups[g] = { marks: q.marks ?? 0, ok };
      else groups[g].ok ||= ok;
    }
    for (const g of Object.values(groups)) { total += g.marks; if (g.ok) got += g.marks; }
    return total ? got / total : 0;
  });
  return { chosen, used, coverage: per.reduce((a, b) => a + b, 0) / Math.max(1, per.length) };
}
