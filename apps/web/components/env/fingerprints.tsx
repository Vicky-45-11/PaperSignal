"use client";
import type { Fingerprint, QuestionRow } from "@papersignal/contracts";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, ErrorState, Input, PageHeader, Panel, Section, Skeleton, SkeletonBlock } from "@/components/ui";
import { useQuestions } from "@/hooks/data";
import { api, pct } from "@/lib/api";
import { INTENT_LABEL } from "@/lib/labels";
import { useWorkspace } from "@/lib/subject-context";
import { NoSubject } from "./common";

type Compare = { a: { text: string; spans: { text: string; shared: boolean }[] }; b: { text: string; spans: { text: string; shared: boolean }[] }; shared_terms: string[]; similarity: number; same_intent: boolean; note: string };

export default function Fingerprints() {
  const { subjectId, base } = useWorkspace();
  const sp = useSearchParams();
  const router = useRouter();
  const selected = sp.get("q");
  const [search, setSearch] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setDebounced(search), 300); return () => clearTimeout(t); }, [search]);
  const list = useQuestions({ q: debounced || undefined });
  const fp = useQuery({ queryKey: ["fp", selected], queryFn: () => api<Fingerprint>(`/questions/${selected}/fingerprint`), enabled: !!selected });
  const [cmp, setCmp] = React.useState<string | null>(null);
  const [lastSel, setLastSel] = React.useState(selected);
  if (selected !== lastSel) { setLastSel(selected); setCmp(null); }
  React.useEffect(() => { if (!selected && list.data?.[0]) router.replace(`${base}/fingerprints?q=${list.data[0].id}`, { scroll: false }); }, [selected, list.data, base, router]);
  if (!subjectId) return <NoSubject />;
  const pick = (id: string) => router.replace(`${base}/fingerprints?q=${id}`, { scroll: false });

  return (
    <>
      <PageHeader kicker="The Observatory" title="Question fingerprints">
        Every question has a fingerprint: the concept it tests, what it asks you to do, how deep an answer it expects, and every earlier way it has been asked.
      </PageHeader>
      <div className="grid gap-8 lg:grid-cols-[minmax(280px,380px)_1fr]">
        <div>
          <label htmlFor="fp-search" className="sr-only">Search questions</label>
          <Input id="fp-search" placeholder="Search by meaning, e.g. “why do deep nets stop learning”" value={search} onChange={(e) => setSearch(e.target.value)} />
          <p className="mt-1.5 text-[11.5px] text-faint">Hybrid search: keyword (BM25) and latent text similarity, fused by rank.</p>
          <ul className="mt-3 max-h-[70vh] overflow-y-auto border-y border-line" aria-label="Questions">
            {list.isLoading && <li className="p-3"><Skeleton className="h-24 w-full" /></li>}
            {(list.data ?? []).slice(0, 120).map((x) => (
              <li key={x.id}>
                <button onClick={() => pick(x.id)} aria-current={selected === x.id}
                  className={`block w-full border-b border-line px-2.5 py-2 text-left text-[13px] ${selected === x.id ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
                  {x.text}
                  <span className="mt-0.5 block font-mono text-[10.5px] text-muted">{x.paper_label} · Q{x.number} · {x.marks ?? "?"}m · {x.topic_label ?? "unmapped"}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          {!selected ? (
            <Panel className="grid min-h-[300px] place-items-center text-center text-muted"><p>Choose a question to see its fingerprint.</p></Panel>
          ) : fp.isLoading ? <SkeletonBlock rows={6} /> : fp.error ? <ErrorState error={fp.error} /> : fp.data && (
            <FingerprintView f={fp.data} onCompare={setCmp} compareWith={cmp} />
          )}
        </div>
      </div>
    </>
  );
}

function FingerprintView({ f, onCompare, compareWith }: { f: Fingerprint; onCompare: (id: string | null) => void; compareWith: string | null }) {
  const { base } = useWorkspace();
  const q = f.question;
  const cmp = useQuery({ queryKey: ["cmp", q.id, compareWith], queryFn: () => api<Compare>(`/questions/compare?a=${q.id}&b=${compareWith}`), enabled: !!compareWith });
  const primary = f.assignment_evidence.find((e) => e.primary);
  return (
    <div>
      <blockquote className="font-serif text-[clamp(1.4rem,1.2rem+0.8vw,2rem)] leading-snug">“{q.text}”</blockquote>
      <p className="mt-2 font-mono text-[11.5px] text-muted">
        <Link className="link" href={`${base}/papers/${f.source.paper_id}?q=${q.id}`}>{f.source.paper} · Q{f.source.number} · page {f.source.page}</Link>
      </p>
      <dl className="mt-6 grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4">
        {[
          ["Concept", f.concept ?? "Unmapped"], ["Intent", f.intent ? INTENT_LABEL[f.intent] ?? f.intent : "—"],
          ["Answer depth", f.answer_depth ?? "—"], ["Marks", f.marks ?? "—"],
        ].map(([k, v]) => <div key={k as string} className="bg-surface p-3"><dt className="font-mono text-[10.5px] uppercase tracking-wider text-faint">{k}</dt><dd className="mt-1 text-[15px] capitalize">{v}</dd></div>)}
      </dl>
      <div className="mt-3 flex flex-wrap gap-1.5 text-[12px]">
        {f.command_verbs.map((v) => <Badge key={v}>verb: {v}</Badge>)}
        {primary && <Badge tone="accent">confidence {pct(primary.confidence)}</Badge>}
        {primary?.evidence.keywords?.map((k) => <Badge key={k} tone="gold">keyword: {k}</Badge>)}
      </div>

      <div className="mt-10 grid gap-10 xl:grid-cols-2">
        <Section kicker="Same family" title={`Earlier and later variations (${f.variations.length})`}>
          <VariantList items={f.variations} onCompare={onCompare} active={compareWith} />
        </Section>
        <Section kicker="Nearest neighbours" title="Similar questions elsewhere">
          <VariantList items={f.similar} onCompare={onCompare} active={compareWith} />
        </Section>
      </div>
      <p className="text-[12px] text-faint">{f.similarity_note}</p>

      {compareWith && (
        <Panel className="mt-8">
          <div className="kicker mb-3">Side by side</div>
          {cmp.isLoading ? <SkeletonBlock rows={3} /> : cmp.data && (
            <>
              <div className="grid gap-6 md:grid-cols-2">
                {[cmp.data.a, cmp.data.b].map((s, i) => (
                  <p key={i} className="text-[15px] leading-relaxed">{s.spans.map((p, j) => p.shared ? <mark key={j} className="highlight-concept bg-transparent text-ink">{p.text}</mark> : <span key={j}>{p.text}</span>)}</p>
                ))}
              </div>
              <p className="mt-4 text-sm"><span className="num">similarity {cmp.data.similarity.toFixed(2)}</span> · {cmp.data.same_intent ? "same intent" : "different intent"} · shared: {cmp.data.shared_terms.join(", ") || "none"}</p>
              <p className="mt-1 text-[12px] text-faint">{cmp.data.note}</p>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}

function VariantList({ items, onCompare, active }: { items: (QuestionRow & { similarity?: number })[]; onCompare: (id: string | null) => void; active: string | null }) {
  if (!items.length) return <p className="text-sm text-muted">None found.</p>;
  return (
    <ol className="relative space-y-3 border-l border-line pl-4">
      {[...items].sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || a.month_index - b.month_index).map((v) => (
        <li key={v.id} className="relative text-[13.5px]">
          <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full border border-line-strong bg-bg" aria-hidden />
          <span className="font-mono text-[11px] text-muted">{v.paper_label} · {v.marks ?? "?"}m{v.similarity != null ? ` · sim ${v.similarity.toFixed(2)}` : ""}</span>
          <p>{v.text}</p>
          <button className="link text-[12px] text-muted" onClick={() => onCompare(active === v.id ? null : v.id)}>{active === v.id ? "Hide comparison" : "Compare"}</button>
        </li>
      ))}
    </ol>
  );
}
