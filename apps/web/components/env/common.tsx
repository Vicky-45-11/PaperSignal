"use client";
import Link from "next/link";
import type { Analysis } from "@papersignal/contracts";
import * as React from "react";
import { Empty, ErrorState, LinkButton, Notice, SkeletonBlock } from "@/components/ui";
import { useAnalysis } from "@/hooks/data";
import { ApiError } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";

export function NoSubject() {
  return (
    <Empty title="No subject yet" action={<LinkButton href="/app/subjects" variant="primary">Create a subject</LinkButton>}>
      Create a subject, add its syllabus and upload past papers. Or explore the <Link className="link" href="/demo">public demo</Link> first.
    </Empty>
  );
}

/** Loads the latest analysis and handles the empty / error states every analytical page shares. */
export function WithAnalysis({ children }: { children: (a: Analysis) => React.ReactNode }) {
  const { subjectId, base } = useWorkspace();
  const q = useAnalysis();
  if (!subjectId) return <NoSubject />;
  if (q.isLoading) return <SkeletonBlock rows={6} />;
  if (q.error) {
    if (q.error instanceof ApiError && q.error.status === 409) {
      return (
        <Empty title="No analysis yet" action={<LinkButton href={`${base}/upload`} variant="primary">Upload past papers</LinkButton>}>
          The analysis runs automatically once papers finish processing. Upload at least two papers for patterns; four or more for backtesting.
        </Empty>
      );
    }
    return <ErrorState error={q.error} retry={() => q.refetch()} />;
  }
  return <>{children(q.data!)}</>;
}

export function DemoReadOnly({ what }: { what: string }) {
  return (
    <Notice tone="demo" title="Available in your own workspace">
      {what} saves your own data, so it is switched off in the public demo. <Link className="link" href="/signup">Create a free workspace</Link> to use it with your papers.
    </Notice>
  );
}

export function AnalysisMeta({ a }: { a: Analysis }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-wider text-faint">
      Analysis v{a.analysis.version} · {a.analysis.papers} papers · {a.analysis.questions} questions · {a.analysis.engine_version} · embeddings {a.analysis.embedding_provider}
      {a.analysis.current_syllabus ? ` · syllabus ${a.analysis.current_syllabus}` : ""}
    </p>
  );
}

export const HEURISTIC_NOTE = "The Signal Score is an explainable study-priority heuristic built from historical evidence. It is not the probability that a topic will appear.";
