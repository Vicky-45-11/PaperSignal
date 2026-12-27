"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, Button, Empty, ErrorState, Field, Input, Notice, PageHeader, Panel, Section, Select, SkeletonBlock, Textarea, cx } from "@/components/ui";
import { IconFlag, IconPause, IconPlay } from "@/components/shell/icons";
import { useAnalysis, useQuestions } from "@/hooks/data";
import { api, ApiError, pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { DemoReadOnly, NoSubject } from "./common";

const err = (e: unknown, f = "Something went wrong.") => (e instanceof ApiError ? e.message : f);

/* ================================================================= Answer Architect */
type Answer = { id: string; prompt: string; marks: number; mode: string; content: string; citations: { id: string; title: string; page: number; excerpt: string }[]; generator: string; notice?: string | null; created_at: string };
type Ref = { id: string; filename: string; passages: number; created_at: string };
const MARK_TEMPLATES: Record<number, string[]> = {
  2: ["Definition", "One key point or example"],
  5: ["Definition", "Explanation", "Example or diagram", "Conclusion"],
  13: ["Introduction", "Definition", "Core explanation", "Diagram", "Advantages / disadvantages", "Applications", "Conclusion"],
  15: ["Introduction", "Background", "Core explanation", "Diagram", "Worked example or case", "Comparison", "Applications", "Conclusion"],
};

export function AnswerStudio() {
  const { subjectId, demo } = useWorkspace();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [qid, setQid] = React.useState<string | null>(sp.get("q"));
  const [prompt, setPrompt] = React.useState("");
  const [marks, setMarks] = React.useState(13);
  const [mode, setMode] = React.useState("exam");
  const [search, setSearch] = React.useState("");
  const questions = useQuestions({ min_marks: 5 });
  const refs = useQuery({ queryKey: ["refs", subjectId], queryFn: () => api<Ref[]>(`/subjects/${subjectId}/references`), enabled: !!subjectId && !demo });
  const drafts = useQuery({ queryKey: ["answers", subjectId], queryFn: () => api<Answer[]>(`/subjects/${subjectId}/answers`), enabled: !!subjectId && !demo });
  const [current, setCurrent] = React.useState<Answer | null>(null);
  const gen = useMutation({
    mutationFn: () => api<Answer>(`/subjects/${subjectId}/answers`, { method: "POST", json: { question_id: qid, prompt: qid ? null : prompt, marks, mode } }),
    onSuccess: (a) => { setCurrent(a); qc.invalidateQueries({ queryKey: ["answers"] }); },
  });
  const upload = useMutation({
    mutationFn: (f: File) => { const fd = new FormData(); fd.append("file", f); return api(`/subjects/${subjectId}/references`, { method: "POST", body: fd }); },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["refs"] }),
  });
  const save = useMutation({ mutationFn: (a: Answer) => api<Answer>(`/answers/${a.id}`, { method: "PUT", json: { content: a.content } }) });
  if (!subjectId) return <NoSubject />;
  const picked = questions.data?.find((q) => q.id === qid);
  const list = (questions.data ?? []).filter((q) => !search || q.text.toLowerCase().includes(search.toLowerCase())).slice(0, 60);
  const tpl = MARK_TEMPLATES[marks] ?? MARK_TEMPLATES[marks <= 3 ? 2 : marks <= 8 ? 5 : marks <= 13 ? 13 : 15];

  return (
    <>
      <PageHeader kicker="The Study Studio" title="Answer Architect">
        Build answers sized to the marks, grounded only in reference material you are allowed to use. Every sentence that comes from a source carries a citation. Without sources, you get a structure to fill in, never invented content.
      </PageHeader>
      <div className="grid gap-10 xl:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Panel className="space-y-4">
            <div className="text-[13px] font-medium">1 · Choose a past question</div>
            <Input placeholder="Filter questions" value={search} onChange={(e) => setSearch(e.target.value)} />
            <ul className="max-h-[260px] overflow-y-auto border-y border-line">
              {list.map((q) => (
                <li key={q.id}><button onClick={() => { setQid(q.id); setMarks(Math.min(20, Math.round(q.marks ?? 13))); }} className={cx("block w-full border-b border-line px-2 py-1.5 text-left text-[12.5px]", qid === q.id ? "bg-accent-soft" : "hover:bg-surface-2")}>{q.text}<span className="block font-mono text-[10.5px] text-muted">{q.paper_label} · {q.marks}m</span></button></li>
              ))}
            </ul>
            <div className="text-[12px] text-muted">or type your own</div>
            <Textarea value={prompt} onChange={(e) => { setPrompt(e.target.value); setQid(null); }} placeholder="e.g. Explain the attention mechanism with a diagram." maxLength={2000} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Marks"><Select value={marks} onChange={(e) => setMarks(+e.target.value)}>{[2, 5, 6, 8, 10, 13, 15, 16].map((m) => <option key={m} value={m}>{m}</option>)}</Select></Field>
              <Field label="Mode"><Select value={mode} onChange={(e) => setMode(e.target.value)}>{[["exam", "Exam-ready"], ["concise", "Concise"], ["detailed", "Detailed"], ["quick_revision", "Quick revision"], ["diagram", "Diagram-led"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            </div>
            {demo ? <DemoReadOnly what="Generating and saving answers" /> : (
              <Button variant="primary" className="w-full" disabled={(!qid && prompt.trim().length < 8) || gen.isPending} onClick={() => gen.mutate()}>{gen.isPending ? "Building answer…" : "Build answer"}</Button>
            )}
            {gen.error && <p className="text-sm text-danger" role="alert">{err(gen.error)}</p>}
          </Panel>
          {!demo && (
            <Panel>
              <div className="text-[13px] font-medium">2 · Reference material</div>
              <p className="mt-1 text-[12.5px] text-muted">Upload lecture notes or textbook chapters you are authorised to use (PDF, DOCX or images). They stay private and are parsed in a sandbox.</p>
              <ul className="mt-3 space-y-1 text-[13px]">{(refs.data ?? []).map((r) => <li key={r.id} className="flex justify-between"><span className="truncate">{r.filename}</span><span className="num text-muted">{r.passages} passages</span></li>)}</ul>
              <label className="mt-3 inline-flex h-9 cursor-pointer items-center border border-line px-3 text-[13px] hover:border-line-strong">
                {upload.isPending ? "Uploading…" : "Add reference file"}
                <input type="file" className="sr-only" accept=".pdf,.docx,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && upload.mutate(e.target.files[0])} />
              </label>
              {upload.error && <p className="mt-2 text-sm text-danger">{err(upload.error)}</p>}
            </Panel>
          )}
        </div>
        <div className="min-w-0">
          {(picked || prompt) && <blockquote className="mb-6 border-l-2 border-line-strong pl-4 font-serif text-2xl leading-snug">{picked?.text ?? prompt}</blockquote>}
          {current ? (
            <div className="grid gap-8 2xl:grid-cols-[1fr_300px]">
              <div>
                {current.notice && <Notice tone="warn" className="mb-4">{current.notice}</Notice>}
                <div className="mb-2 flex items-center justify-between"><Badge>{current.generator}</Badge><Button size="sm" variant="quiet" onClick={() => save.mutate(current)} disabled={save.isPending}>{save.isSuccess ? "Saved" : "Save edits"}</Button></div>
                <Textarea aria-label="Answer draft" className="min-h-[520px] font-[inherit] text-[14.5px] leading-relaxed" value={current.content} onChange={(e) => setCurrent({ ...current, content: e.target.value })} />
              </div>
              <aside>
                <div className="kicker mb-2">Sources cited</div>
                {current.citations.length ? (
                  <ol className="space-y-3 text-[12.5px]">{current.citations.map((c) => <li key={c.id}><b className="font-mono">[{c.id}]</b> {c.title}<p className="mt-0.5 text-muted">“{c.excerpt}…”</p></li>)}</ol>
                ) : <p className="text-[13px] text-muted">No sources were used, so nothing is cited and nothing was generated from outside knowledge.</p>}
              </aside>
            </div>
          ) : (
            <Panel>
              <div className="kicker mb-3">Structure for a {marks}-mark answer</div>
              <ol className="space-y-2">{tpl.map((s, i) => <li key={s} className="flex gap-3 text-[15px]"><span className="num text-faint">{String(i + 1).padStart(2, "0")}</span>{s}</li>)}</ol>
              <p className="mt-4 text-[12.5px] text-muted">Aim for roughly {Math.round(marks * 45)} words. Examiners reward structure, correct terms and a labelled diagram where the question invites one.</p>
            </Panel>
          )}
          {!demo && (drafts.data?.length ?? 0) > 0 && (
            <Section className="mt-10" title="Saved drafts">
              <ul className="divide-y divide-line border-y border-line text-sm">{drafts.data!.map((d) => <li key={d.id}><button className="flex w-full justify-between gap-3 py-2 text-left hover:bg-surface-2" onClick={() => setCurrent(d)}><span className="truncate">{d.prompt}</span><span className="num shrink-0 text-muted">{d.marks}m · {new Date(d.created_at).toLocaleDateString()}</span></button></li>)}</ul>
            </Section>
          )}
        </div>
      </div>
    </>
  );
}

/* ================================================================= Mock exams */
type MockItem = { number: string; section: string; marks: number; type: string; alternatives: { text: string; topic: string; options?: string[]; question_id?: string; source?: string }[] };
type Mock = { id: string; title: string; kind: string; duration_minutes: number; total_marks: number; items: MockItem[]; label: string };
type Grade = { number: string; type: string; awarded: number; max: number; correct?: boolean; correct_option?: string; topic: string; concepts_found?: string[]; concepts_missing?: string[]; deductions?: string[]; note?: string };
type Attempt = { id: string; mock_exam: Mock; status: string; elapsed_seconds: number; answers: Record<string, { choice?: number; text?: string; alternative?: number }>; flagged: string[]; grading: { items: Grade[]; max: number; by_topic: Record<string, { awarded: number; max: number }>; note: string } | null; score: number | null };

export function MockExams() {
  const { subjectId, demo, base } = useWorkspace();
  const router = useRouter();
  const [kind, setKind] = React.useState("full");
  const [mcq, setMcq] = React.useState(0);
  const mocks = useQuery({ queryKey: ["mocks", subjectId], queryFn: () => api<{ id: string; title: string; kind: string; total_marks: number; duration_minutes: number; created_at: string; attempts: { id: string; status: string; score: number | null }[] }[]>(`/subjects/${subjectId}/mock-exams`), enabled: !!subjectId && !demo });
  const create = useMutation({
    mutationFn: async () => {
      const m = await api<Mock>(`/subjects/${subjectId}/mock-exams`, { method: "POST", json: { kind, mcq_count: kind === "mcq" ? Math.max(mcq, 10) : mcq } });
      return api<Attempt>(`/mock-exams/${m.id}/attempts`, { method: "POST" });
    },
    onSuccess: (a) => router.push(`${base}/mock-exams/${a.id}`),
  });
  if (demo) return <><PageHeader kicker="The Study Studio" title="Mock exams" /><DemoReadOnly what="Timed mock examinations with autosave and grading" /></>;
  if (!subjectId) return <NoSubject />;
  return (
    <>
      <PageHeader kicker="The Study Studio" title="Mock examinations">Practice papers assembled from your own historical questions, following your exam’s structure, plus concept MCQs drawn from the syllabus. They are practice, not predictions.</PageHeader>
      <div className="grid gap-10 lg:grid-cols-[360px_1fr]">
        <Panel className="h-fit space-y-4">
          <Field label="Paper type"><Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {[["full", "Full paper (exam structure)"], ["weak", "Weak topics"], ["mixed", "Mixed: paper + MCQs"], ["mcq", "Concept MCQs only"], ["unit", "Short unit test"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select></Field>
          <Field label="Extra MCQs"><Input type="number" min={0} max={40} value={mcq} onChange={(e) => setMcq(Math.max(0, Math.min(40, +e.target.value)))} /></Field>
          <Button variant="primary" className="w-full" onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending ? "Assembling…" : "Start timed attempt"}</Button>
          {create.error && <p className="text-sm text-danger" role="alert">{err(create.error)}</p>}
        </Panel>
        <Section title="Previous papers">
          {mocks.isLoading ? <SkeletonBlock /> : !mocks.data?.length ? <p className="text-sm text-muted">No practice papers yet.</p> : (
            <ul className="divide-y divide-line border-y border-line text-sm">
              {mocks.data.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span>{m.title}<span className="block text-[12px] text-muted">{m.total_marks} marks · {m.duration_minutes} min · {new Date(m.created_at).toLocaleDateString()}</span></span>
                  <span className="flex gap-2">{m.attempts.map((a) => <Link key={a.id} href={`${base}/mock-exams/${a.id}`}><Badge tone={a.status === "submitted" ? "accent" : "gold"}>{a.status === "submitted" ? `${a.score ?? 0}/${m.total_marks}` : "resume"}</Badge></Link>)}
                    <a className="link text-[12px] text-muted" href={`/api/mock-exams/${m.id}/print`} target="_blank" rel="noreferrer">Print</a></span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

export function MockAttempt() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { base, demo } = useWorkspace();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["attempt", attemptId], queryFn: () => api<Attempt>(`/attempts/${attemptId}`), enabled: !demo });
  const [answers, setAnswers] = React.useState<Attempt["answers"]>({});
  const [flagged, setFlagged] = React.useState<string[]>([]);
  const [elapsed, setElapsed] = React.useState(0);
  const [saved, setSaved] = React.useState<string | null>(null);
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (q.data && !loaded.current) { loaded.current = true; setAnswers(q.data.answers ?? {}); setFlagged(q.data.flagged ?? []); setElapsed(q.data.elapsed_seconds ?? 0); }
  }, [q.data]);
  const live = q.data?.status === "in_progress" || q.data?.status === "started";
  React.useEffect(() => { if (!live) return; const t = setInterval(() => setElapsed((e) => e + 1), 1000); return () => clearInterval(t); }, [live]);
  const latest = React.useRef({ answers, flagged, elapsed });
  React.useEffect(() => { latest.current = { answers, flagged, elapsed }; });
  React.useEffect(() => {
    if (!live) return;
    const t = setInterval(() => {
      api(`/attempts/${attemptId}`, { method: "PATCH", json: { answers: latest.current.answers, flagged: latest.current.flagged, elapsed_seconds: latest.current.elapsed } })
        .then(() => setSaved(new Date().toLocaleTimeString())).catch(() => setSaved("failed, retrying"));
    }, 15000);
    return () => clearInterval(t);
  }, [live, attemptId]);
  const submit = useMutation({
    mutationFn: () => api<Attempt>(`/attempts/${attemptId}/submit`, { method: "POST", json: { answers, flagged, elapsed_seconds: elapsed } }),
    onSuccess: (a) => { qc.setQueryData(["attempt", attemptId], a); qc.invalidateQueries({ queryKey: ["mocks"] }); window.scrollTo({ top: 0 }); },
  });
  if (demo) return <DemoReadOnly what="Mock attempts" />;
  if (q.isLoading) return <SkeletonBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const a = q.data!;
  const m = a.mock_exam;
  const remaining = m.duration_minutes * 60 - elapsed;
  const grades = Object.fromEntries((a.grading?.items ?? []).map((g) => [g.number, g]));
  const sections = Array.from(new Set(m.items.map((i) => i.section)));
  const fmtT = (s: number) => `${s < 0 ? "-" : ""}${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, "0")}`;

  return (
    <>
      <div className="sticky top-14 z-20 -mx-4 mb-6 flex flex-wrap items-center gap-4 border-b border-line bg-bg/95 px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
        <div className="min-w-0 flex-1"><div className="truncate font-medium">{m.title}</div><div className="text-[12px] text-muted">{m.total_marks} marks · {m.items.length} questions{live && saved ? ` · autosaved ${saved}` : ""}</div></div>
        {live ? (
          <>
            <div className={cx("num text-2xl", remaining < 300 && "text-danger")} role="timer" aria-live="off" aria-label="Time remaining">{fmtT(remaining)}</div>
            <Button variant="primary" onClick={() => { if (confirm("Submit this attempt for grading?")) submit.mutate(); }} disabled={submit.isPending}>{submit.isPending ? "Grading…" : "Submit"}</Button>
          </>
        ) : <div className="text-right"><div className="num text-2xl">{a.score ?? 0} / {a.grading?.max ?? m.total_marks}</div><div className="text-[11px] text-muted">{pct((a.score ?? 0) / (a.grading?.max || 1))}</div></div>}
      </div>
      {!live && a.grading && (
        <Notice className="mb-8" title="Results">{a.grading.note} Questions you scored under half on were added to your flashcards. <Link className="link" href={`${base}/flashcards`}>Review them</Link>.</Notice>
      )}
      <p className="mb-6 text-[12.5px] text-muted">{m.label}</p>
      {sections.map((sec) => (
        <section key={sec} className="mb-10">
          <h2 className="h4 mb-4 border-b border-line-strong pb-2">{sec === "MCQ" ? "Concept MCQs" : `Part ${sec}`}</h2>
          <ol className="space-y-6">
            {m.items.filter((i) => i.section === sec).map((it) => {
              const ans = answers[it.number] ?? {};
              const g = grades[it.number];
              const set = (v: Partial<typeof ans>) => setAnswers((o) => ({ ...o, [it.number]: { ...o[it.number], ...v } }));
              return (
                <li key={it.number} className="grid gap-3 sm:grid-cols-[48px_1fr]">
                  <div className="flex items-start gap-1 font-mono text-sm">{it.number}
                    {live && <button aria-label={flagged.includes(it.number) ? "Unflag question" : "Flag question for review"} onClick={() => setFlagged((f) => f.includes(it.number) ? f.filter((x) => x !== it.number) : [...f, it.number])} className={flagged.includes(it.number) ? "text-gold-text" : "text-faint hover:text-ink"}><IconFlag width={14} height={14} /></button>}
                  </div>
                  <div>
                    {it.type === "mcq" ? (
                      <fieldset>
                        <legend className="text-[15px]">{it.alternatives[0].text} <span className="num text-[12px] text-muted">({it.marks})</span></legend>
                        <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                          {it.alternatives[0].options?.map((o, oi) => (
                            <label key={oi} className={cx("flex cursor-pointer items-center gap-2 border px-3 py-2 text-sm", ans.choice === oi ? "border-line-strong" : "border-line", g && g.correct_option === o && "border-ok bg-accent-soft")}>
                              <input type="radio" name={`q-${it.number}`} disabled={!live} checked={ans.choice === oi} onChange={() => set({ choice: oi })} className="accent-[var(--accent)]" />{o}
                            </label>
                          ))}
                        </div>
                        {g && <p className={cx("mt-1.5 text-[13px]", g.correct ? "text-ok" : "text-danger")}>{g.correct ? "Correct" : `Correct answer: ${g.correct_option}`}</p>}
                      </fieldset>
                    ) : (
                      <>
                        {it.alternatives.length > 1 ? (
                          <div className="space-y-2" role="radiogroup" aria-label="Choose one alternative">
                            {it.alternatives.map((alt, ai) => (
                              <label key={ai} className="flex gap-2 text-[15px]"><input type="radio" disabled={!live} checked={(ans.alternative ?? 0) === ai} onChange={() => set({ alternative: ai })} className="mt-1.5 accent-[var(--accent)]" /><span><b className="font-mono text-[12px]">({String.fromCharCode(97 + ai)})</b> {alt.text}</span></label>
                            ))}
                            <span className="num text-[12px] text-muted">({it.marks} marks, answer either)</span>
                          </div>
                        ) : <p className="text-[15px]">{it.alternatives[0].text} <span className="num text-[12px] text-muted">({it.marks})</span></p>}
                        {it.alternatives[0].source && <p className="mt-0.5 font-mono text-[10.5px] text-faint">from {it.alternatives[0].source}</p>}
                        <Textarea aria-label={`Answer to question ${it.number}`} disabled={!live} value={ans.text ?? ""} onChange={(e) => set({ text: e.target.value })} className={cx("mt-2", it.marks >= 10 ? "min-h-48" : "min-h-20")} placeholder="Write your answer…" />
                        {g && (
                          <div className="mt-2 border-l-2 border-gold pl-3 text-[13px]">
                            <b className="num">{g.awarded}/{g.max}</b> advisory · {g.concepts_found?.length ? <>covered: {g.concepts_found.join(", ")}. </> : null}{g.concepts_missing?.length ? <>missing: {g.concepts_missing.join(", ")}. </> : null}
                            {g.deductions?.join(" ")}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </>
  );
}

/* ================================================================= Flashcards */
type Card = { id: string; topic_key: string | null; topic_label: string | null; front: string; back: string; origin: string; interval_days: number; repetitions: number; due_at: string; suspended: boolean };

export function Flashcards() {
  const { subjectId, demo } = useWorkspace();
  const qc = useQueryClient();
  const [mode, setMode] = React.useState<"review" | "all">("review");
  const [flip, setFlip] = React.useState(false);
  const [front, setFront] = React.useState("");
  const [back, setBack] = React.useState("");
  const cards = useQuery({ queryKey: ["cards", subjectId], queryFn: () => api<{ cards: Card[]; due: number }>(`/subjects/${subjectId}/flashcards`), enabled: !!subjectId && !demo });
  const generate = useMutation({ mutationFn: () => api<{ created: number }>(`/subjects/${subjectId}/flashcards/generate`, { method: "POST", json: {} }), onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }) });
  const review = useMutation({ mutationFn: ({ id, grade }: { id: string; grade: number }) => api(`/flashcards/${id}/review`, { method: "POST", json: { grade } }), onSuccess: () => { setFlip(false); qc.invalidateQueries({ queryKey: ["cards"] }); } });
  const add = useMutation({ mutationFn: () => api(`/subjects/${subjectId}/flashcards`, { method: "POST", json: { front, back } }), onSuccess: () => { setFront(""); setBack(""); qc.invalidateQueries({ queryKey: ["cards"] }); } });
  const del = useMutation({ mutationFn: (id: string) => api(`/flashcards/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }) });
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "TEXTAREA" || (e.target as HTMLElement).tagName === "INPUT") return;
      if (e.key === " ") { e.preventDefault(); setFlip((f) => !f); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (demo) return <><PageHeader kicker="The Study Studio" title="Flashcards" /><DemoReadOnly what="Spaced-repetition flashcards" /></>;
  if (!subjectId) return <NoSubject />;
  const all = cards.data?.cards ?? [];
  const due = all.filter((c) => !c.suspended && new Date(c.due_at) <= new Date());
  const card = due[0];
  return (
    <>
      <PageHeader kicker="The Study Studio" title="Flashcards" actions={<Button size="sm" variant="quiet" onClick={() => generate.mutate()} disabled={generate.isPending}>{generate.isPending ? "Generating…" : "Generate from analysis"}</Button>}>
        Spaced repetition (SM-2). Intervals never run past your exam date. Cards come from definitions in your papers, your mistakes in mock exams, and your own notes.
      </PageHeader>
      {generate.data && <Notice className="mb-6">Added {generate.data.created} new cards.</Notice>}
      <div className="mb-6 flex gap-4 text-sm"><button className={mode === "review" ? "font-semibold underline underline-offset-4" : "text-muted"} onClick={() => setMode("review")}>Review ({due.length} due)</button><button className={mode === "all" ? "font-semibold underline underline-offset-4" : "text-muted"} onClick={() => setMode("all")}>All cards ({all.length})</button></div>
      {cards.isLoading ? <SkeletonBlock /> : mode === "review" ? (
        card ? (
          <div className="mx-auto max-w-2xl">
            <button onClick={() => setFlip(!flip)} className="grid min-h-[280px] w-full place-items-center border border-line-strong bg-surface p-8 text-center" aria-label={flip ? "Show question" : "Reveal answer"}>
              <div>
                <div className="kicker mb-4">{flip ? "Answer" : card.topic_label ?? "Question"}</div>
                <p className="font-serif text-[clamp(1.4rem,1.2rem+0.8vw,2rem)] leading-snug">{flip ? card.back || "No answer written. Recall it, then grade yourself honestly." : card.front}</p>
                {!flip && <p className="mt-6 text-[12px] text-faint">Press space or click to reveal</p>}
              </div>
            </button>
            {flip && (
              <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="How well did you recall it?">
                {[[1, "Again"], [3, "Hard"], [4, "Good"], [5, "Easy"]].map(([g, l]) => <Button key={g} variant={g === 4 ? "primary" : "quiet"} onClick={() => review.mutate({ id: card.id, grade: g as number })}>{l}</Button>)}
              </div>
            )}
            <p className="mt-3 text-center text-[12px] text-muted">{due.length - 1} more due · reviewed {card.repetitions} times · origin: {card.origin}</p>
          </div>
        ) : <Empty title="Nothing due right now">{all.length ? "Come back later; your next cards are scheduled." : "Generate cards from your analysis or add your own below."}</Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">{all.map((c) => <li key={c.id} className="grid gap-2 py-2.5 text-sm sm:grid-cols-[1fr_1fr_auto]"><span>{c.front}</span><span className="text-muted">{c.back || "—"}</span><span className="flex items-center gap-3"><span className="num text-[11px] text-faint">due {new Date(c.due_at).toLocaleDateString()}</span><button className="link text-[12px] text-danger" onClick={() => del.mutate(c.id)}>Delete</button></span></li>)}</ul>
      )}
      <Section className="mt-12" title="Add a card">
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <Textarea value={front} onChange={(e) => setFront(e.target.value)} placeholder="Front: question or term" aria-label="Card front" />
          <Textarea value={back} onChange={(e) => setBack(e.target.value)} placeholder="Back: answer" aria-label="Card back" />
        </div>
        <Button className="mt-3" onClick={() => add.mutate()} disabled={front.trim().length < 2 || add.isPending}>Add card</Button>
      </Section>
    </>
  );
}

/* ================================================================= Focus Room */
export function FocusRoom() {
  const { subjectId, demo, base } = useWorkspace();
  const sp = useSearchParams();
  const taskId = sp.get("task");
  const analysis = useAnalysis();
  const [topic, setTopic] = React.useState<string>("");
  const [minutes, setMinutes] = React.useState(25);
  const [session, setSession] = React.useState<{ id: string } | null>(null);
  const [left, setLeft] = React.useState(25 * 60);
  const [running, setRunning] = React.useState(false);
  const [notes, setNotes] = React.useState("");
  const [done, setDone] = React.useState<number | null>(null);
  React.useEffect(() => { if (!running) return; const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000); return () => clearInterval(t); }, [running]);
  const start = async () => {
    const s = await api<{ id: string }>("/focus", { method: "POST", json: { subject_id: subjectId, task_id: taskId, topic_key: topic || null, planned_minutes: minutes } });
    setSession(s); setLeft(minutes * 60); setRunning(true); setDone(null);
  };
  const finish = async () => {
    if (!session) return;
    const actual = Math.round((minutes * 60 - left) / 60);
    await api(`/focus/${session.id}`, { method: "PATCH", json: { notes, actual_minutes: actual, completed: left === 0 } }).catch(() => undefined);
    setDone(actual); setRunning(false); setSession(null);
  };
  // The timer reaching zero ends the session; finish() only sets state after its request resolves.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  React.useEffect(() => { if (running && left === 0) void finish(); }, [left, running]);
  if (demo) return <><PageHeader kicker="The Study Studio" title="Focus Room" /><DemoReadOnly what="Focus sessions" /></>;
  const t = analysis.data?.topics.find((x) => x.key === topic);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="kicker mb-2 text-center">Focus Room</div>
      {!session ? (
        <div className="text-center">
          <h1 className="h2">One topic. One block of time.</h1>
          <p className="mx-auto mt-3 max-w-lg text-muted">No sound, no notifications, nothing that moves except the clock. Notes you take are saved with the session.</p>
          {done != null && <Notice className="mx-auto mt-6 max-w-md text-left">Session saved: {done} focused minutes. Take a short break before the next one.</Notice>}
          <div className="mx-auto mt-8 grid max-w-md gap-4 text-left">
            <Field label="Topic (optional)"><Select value={topic} onChange={(e) => setTopic(e.target.value)}><option value="">No specific topic</option>{analysis.data?.topics.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</Select></Field>
            <Field label="Length"><div className="flex gap-1.5">{[15, 25, 45, 60].map((m) => <button key={m} onClick={() => setMinutes(m)} className={cx("h-10 flex-1 border text-sm", minutes === m ? "border-accent bg-accent text-accent-contrast" : "border-line")}>{m} min</button>)}</div></Field>
            <Button variant="primary" size="lg" onClick={start} disabled={!subjectId}>Begin session</Button>
          </div>
        </div>
      ) : (
        <div className="text-center">
          {t && <p className="text-lg">{t.label}</p>}
          <div className="num my-8 text-[clamp(4rem,3rem+6vw,8rem)] leading-none" role="timer" aria-label="Time remaining">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</div>
          <div className="mx-auto mb-8 h-px max-w-md bg-line"><div className="h-px bg-accent" style={{ width: `${(1 - left / (minutes * 60)) * 100}%` }} /></div>
          <div className="flex justify-center gap-2">
            <Button onClick={() => setRunning(!running)} aria-label={running ? "Pause" : "Resume"}>{running ? <IconPause /> : <IconPlay />}{running ? "Pause" : "Resume"}</Button>
            <Button variant="quiet" onClick={finish}>End and save</Button>
          </div>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes, questions to look up later…" className="mx-auto mt-8 min-h-40 max-w-2xl text-left" aria-label="Session notes" />
          {t && <p className="mt-4 text-[13px] text-muted">Need the evidence? <Link className="link" href={`${base}/topics/${t.key}`}>Open {t.label}</Link> in a new tab.</p>}
        </div>
      )}
    </div>
  );
}

