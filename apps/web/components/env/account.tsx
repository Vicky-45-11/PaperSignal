"use client";
import type { Paper } from "@papersignal/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import * as React from "react";
import { Button, Dialog, Empty, ErrorState, Field, Input, Notice, PageHeader, Panel, Section, Select, SkeletonBlock, Stat, cx } from "@/components/ui";
import { HBars } from "@/components/viz";
import { useAnalysis, useMe, usePapers, useSubject } from "@/hooks/data";
import { api, ApiError, pct } from "@/lib/api";
import { COMPONENT_LABEL } from "@/lib/labels";
import { usePrefs } from "@/lib/store";
import { useWorkspace } from "@/lib/subject-context";
import { DemoReadOnly, NoSubject, WithAnalysis } from "./common";

const err = (e: unknown, f = "Something went wrong.") => (e instanceof ApiError ? e.message : f);

/* ================================================================= Progress & Academic Passport */
type Passport = { subjects: { id: string; name: string }[]; papers_analysed: number; mastered_topics: number; study_sessions: number; focus_minutes: number; reviews: number; mock_attempts: number; trend: { week: string; reviews: number; focus_minutes: number }[]; strengths: { topic: string; score: number }[]; weaknesses: { topic: string; score: number }[]; privacy: string };

export function Progress() {
  const { demo } = useWorkspace();
  const q = useQuery({ queryKey: ["passport"], queryFn: () => api<Passport>("/passport"), enabled: !demo });
  const me = useMe(!demo);
  const analysis = useAnalysis();
  if (demo) return <><PageHeader kicker="The Evidence Ledger" title="Progress & Academic Passport" /><DemoReadOnly what="Your learning history" /></>;
  if (q.isLoading) return <SkeletonBlock rows={8} />;
  if (q.error) return <ErrorState error={q.error} />;
  const d = q.data!;
  const label = (k: string) => analysis.data?.topics.find((t) => t.key === k)?.label ?? k;
  const maxWeek = Math.max(1, ...d.trend.map((t) => t.focus_minutes));
  return (
    <>
      <PageHeader kicker="Academic Passport" title={me.data?.profile.display_name ?? "Your learning record"}>{[me.data?.profile.institution_name, me.data?.profile.programme, me.data?.profile.semester ? `Semester ${me.data.profile.semester}` : null].filter(Boolean).join(" · ") || "Add your institution and programme in Settings."}</PageHeader>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
        <Stat label="Subjects" value={d.subjects.length} />
        <Stat label="Papers analysed" value={d.papers_analysed} />
        <Stat label="Topics mastered" value={d.mastered_topics} hint="mastery ≥ 70%" />
        <Stat label="Focus time" value={`${Math.round(d.focus_minutes / 60)}h`} hint={`${d.study_sessions} completed sessions`} />
        <Stat label="Flashcard reviews" value={d.reviews} />
        <Stat label="Mock attempts" value={d.mock_attempts} />
      </div>
      <div className="mt-12 grid gap-10 lg:grid-cols-2">
        <Section title="Weekly focus minutes">
          {d.trend.length ? (
            <div className="flex h-40 items-end gap-1 border-b border-line-strong">{d.trend.map((t) => <div key={t.week} className="flex h-full flex-1 flex-col justify-end" title={`${t.week}: ${t.focus_minutes} min, ${t.reviews} reviews`}><div className="rounded-t-[2px] bg-accent" style={{ height: `${(t.focus_minutes / maxWeek) * 100}%` }} /></div>)}</div>
          ) : <p className="text-sm text-muted">No sessions yet.</p>}
        </Section>
        <div className="grid gap-8 sm:grid-cols-2">
          <Section title="Strengths">{d.strengths.length ? <HBars max={1} format={(v) => pct(v)} items={d.strengths.map((s) => ({ key: s.topic, label: label(s.topic), value: s.score }))} /> : <p className="text-sm text-muted">From mock exam results.</p>}</Section>
          <Section title="Needs work">{d.weaknesses.length ? <HBars max={1} format={(v) => pct(v)} items={d.weaknesses.map((s) => ({ key: s.topic, label: label(s.topic), value: s.score, color: "var(--chart-4)" }))} /> : <p className="text-sm text-muted">From mock exam results.</p>}</Section>
        </div>
      </div>
      <p className="mt-8 text-[12.5px] text-muted">{d.privacy}</p>
    </>
  );
}

/* ================================================================= Community Archive */
type Sub = { id: string; institution: string | null; degree: string | null; department: string | null; semester: number | null; subject: string; subject_code: string | null; year: number | null; session: string | null; attribution: string | null };

export function Community() {
  const { demo } = useWorkspace();
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(null);
  const [share, setShare] = React.useState(false);
  const flags = useQuery({ queryKey: ["flags"], queryFn: () => api<Record<string, boolean>>("/flags") });
  const lib = useQuery({ queryKey: ["community", q], queryFn: () => api<Sub[]>(`/community${q ? `?q=${encodeURIComponent(q)}` : ""}`) });
  const paper = useQuery({ queryKey: ["community-paper", open], queryFn: () => api<{ subject: string; year: number; questions: { section: string; number: string; alternative: string | null; text: string; marks: number | null }[] }>(`/community/${open}`), enabled: !!open });
  if (flags.data && flags.data.community_archive === false) return <><PageHeader kicker="Community Archive" title="Community Archive" /><Notice>The Community Archive is switched off on this server.</Notice></>;
  return (
    <>
      <PageHeader kicker="The Evidence Ledger" title="Community Archive" actions={!demo && <Button variant="primary" onClick={() => setShare(true)}>Share a paper</Button>}>
        Papers that students chose to share, reviewed by a moderator before publishing. Only extracted question text is shown, with personal details redacted. Nothing is shared unless you choose to.
      </PageHeader>
      <Input placeholder="Search by subject or code" value={q} onChange={(e) => setQ(e.target.value)} className="mb-6 max-w-md" />
      <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr]">
        {lib.isLoading ? <SkeletonBlock /> : !lib.data?.length ? <Empty title="Nothing published yet">Shared papers appear here once a moderator approves them.</Empty> : (
          <ul className="divide-y divide-line border-y border-line">{lib.data.map((s) => <li key={s.id}><button onClick={() => setOpen(s.id)} className={cx("block w-full px-2 py-3 text-left text-sm", open === s.id ? "bg-accent-soft" : "hover:bg-surface-2")}><b className="font-medium">{s.subject}</b> {s.subject_code && <span className="font-mono text-[12px] text-muted">{s.subject_code}</span>}<span className="block text-[12px] text-muted">{[s.institution, s.session, s.year, s.attribution && `shared by ${s.attribution}`].filter(Boolean).join(" · ")}</span></button></li>)}</ul>
        )}
        <div>{paper.data && <Panel><h2 className="h4 mb-3">{paper.data.subject} · {paper.data.year}</h2><ol className="space-y-2 text-sm">{paper.data.questions.map((x, i) => <li key={i} className="flex gap-3"><span className="w-12 shrink-0 font-mono text-[12px] text-muted">{x.section}·{x.number}{x.alternative ? `(${x.alternative})` : ""}</span><span className="flex-1">{x.text}</span><span className="num text-muted">{x.marks ?? ""}</span></li>)}</ol><ReportLink id={open!} /></Panel>}</div>
      </div>
      {share && <ShareDialog onClose={() => setShare(false)} />}
    </>
  );
}

function ReportLink({ id }: { id: string }) {
  const [done, setDone] = React.useState<string | null>(null);
  const m = useMutation({ mutationFn: (reason: string) => api<{ message: string }>(`/community/${id}/report`, { method: "POST", json: { kind: "report", reason } }), onSuccess: (r) => setDone(r.message) });
  if (done) return <p className="mt-4 text-[12px] text-muted">{done}</p>;
  return <button className="link mt-4 text-[12px] text-muted" onClick={() => { const r = prompt("What is wrong with this paper? (copyright, personal data, incorrect)"); if (r && r.length >= 5) m.mutate(r); }}>Report this paper</button>;
}

function ShareDialog({ onClose }: { onClose: () => void }) {
  const papers = usePapers();
  const [pid, setPid] = React.useState("");
  const [rights, setRights] = React.useState(false);
  const [attribution, setAttribution] = React.useState("");
  const m = useMutation({ mutationFn: () => api<{ note: string; redactions: string[] }>("/community/submissions", { method: "POST", json: { paper_id: pid, rights_confirmed: rights, attribution: attribution || null } }) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Share a paper with the community" description="A moderator reviews every submission. Only the extracted questions are published; the original file never leaves your archive.">
      {m.data ? <div className="space-y-3 text-sm"><p>{m.data.note}</p>{m.data.redactions.length > 0 && <p className="text-muted">Redacted: {m.data.redactions.join(", ")}</p>}<Button onClick={onClose}>Done</Button></div> : (
        <div className="space-y-4">
          <Field label="Paper"><Select value={pid} onChange={(e) => setPid(e.target.value)}><option value="">Choose…</option>{(papers.data ?? []).filter((p: Paper) => p.status === "ready").map((p) => <option key={p.id} value={p.id}>{p.label} · {p.filename}</option>)}</Select></Field>
          <Field label="Attribution (optional)" hint="Shown publicly. Leave blank to share anonymously."><Input value={attribution} onChange={(e) => setAttribution(e.target.value)} maxLength={120} /></Field>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-1" />I confirm I am allowed to share this paper and that it was not obtained by bypassing any access restriction.</label>
          {m.error && <p className="text-sm text-danger">{err(m.error)}</p>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!pid || !rights || m.isPending} onClick={() => m.mutate()}>Submit for review</Button></div>
        </div>
      )}
    </Dialog>
  );
}

/* ================================================================= Settings */
export function Settings() {
  const { subjectId, demo } = useWorkspace();
  const qc = useQueryClient();
  const me = useMe(!demo);
  const subject = useSubject();
  const theme = usePrefs((s) => s.theme); const setTheme = usePrefs((s) => s.setTheme);
  const motion = usePrefs((s) => s.motion); const setMotion = usePrefs((s) => s.setMotion);
  const [profile, setProfile] = React.useState<Record<string, string | number>>({});
  const [weights, setWeights] = React.useState<Record<string, number> | null>(null);
  const [profileSrc, setProfileSrc] = React.useState<unknown>(null);
  if (me.data && me.data !== profileSrc) { setProfileSrc(me.data); setProfile({ display_name: me.data.profile.display_name ?? "", institution_name: me.data.profile.institution_name ?? "", programme: me.data.profile.programme ?? "", semester: me.data.profile.semester ?? "", daily_hours: me.data.profile.daily_hours ?? 2 }); }
  const DEFAULT_W: Record<string, number> = { recurrence: 0.3, marks: 0.25, recent: 0.15, syllabus: 0.15, consistency: 0.05, mastery_gap: 0.1 };
  const [weightsSrc, setWeightsSrc] = React.useState<unknown>(null);
  if (subject.data && subject.data !== weightsSrc) { setWeightsSrc(subject.data); setWeights(subject.data.score_weights ?? DEFAULT_W); }
  const saveProfile = useMutation({ mutationFn: () => api("/profile", { method: "PUT", json: { ...profile, semester: profile.semester ? +profile.semester : null, daily_hours: +profile.daily_hours } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }) });
  const saveWeights = useMutation({ mutationFn: (w: Record<string, number> | null) => api(`/subjects/${subjectId}`, { method: "PATCH", json: { score_weights: w } }), onSuccess: () => qc.invalidateQueries() });
  const total = weights ? Object.values(weights).reduce((a, b) => a + b, 0) : 1;
  return (
    <>
      <PageHeader kicker="Settings" title="Settings" />
      <div className="grid max-w-5xl gap-10 lg:grid-cols-2">
        <Section title="Appearance">
          <div className="space-y-4">
            <Field label="Theme"><Select value={theme} onChange={(e) => setTheme(e.target.value as "scholar")}><option value="scholar">Digital Scholar (light)</option><option value="observatory">Signal Observatory (dark)</option></Select></Field>
            <Field label="Motion" hint="Reduced motion turns off intro sequences and transitions."><Select value={motion} onChange={(e) => setMotion(e.target.value as "system")}><option value="system">Follow my system setting</option><option value="reduced">Always reduce motion</option></Select></Field>
          </div>
        </Section>
        {!demo && (
          <Section title="Profile">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveProfile.mutate(); }}>
              {[["display_name", "Display name"], ["institution_name", "Institution"], ["programme", "Programme"], ["semester", "Semester"], ["daily_hours", "Study hours per day"]].map(([k, l]) => (
                <Field key={k} label={l}><Input value={String(profile[k] ?? "")} onChange={(e) => setProfile({ ...profile, [k]: e.target.value })} /></Field>
              ))}
              <Button type="submit" disabled={saveProfile.isPending}>{saveProfile.isSuccess ? "Saved" : "Save profile"}</Button>
            </form>
          </Section>
        )}
        {weights && (
          <Section title="Signal Score weights" className="lg:col-span-2">
            <p className="mb-4 max-w-2xl text-sm text-muted">Decide what matters for your priorities. Weights are normalised to sum to 100%. Changing them rescales scores immediately; it does not change the historical evidence.</p>
            <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
              {Object.entries(weights).map(([k, v]) => (
                <label key={k} className="block text-sm"><span className="flex justify-between"><span>{COMPONENT_LABEL[k] ?? k}</span><span className="num text-muted">{pct(v / total)}</span></span>
                  <input type="range" min={0} max={0.6} step={0.01} value={v} disabled={demo} onChange={(e) => setWeights({ ...weights, [k]: +e.target.value })} className="w-full accent-[var(--accent)]" /></label>
              ))}
            </div>
            {demo ? <div className="mt-4"><DemoReadOnly what="Saving custom weights" /></div> : (
              <div className="mt-4 flex gap-2"><Button variant="primary" onClick={() => saveWeights.mutate(weights)} disabled={saveWeights.isPending}>Apply weights</Button><Button variant="ghost" onClick={() => { setWeights(DEFAULT_W); saveWeights.mutate(null); }}>Reset to defaults</Button></div>
            )}
          </Section>
        )}
      </div>
    </>
  );
}

/* ================================================================= Account & privacy */
export function Account() {
  const me = useMe();
  const router = useRouter();
  const [dialog, setDialog] = React.useState<null | "documents" | "account">(null);
  const [password, setPassword] = React.useState("");
  const out = useMutation({ mutationFn: () => api("/auth/logout-everywhere", { method: "POST" }), onSuccess: () => router.push("/login") });
  const del = useMutation({
    mutationFn: () => api(dialog === "account" ? "/account" : "/account/documents", { method: "DELETE", json: { password } }),
    onSuccess: () => { if (dialog === "account") router.push("/?deleted=1"); else { setDialog(null); setPassword(""); } },
  });
  return (
    <>
      <PageHeader kicker="Account" title="Account & privacy">Signed in as {me.data?.email}. Your papers are private to you; administrators see masked filenames only.</PageHeader>
      <div className="max-w-3xl divide-y divide-line border-y border-line">
        {[
          ["Export your data", "Download a ZIP of your profile, subjects, extracted questions, plans, flashcards and original files.", <a key="e" className="inline-flex h-9 items-center border border-line-strong px-4 text-sm hover:bg-ink hover:text-bg" href="/api/account/export">Download export</a>],
          ["Sign out everywhere", "Ends every session on every device.", <Button key="o" variant="quiet" onClick={() => out.mutate()}>Sign out everywhere</Button>],
          ["Delete all documents", "Removes every uploaded paper, its pages and extracted questions, and the analyses built from them. Your account stays.", <Button key="d" variant="danger" onClick={() => setDialog("documents")}>Delete documents</Button>],
          ["Delete account", "Permanently deletes your account and everything in it. This cannot be undone.", <Button key="a" variant="danger" onClick={() => setDialog("account")}>Delete account</Button>],
        ].map(([t, d, a]) => <div key={t as string} className="flex flex-wrap items-center justify-between gap-4 py-5"><div className="max-w-md"><div className="font-medium">{t}</div><p className="text-sm text-muted">{d}</p></div>{a}</div>)}
      </div>
      {dialog && (
        <Dialog open onOpenChange={(o) => !o && setDialog(null)} title={dialog === "account" ? "Delete your account?" : "Delete all documents?"} description="Enter your password to confirm. This cannot be undone.">
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); del.mutate(); }}>
            <Field label="Password"><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            {del.error && <p className="text-sm text-danger" role="alert">{err(del.error)}</p>}
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setDialog(null)}>Cancel</Button><Button type="submit" variant="danger" disabled={!password || del.isPending}>Delete permanently</Button></div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/* ================================================================= Onboarding */
export function Onboarding() {
  const router = useRouter();
  const qc = useQueryClient();
  const setSubject = usePrefs((s) => s.setSubject);
  const [step, setStep] = React.useState(0);
  const [p, setP] = React.useState({ display_name: "", institution_name: "", programme: "", semester: "", exam_system: "university_semester", daily_hours: "2" });
  const [s, setS] = React.useState({ name: "", code: "", exam_date: "", exam_schema: "part_abc_100" });
  const schemas = useQuery({ queryKey: ["schemas"], queryFn: () => api<Record<string, { label: string }>>("/exam-schemas") });
  const finish = useMutation({
    mutationFn: async () => {
      await api("/profile", { method: "PUT", json: { ...p, semester: p.semester ? +p.semester : null, daily_hours: +p.daily_hours, onboarded: true } });
      if (s.name.trim().length >= 2) return api<{ id: string }>("/subjects", { method: "POST", json: { name: s.name, code: s.code || null, exam_schema: s.exam_schema, exam_date: s.exam_date ? new Date(s.exam_date).toISOString() : null, institution: p.institution_name || null } });
      return null;
    },
    onSuccess: (sub) => { if (sub) setSubject(sub.id); qc.invalidateQueries(); router.push(sub ? `/app/subjects/${sub.id}` : "/app"); },
  });
  const steps = ["About you", "Your first subject", "How PaperSignal works"];
  return (
    <div className="mx-auto max-w-xl py-6">
      <ol className="mb-8 flex gap-2">{steps.map((t, i) => <li key={t} className={cx("flex-1 border-t-2 pt-2 text-[12px]", i <= step ? "border-accent text-ink" : "border-line text-faint")}>{i + 1}. {t}</li>)}</ol>
      {step === 0 && (
        <div className="space-y-4">
          <h1 className="h2">Welcome. Tell us a little about your studies.</h1>
          <p className="text-muted">All optional. It personalises plans and your passport, and it stays private.</p>
          <Field label="Your name"><Input value={p.display_name} onChange={(e) => setP({ ...p, display_name: e.target.value })} /></Field>
          <Field label="Institution"><Input value={p.institution_name} onChange={(e) => setP({ ...p, institution_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Programme"><Input value={p.programme} onChange={(e) => setP({ ...p, programme: e.target.value })} placeholder="B.E. CSE" /></Field><Field label="Semester"><Input value={p.semester} onChange={(e) => setP({ ...p, semester: e.target.value.replace(/\D/g, "") })} /></Field></div>
          <Field label="Exam system"><Select value={p.exam_system} onChange={(e) => setP({ ...p, exam_system: e.target.value })}>{[["university_semester", "University semester exams"], ["autonomous", "Autonomous college"], ["cbse", "CBSE"], ["state_board", "State board"], ["competitive", "Competitive exam"], ["internal", "Internal assessments"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
          <Field label="Hours you can study on a typical day"><Input type="number" min={0.25} max={14} step={0.25} value={p.daily_hours} onChange={(e) => setP({ ...p, daily_hours: e.target.value })} /></Field>
          <Button variant="primary" onClick={() => setStep(1)}>Continue</Button>
        </div>
      )}
      {step === 1 && (
        <div className="space-y-4">
          <h1 className="h2">Which subject are you preparing?</h1>
          <Field label="Subject name"><Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="Deep Learning" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Code"><Input value={s.code} onChange={(e) => setS({ ...s, code: e.target.value })} /></Field><Field label="Exam date"><Input type="date" value={s.exam_date} onChange={(e) => setS({ ...s, exam_date: e.target.value })} /></Field></div>
          <Field label="Exam pattern"><Select value={s.exam_schema} onChange={(e) => setS({ ...s, exam_schema: e.target.value })}>{Object.entries(schemas.data ?? {}).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
          <div className="flex gap-2"><Button variant="ghost" onClick={() => setStep(0)}>Back</Button><Button variant="primary" onClick={() => setStep(2)}>Continue</Button></div>
        </div>
      )}
      {step === 2 && (
        <div className="space-y-5">
          <h1 className="h2">Three things to know.</h1>
          <ol className="space-y-4">
            <li><b>Upload, then verify.</b> <span className="text-muted">Extraction is good but not perfect. The Verification Studio shows each question beside its page so you can fix anything.</span></li>
            <li><b>Scores explain themselves.</b> <span className="text-muted">The Signal Score is a study-priority heuristic built from past papers. Every point traces back to questions. It is never a probability, and PaperSignal never predicts your questions.</span></li>
            <li><b>Your data is yours.</b> <span className="text-muted">Papers stay private. Export or delete everything at any time.</span></li>
          </ol>
          {finish.error && <p className="text-sm text-danger">{err(finish.error)}</p>}
          <div className="flex gap-2"><Button variant="ghost" onClick={() => setStep(1)}>Back</Button><Button variant="primary" onClick={() => finish.mutate()} disabled={finish.isPending}>{finish.isPending ? "Setting up…" : "Start"}</Button></div>
          <p className="text-[13px] text-muted">Want to look around first? <Link className="link" href="/demo">Open the demo</Link>.</p>
        </div>
      )}
    </div>
  );
}

/* ================================================================= Analysis version */
type Compare = { a: { version: number; papers: number; questions: number }; b: { version: number; papers: number; questions: number }; rows: { key: string; label: string; a: number | null; b: number | null; delta: number | null }[] };
export function AnalysisPage() {
  const { analysisId } = useParams<{ analysisId: string }>();
  const { subjectId } = useWorkspace();
  const versions = useQuery({ queryKey: ["analyses", subjectId], queryFn: () => api<{ id: string; version: number; created_at: string; papers: number; questions: number; engine_version: string }[]>(`/subjects/${subjectId}/analyses`), enabled: !!subjectId });
  const v = versions.data?.find((x) => x.id === analysisId) ?? versions.data?.[0];
  const prev = versions.data?.find((x) => v && x.version === v.version - 1);
  const cmp = useQuery({ queryKey: ["cmp-analyses", v?.version, prev?.version], queryFn: () => api<Compare>(`/subjects/${subjectId}/analyses/compare?a=${prev!.version}&b=${v!.version}`), enabled: !!v && !!prev });
  if (!subjectId) return <NoSubject />;
  if (versions.isLoading) return <SkeletonBlock />;
  if (!v) return <Empty title="Analysis not found" />;
  return (
    <WithAnalysis>{() => (
      <>
        <PageHeader kicker="Analysis" title={`Version ${v.version}`} actions={<a className="inline-flex h-9 items-center border border-line px-3 text-sm hover:border-line-strong" href={`/api/subjects/${subjectId}/report`} target="_blank" rel="noreferrer">Printable report</a>}>
          {new Date(v.created_at).toLocaleString()} · {v.papers} papers · {v.questions} questions · {v.engine_version}
        </PageHeader>
        {prev ? (
          <Section title={`What changed since v${prev.version}`}>
            {cmp.isLoading ? <SkeletonBlock /> : cmp.data && (
              <ul className="divide-y divide-line border-y border-line text-sm">{cmp.data.rows.slice(0, 25).map((r) => <li key={r.key} className="grid grid-cols-[1fr_70px_70px_70px] gap-2 py-2"><span>{r.label}</span><span className="num text-right text-muted">{r.a?.toFixed(1) ?? "—"}</span><span className="num text-right">{r.b?.toFixed(1) ?? "—"}</span><span className={cx("num text-right", (r.delta ?? 0) > 0 ? "text-ok" : (r.delta ?? 0) < 0 ? "text-danger" : "text-muted")}>{r.delta == null ? "new" : `${r.delta > 0 ? "+" : ""}${r.delta.toFixed(1)}`}</span></li>)}</ul>
            )}
          </Section>
        ) : <Notice>This is the first analysis for this subject.</Notice>}
        <Section title="All versions"><ul className="text-sm">{versions.data!.map((x) => <li key={x.id} className="py-1"><Link className={cx("hover:underline", x.id === v.id && "font-semibold")} href={`./${x.id}`}>v{x.version}</Link> <span className="text-muted">· {new Date(x.created_at).toLocaleString()} · {x.papers} papers</span></li>)}</ul></Section>
      </>
    )}</WithAnalysis>
  );
}

