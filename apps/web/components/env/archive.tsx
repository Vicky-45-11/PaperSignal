"use client";
import type { ExtractedQuestion, Job, Paper, PaperDetail, Subject } from "@papersignal/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, Button, Dialog, Empty, ErrorState, Field, Input, LinkButton, Notice, PageHeader, Panel, ProgressBar, Section, Select, SkeletonBlock, Textarea, cx } from "@/components/ui";
import { IconUpload } from "@/components/shell/icons";
import { useCapabilities, usePapers, useSubject } from "@/hooks/data";
import { api, ApiError, pct } from "@/lib/api";
import { STATE_LABEL } from "@/lib/labels";
import { usePrefs } from "@/lib/store";
import { useWorkspace } from "@/lib/subject-context";
import { DemoReadOnly, NoSubject } from "./common";

const err = (e: unknown, f = "Something went wrong.") => (e instanceof ApiError ? e.message : f);
const ACTIVE = ["queued", "validating", "extracting", "ocr_processing", "parsing", "embedding", "clustering", "analysing"];

function StatusBadge({ p }: { p: Paper }) {
  const st = p.job?.state ?? p.status;
  if (st === "failed") return <Badge tone="danger">Failed</Badge>;
  if (st === "cancelled") return <Badge>Cancelled</Badge>;
  if (ACTIVE.includes(st)) return <Badge tone="gold">{STATE_LABEL[st] ?? st}</Badge>;
  if (p.verified) return <Badge tone="accent">Verified</Badge>;
  return <Badge tone="ok">Ready</Badge>;
}

/* ================================================================= Subjects */
export function Subjects() {
  const { demo, base } = useWorkspace();
  const qc = useQueryClient();
  const setSubject = usePrefs((s) => s.setSubject);
  const router = useRouter();
  const subjects = useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("/subjects"), enabled: !demo });
  const subject = useSubject();
  const schemas = useQuery({ queryKey: ["schemas"], queryFn: () => api<Record<string, { label: string; total: number | null }>>("/exam-schemas") });
  const [open, setOpen] = React.useState(false);
  const list = demo ? (subject.data ? [subject.data] : []) : subjects.data ?? [];
  return (
    <>
      <PageHeader kicker="The Archive" title="Subjects" actions={!demo && <Button variant="primary" onClick={() => setOpen(true)}>New subject</Button>}>
        Each subject keeps its own papers, syllabus versions, analysis history and plans.
      </PageHeader>
      {subjects.isLoading ? <SkeletonBlock /> : !list.length ? (
        <Empty title="No subjects yet" action={<Button variant="primary" onClick={() => setOpen(true)}>Create your first subject</Button>}>A subject is one course or paper code, for example “Deep Learning, CS4301”.</Empty>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((s) => (
            <article key={s.id} className="flex flex-col border border-line bg-surface">
              <span className="h-1" style={{ background: s.color }} aria-hidden />
              <div className="flex-1 p-5">
                <div className="font-mono text-[11px] uppercase tracking-wider text-muted">{s.code ?? "No code"}{s.is_demo && " · demo"}</div>
                <h2 className="h3 mt-1">{s.name}</h2>
                <p className="mt-1 text-[13px] text-muted">{s.institution ?? "Institution not set"}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-[12px]">
                  <div><dt className="text-faint">Papers</dt><dd className="num text-lg">{s.papers}</dd></div>
                  <div><dt className="text-faint">Analysis</dt><dd className="num text-lg">{s.analysis ? `v${s.analysis.version}` : "—"}</dd></div>
                  <div><dt className="text-faint">Exam</dt><dd className="text-[13px]">{s.exam_date ? new Date(s.exam_date).toLocaleDateString() : "not set"}</dd></div>
                </dl>
                <p className="mt-3 text-[12px] text-faint">{s.exam_schema_label ?? schemas.data?.[s.exam_schema]?.label}</p>
              </div>
              <div className="flex gap-2 border-t border-line p-3">
                {!demo && <Button size="sm" variant="quiet" onClick={() => { setSubject(s.id); qc.invalidateQueries(); router.push(base); }}>Open</Button>}
                <LinkButton size="sm" variant="ghost" href={`${base}/subjects/${s.id}`}>Syllabus & settings</LinkButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {open && <NewSubjectDialog onClose={() => setOpen(false)} schemas={schemas.data ?? {}} />}
    </>
  );
}

function NewSubjectDialog({ onClose, schemas }: { onClose: () => void; schemas: Record<string, { label: string }> }) {
  const qc = useQueryClient();
  const setSubject = usePrefs((s) => s.setSubject);
  const router = useRouter();
  const [f, setF] = React.useState({ name: "", code: "", institution: "", exam_schema: "part_abc_100", exam_date: "" });
  const m = useMutation({
    mutationFn: () => api<Subject>("/subjects", { method: "POST", json: { ...f, code: f.code || null, institution: f.institution || null, exam_date: f.exam_date ? new Date(f.exam_date).toISOString() : null } }),
    onSuccess: (s) => { setSubject(s.id); qc.invalidateQueries(); onClose(); router.push(`/app/subjects/${s.id}`); },
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="New subject" description="You can change any of this later.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <Field label="Subject name"><Input required minLength={2} value={f.name} onChange={set("name")} placeholder="Deep Learning" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Subject code"><Input value={f.code} onChange={set("code")} placeholder="CS4301" /></Field>
          <Field label="Exam date"><Input type="date" value={f.exam_date} onChange={set("exam_date")} /></Field>
        </div>
        <Field label="Institution"><Input value={f.institution} onChange={set("institution")} /></Field>
        <Field label="Exam pattern"><Select value={f.exam_schema} onChange={set("exam_schema")}>{Object.entries(schemas).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        {m.error && <p className="text-sm text-danger" role="alert">{err(m.error)}</p>}
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={m.isPending}>Create subject</Button></div>
      </form>
    </Dialog>
  );
}

/* ================================================================= Subject detail (syllabus) */
type Syllabus = { id: string; label: string; effective_year: number | null; source: string; units: { title: string; position: number; topics: { name: string; key: string; keywords: string[]; hours: number | null; prerequisites: string[] }[] }[] };

export function SubjectDetail() {
  const { subjectId: sid } = useParams<{ subjectId: string }>();
  const { demo } = useWorkspace();
  const qc = useQueryClient();
  const subject = useQuery({ queryKey: ["subject", sid], queryFn: () => api<Subject>(`/subjects/${sid}`) });
  const syl = useQuery({ queryKey: ["syllabus", sid], queryFn: () => api<Syllabus[]>(`/subjects/${sid}/syllabus`) });
  const [text, setText] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [year, setYear] = React.useState("");
  const add = useMutation({
    mutationFn: () => api(`/subjects/${sid}/syllabus`, { method: "POST", json: { label, effective_year: year ? +year : null, text } }),
    onSuccess: () => { setText(""); setLabel(""); qc.invalidateQueries({ queryKey: ["syllabus", sid] }); },
  });
  const [date, setDate] = React.useState("");
  const patch = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/subjects/${sid}`, { method: "PATCH", json: body }), onSuccess: () => qc.invalidateQueries() });
  if (subject.isLoading) return <SkeletonBlock />;
  if (subject.error) return <ErrorState error={subject.error} />;
  const s = subject.data!;
  return (
    <>
      <PageHeader kicker="The Archive · subject" title={s.name}>{[s.code, s.institution, s.exam_schema_label].filter(Boolean).join(" · ")}</PageHeader>
      <div className="grid gap-10 xl:grid-cols-[1fr_380px]">
        <Section title="Syllabus versions">
          {syl.isLoading ? <SkeletonBlock /> : !syl.data?.length ? <p className="text-sm text-muted">No syllabus yet. Without one, PaperSignal discovers topics from the questions themselves; with one, every question is mapped to official units and topics.</p> : (
            <div className="space-y-8">
              {syl.data.map((v) => (
                <div key={v.id}>
                  <h3 className="h4">{v.label} <span className="text-sm font-normal text-muted">· effective {v.effective_year ?? "—"} · {v.source}</span></h3>
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    {v.units.map((u) => (
                      <div key={u.position} className="border-l-2 border-line-strong pl-3">
                        <div className="text-sm font-medium">{u.title}</div>
                        <ul className="mt-1 space-y-0.5 text-[13px] text-muted">{u.topics.map((t) => <li key={t.key}>{t.name}{t.hours ? <span className="num text-faint"> · {t.hours}h</span> : null}</li>)}</ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
        <aside className="space-y-6">
          {demo || s.is_demo ? <DemoReadOnly what="Editing the syllabus" /> : (
            <>
              <Panel className="space-y-3">
                <div className="text-sm font-medium">Exam date</div>
                <div className="flex gap-2"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /><Button onClick={() => patch.mutate({ exam_date: date ? new Date(date).toISOString() : null })} disabled={!date}>Save</Button></div>
                {s.exam_date && <p className="text-[12px] text-muted">Currently {new Date(s.exam_date).toLocaleDateString()}</p>}
              </Panel>
              <Panel className="space-y-3">
                <div className="text-sm font-medium">Add a syllabus version</div>
                <p className="text-[12.5px] text-muted">Paste the official syllabus. Lines like “UNIT I INTRODUCTION 9” start a unit; topics separated by commas, dashes or semicolons follow.</p>
                <div className="grid grid-cols-2 gap-2"><Input placeholder="Label, e.g. R2021" value={label} onChange={(e) => setLabel(e.target.value)} /><Input placeholder="Effective year" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))} /></div>
                <Textarea className="min-h-56 font-mono text-[12px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={"UNIT I  FOUNDATIONS  9\nPerceptron – activation functions – backpropagation\n\nUNIT II  TRAINING  9\n…"} />
                {add.error && <p className="text-sm text-danger">{err(add.error)}</p>}
                <Button variant="primary" onClick={() => add.mutate()} disabled={!label || text.length < 10 || add.isPending}>Parse and save</Button>
              </Panel>
            </>
          )}
        </aside>
      </div>
    </>
  );
}

/* ================================================================= Archive */
export function Archive() {
  const { subjectId, demo, base } = useWorkspace();
  const qc = useQueryClient();
  const papers = usePapers();
  const anyActive = papers.data?.some((p) => ACTIVE.includes(p.job?.state ?? p.status));
  React.useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => qc.invalidateQueries({ queryKey: ["papers", subjectId] }), 2500);
    return () => clearInterval(t);
  }, [anyActive, qc, subjectId]);
  const retry = useMutation({ mutationFn: (id: string) => api(`/papers/${id}/retry`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["papers"] }) });
  const del = useMutation({ mutationFn: (id: string) => api(`/papers/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries() });
  const analyse = useMutation({ mutationFn: () => api(`/subjects/${subjectId}/analyse`, { method: "POST" }), onSuccess: () => qc.invalidateQueries() });
  if (!subjectId) return <NoSubject />;
  const list = [...(papers.data ?? [])].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || (b.month ?? "").localeCompare(a.month ?? ""));
  return (
    <>
      <PageHeader kicker="The Archive" title="Your examination archive"
        actions={!demo && <><Button variant="quiet" onClick={() => analyse.mutate()} disabled={analyse.isPending}>{analyse.isPending ? "Queued…" : "Re-run analysis"}</Button><LinkButton href={`${base}/upload`} variant="primary"><IconUpload width={16} height={16} />Upload papers</LinkButton></>}>
        Original files stay private. Open any paper to compare the extracted questions with the page they came from.
      </PageHeader>
      {papers.isLoading ? <SkeletonBlock rows={8} /> : !list.length ? (
        <Empty title="No papers yet" action={<LinkButton href={`${base}/upload`} variant="primary">Upload past papers</LinkButton>}>PDF, scanned PDF, photos (JPG/PNG) or DOCX. Upload several at once.</Empty>
      ) : (
        <div className="overflow-x-auto border-y border-line">
          <table className="w-full min-w-[760px] text-[13.5px]">
            <thead className="bg-surface-2 text-left"><tr>{["Paper", "File", "Pages", "Extraction", "Status", ""].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {list.map((p) => {
                const st = p.job?.state ?? p.status;
                return (
                  <tr key={p.id} className="border-t border-line align-middle">
                    <td className="px-3 py-2.5"><Link href={`${base}/papers/${p.id}`} className="font-medium hover:underline">{p.label}</Link><div className="text-[12px] text-muted">{p.subject_code ?? ""} {p.total_marks ? `· ${p.total_marks} marks` : ""} {p.duration_minutes ? `· ${p.duration_minutes} min` : ""}</div></td>
                    <td className="px-3 py-2.5 font-mono text-[12px] text-muted">{p.filename}<br />{(p.size_bytes / 1024).toFixed(0)} KB · {p.mime.split("/")[1].replace("vnd.openxmlformats-officedocument.wordprocessingml.document", "docx")}</td>
                    <td className="num px-3 py-2.5">{p.page_count}{p.ocr_pages ? <span className="text-[11px] text-muted"> ({p.ocr_pages} OCR)</span> : null}</td>
                    <td className="px-3 py-2.5">{p.extraction_confidence != null ? <span className="num">{pct(p.extraction_confidence)}</span> : "—"}{p.warnings.length > 0 && <span className="block text-[11px] text-warn">{p.warnings.length} warning{p.warnings.length > 1 && "s"}</span>}</td>
                    <td className="px-3 py-2.5"><StatusBadge p={p} />{ACTIVE.includes(st) && p.job && <div className="mt-1 w-28"><ProgressBar value={p.job.progress} label={`${p.label} processing`} /></div>}{st === "failed" && p.job?.error && <div className="mt-1 max-w-[220px] text-[11px] text-danger">{p.job.error}</div>}</td>
                    <td className="px-3 py-2.5 text-right">
                      {!demo && st === "failed" && <Button size="sm" variant="quiet" onClick={() => retry.mutate(p.id)}>Retry</Button>}
                      {!demo && <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Delete ${p.label}? Its questions leave the analysis.`)) del.mutate(p.id); }}>Delete</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ================================================================= Upload */
type UploadRow = { name: string; size: number; state: "pending" | "reading" | "uploading" | "queued" | "duplicate" | "rejected" | "error"; error?: string; paperId?: string };
const ACCEPT = ".pdf,.png,.jpg,.jpeg,.docx";

export function Upload() {
  const { subjectId, demo, base } = useWorkspace();
  const qc = useQueryClient();
  const [rows, setRows] = React.useState<UploadRow[]>([]);
  const [files, setFiles] = React.useState<File[]>([]);
  const [drag, setDrag] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const abort = React.useRef<AbortController | null>(null);
  const jobs = useQuery({ queryKey: ["jobs", subjectId], queryFn: () => api<Job[]>(`/jobs?subject_id=${subjectId}`), enabled: !!subjectId && !demo, refetchInterval: (q) => (q.state.data?.some((j) => ACTIVE.includes(j.state)) ? 2000 : false) });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/jobs/${id}/cancel`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["jobs"] }) });
  const caps = useCapabilities(!demo);
  if (demo) return <><PageHeader kicker="The Archive" title="Upload papers" /><DemoReadOnly what="Uploading papers" /></>;
  if (!subjectId) return <NoSubject />;
  const maxMb = caps.data?.max_upload_mb ?? 20;
  const addFiles = (fl: FileList | File[]) => {
    const arr = Array.from(fl).slice(0, 20);
    setFiles((f) => [...f, ...arr].slice(0, 20));
    setRows((r) => [...r, ...arr.map((f) => ({ name: f.name, size: f.size, state: "pending" as const, error: f.size > maxMb * 1024 * 1024 ? `Larger than ${maxMb} MB` : undefined }))].slice(0, 20));
  };
  const setRow = (name: string, patch: Partial<UploadRow>) => setRows((r) => r.map((x) => (x.name === name ? { ...x, ...patch } : x)));
  // One request per file: serverless hosts cap request bodies (Vercel: 4.5 MB), and each file
  // gets its own result. When the server has no OCR engine, scanned pages and photos are read
  // in the browser first and their text is sent alongside the original file.
  const send = async () => {
    setBusy(true);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    const browserOcrNeeded = caps.data ? !caps.data.server_ocr : false;
    const done: string[] = [];
    try {
      for (const f of files) {
        if (signal.aborted) break;
        if (f.size > maxMb * 1024 * 1024) { setRow(f.name, { state: "rejected", error: `Larger than ${maxMb} MB` }); done.push(f.name); continue; }
        const fd = new FormData();
        fd.append("files", f);
        if (browserOcrNeeded) {
          setRow(f.name, { state: "reading", error: undefined });
          try {
            const { browserOcr } = await import("@/lib/browser-ocr");
            const ocr = await browserOcr(f, (m) => setRow(f.name, { error: m }));
            if (ocr) fd.append("ocr", JSON.stringify({ [f.name]: ocr }));
            setRow(f.name, { error: undefined });
          } catch {
            setRow(f.name, { error: "Could not read text in the browser; uploading the file anyway" });
          }
        }
        setRow(f.name, { state: "uploading" });
        try {
          const chunk = Math.floor((caps.data?.upload_chunk_mb ?? 0) * 1024 * 1024);
          if (chunk > 0 && f.size > chunk) {
            const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
            const n = Math.ceil(f.size / chunk);
            for (let i = 0; i < n; i++) {
              setRow(f.name, { error: `Sending part ${i + 1} of ${n}…` });
              const part = new FormData();
              part.append("upload_id", id);
              part.append("index", String(i));
              part.append("chunk", f.slice(i * chunk, (i + 1) * chunk), "part");
              await api(`/uploads/chunk`, { method: "POST", body: part, signal });
            }
            fd.delete("files");
            fd.append("upload_id", id);
            fd.append("upload_name", f.name);
            fd.append("upload_chunks", String(n));
            setRow(f.name, { error: undefined });
          }
          const res = await api<{ results: { filename: string; status: string; error?: string; paper?: Paper; paper_id?: string }[] }>(`/subjects/${subjectId}/papers`, { method: "POST", body: fd, signal });
          const m = res.results[0];
          setRow(f.name, m ? { state: m.status as UploadRow["state"], error: m.error, paperId: m.paper?.id ?? m.paper_id } : { state: "error", error: "No result" });
        } catch (e) {
          setRow(f.name, { state: "error", error: (e as Error).name === "AbortError" ? "Cancelled" : err(e, "Upload failed") });
        }
        done.push(f.name);
        qc.invalidateQueries({ queryKey: ["jobs"] });
      }
      setFiles((fs) => fs.filter((x) => !done.includes(x.name)));
      qc.invalidateQueries({ queryKey: ["papers"] });
    } finally { setBusy(false); }
  };
  const recent = (jobs.data ?? []).filter((j) => j.kind === "ingest" || j.kind === "analyse").slice(0, 12);
  return (
    <>
      <PageHeader kicker="The Archive" title="Upload past papers">PDFs, scanned PDFs, phone photos and Word files. Up to 20 files, {maxMb} MB and 60 pages each. Files are type-checked by content, parsed in an isolated process, and stored privately.</PageHeader>
      <div className="grid gap-10 xl:grid-cols-[1fr_420px]">
        <div>
          <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
            className={cx("grid min-h-[240px] cursor-pointer place-items-center border border-dashed p-8 text-center transition-colors", drag ? "border-accent bg-accent-soft" : "border-line-strong bg-surface hover:bg-surface-2")}>
            <div>
              <IconUpload width={28} height={28} className="mx-auto text-accent" />
              <p className="mt-3 text-lg">Drop papers here or <span className="link">choose files</span></p>
              <p className="mt-1 text-[13px] text-muted">PDF · JPG · PNG · DOCX</p>
            </div>
            <input type="file" multiple accept={ACCEPT} className="sr-only" onChange={(e) => e.target.files && addFiles(e.target.files)} />
          </label>
          {rows.length > 0 && (
            <ul className="mt-6 divide-y divide-line border-y border-line" aria-live="polite">
              {rows.map((r, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate">{r.name}</span><span className="text-[12px] text-muted">{(r.size / 1024).toFixed(0)} KB{r.error ? ` · ${r.error}` : ""}</span></span>
                  <span className="flex shrink-0 items-center gap-2">
                    {r.state === "queued" && r.paperId ? <Link href={`${base}/papers/${r.paperId}`}><Badge tone="accent">queued · open</Badge></Link> : <Badge tone={r.state === "rejected" || r.state === "error" ? "danger" : r.state === "duplicate" ? "warn" : "neutral"}>{r.state}</Badge>}
                    {r.state === "pending" && <button className="link text-[12px] text-muted" onClick={() => { setRows((x) => x.filter((_, j) => j !== i)); setFiles((f) => f.filter((x) => x.name !== r.name)); }}>Remove</button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2">
            <Button variant="primary" onClick={send} disabled={!files.length || busy}>{busy ? "Working…" : `Upload ${files.length || ""} file${files.length === 1 ? "" : "s"}`}</Button>
            {busy && <Button variant="ghost" onClick={() => abort.current?.abort()}>Cancel upload</Button>}
            {busy && <span className="self-center text-[12.5px] text-muted">Keep this page open until every file says queued.</span>}
            {!busy && rows.length > 0 && <Button variant="ghost" onClick={() => { setRows([]); setFiles([]); }}>Clear list</Button>}
          </div>
          <Notice className="mt-8" title="Only upload what you may use">Upload papers you have the right to use. Do not upload anything obtained by bypassing a portal’s access controls. Papers stay private unless you choose to share one to the Community Archive.</Notice>
        </div>
        <Section title="Processing">
          {!recent.length ? <p className="text-sm text-muted">Jobs appear here as files are processed.</p> : (
            <ul className="space-y-3">
              {recent.map((j) => (
                <li key={j.id} className="border border-line p-3 text-sm">
                  <div className="flex justify-between gap-2"><span>{j.kind === "analyse" ? "Analysis" : j.detail || "Document"}</span><Badge tone={j.state === "failed" ? "danger" : ACTIVE.includes(j.state) ? "gold" : "neutral"}>{STATE_LABEL[j.state] ?? j.state}</Badge></div>
                  {ACTIVE.includes(j.state) && <div className="mt-2"><ProgressBar value={j.progress} label="Job progress" /></div>}
                  {j.error && <p className="mt-1 text-[12px] text-danger">{j.error}</p>}
                  <div className="mt-1 flex justify-between text-[11px] text-faint"><span>attempt {j.attempts}/{j.max_attempts}</span>{ACTIVE.includes(j.state) && <button className="link" onClick={() => cancel.mutate(j.id)}>Cancel</button>}{j.paper_id && !ACTIVE.includes(j.state) && j.kind === "ingest" && <Link className="link" href={`${base}/papers/${j.paper_id}`}>Verify</Link>}</div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

/* ================================================================= Verification Studio */
export function PaperStudio() {
  const { paperId } = useParams<{ paperId: string }>();
  const { demo, base } = useWorkspace();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["paper", paperId], queryFn: () => api<PaperDetail>(`/papers/${paperId}`), refetchInterval: (x) => (x.state.data && ACTIVE.includes(x.state.data.job?.state ?? "") ? 2000 : false) });
  const [sel, setSel] = React.useState<string | null>(sp.get("q"));
  const [page, setPage] = React.useState(1);
  const [editing, setEditing] = React.useState<ExtractedQuestion | null>(null);
  const inv = () => { qc.invalidateQueries({ queryKey: ["paper", paperId] }); };
  const patchQ = useMutation({ mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api(`/questions/${id}`, { method: "PATCH", json: body }), onSuccess: inv });
  const merge = useMutation({ mutationFn: (id: string) => api(`/questions/${id}/merge-next`, { method: "POST" }), onSuccess: inv });
  const confirmAll = useMutation({ mutationFn: () => api(`/papers/${paperId}/confirm-all`, { method: "POST" }), onSuccess: () => { inv(); qc.invalidateQueries({ queryKey: ["papers"] }); } });
  const meta = useMutation({ mutationFn: (body: Record<string, unknown>) => api(`/papers/${paperId}`, { method: "PATCH", json: body }), onSuccess: inv });
  const d = q.data;
  const [pageSrc, setPageSrc] = React.useState<[unknown, unknown]>([null, null]);
  if (pageSrc[0] !== sel || pageSrc[1] !== d) {
    setPageSrc([sel, d]);
    const target = d?.questions.find((x) => x.id === sel);
    if (target?.page_number) setPage(target.page_number);
  }
  if (q.isLoading) return <SkeletonBlock rows={10} />;
  if (q.error) return <ErrorState error={q.error} />;
  const p = d!;
  const pg = p.pages.find((x) => x.page_number === page) ?? p.pages[0];
  const isImage = p.mime === "application/pdf" || p.mime.startsWith("image/");
  const imgUrl = p.file_url.replace("/file?", `/pages/${page}.png?`);
  const qs = p.questions.filter((x) => !x.container);
  const st = p.job?.state ?? p.status;
  const selQ = qs.find((x) => x.id === sel);
  const lowConf = qs.filter((x) => x.confidence < 0.7 || x.flags.length).length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line-strong pb-4">
        <div>
          <div className="kicker mb-1">Verification Studio</div>
          <h1 className="h3">{p.label} <span className="text-base text-muted">· {p.filename}</span></h1>
          <p className="mt-1 text-[13px] text-muted">{qs.length} questions · {p.page_count} pages{p.ocr_pages ? ` · ${p.ocr_pages} read by OCR` : ""} · extraction confidence {pct(p.extraction_confidence)} · {lowConf} flagged for review</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a className="inline-flex h-8 items-center border border-line px-3 text-[13px] hover:border-line-strong" href={p.file_url} target="_blank" rel="noreferrer">Open original</a>
          {!demo && !p.verified && <Button size="sm" variant="primary" onClick={() => confirmAll.mutate()} disabled={confirmAll.isPending}>Confirm all and mark verified</Button>}
          {p.verified && <Badge tone="accent">Verified</Badge>}
        </div>
      </div>
      {ACTIVE.includes(st) && <Notice className="mb-4" title={STATE_LABEL[st]}>Processing… {p.job?.detail}<div className="mt-2 max-w-sm"><ProgressBar value={p.job?.progress ?? 0} label="Processing" /></div></Notice>}
      {st === "failed" && <Notice tone="danger" className="mb-4" title="Processing failed">{p.job?.error}</Notice>}
      {p.warnings.length > 0 && <Notice tone="warn" className="mb-4" title="Extraction warnings">{p.warnings.join(" ")}</Notice>}
      <MetadataBar p={p} onSave={demo ? undefined : (b) => meta.mutate(b)} />

      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <section aria-label="Original document" className="min-w-0 lg:sticky lg:top-20 lg:self-start">
          <div className="mb-2 flex items-center justify-between text-[13px]">
            <span className="text-muted">Page {page} of {p.page_count} · {pg?.method === "ocr" ? `OCR (${pct(pg.ocr_confidence)} confidence)` : pg?.method ?? ""}</span>
            <span className="flex gap-1">{p.pages.map((x) => <button key={x.page_number} onClick={() => setPage(x.page_number)} aria-current={x.page_number === page} className={cx("h-7 min-w-7 border text-[12px]", x.page_number === page ? "border-line-strong bg-ink text-bg" : "border-line")}>{x.page_number}</button>)}</span>
          </div>
          <div className="relative max-h-[78vh] overflow-auto border border-line bg-white">
            {pg && !isImage && (
              <div className="space-y-1.5 px-8 py-8 font-serif text-[14px] leading-snug text-black">
                {pg.lines.map((l, i) => {
                  const hit = selQ && (selQ.text.startsWith(l.text.replace(/^\(?[a-z0-9]+[.)]\s*/i, "").slice(0, 24)) && l.text.length > 6);
                  return <p key={i} className={cx(hit && "bg-[#b99a60]/25 outline outline-1 outline-[#b99a60]")}>{l.text}</p>;
                })}
              </div>
            )}
            {pg && isImage && pg.width > 0 && (
              <div className="relative" style={{ aspectRatio: `${pg.width} / ${pg.height}` }}>
                {/* Short-lived signed page render with bbox overlays; next/image optimisation would cache the private URL. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imgUrl} alt={`Page ${page} of ${p.label}`} className="absolute inset-0 h-full w-full" />
                {qs.filter((x) => x.page_number === page && x.bbox).map((x) => (
                  <button key={x.id} onClick={() => setSel(x.id)} aria-label={`Select question ${x.number}`}
                    className={cx("absolute border transition-colors", sel === x.id ? "border-[#b99a60] bg-[#b99a60]/20" : "border-transparent hover:border-[#244d3d]/50 hover:bg-[#244d3d]/5")}
                    style={{ left: `${(x.bbox![0] / pg.width) * 100 - 0.5}%`, top: `${(x.bbox![1] / pg.height) * 100 - 0.3}%`, width: `${((x.bbox![2] - x.bbox![0]) / pg.width) * 100 + 1}%`, height: `${((x.bbox![3] - x.bbox![1]) / pg.height) * 100 + 0.6}%` }} />
                ))}
              </div>
            )}
          </div>
          {!isImage && <p className="mt-1 text-[11.5px] text-faint">Word documents have no fixed pages; this is the extracted text in reading order, with the selected question highlighted.</p>}
        </section>

        <section aria-label="Extracted questions" className="min-w-0">
          <ol className="divide-y divide-line border-y border-line">
            {qs.map((x, i) => (
              <li key={x.id} id={`q-${x.id}`} className={cx("py-3 pl-2", sel === x.id && "bg-accent-soft", x.excluded && "opacity-50")} onClick={() => setSel(x.id)}>
                <div className="flex items-start gap-3">
                  <span className="w-14 shrink-0 font-mono text-[12px] text-muted">{x.section ? `${x.section}·` : ""}{x.number}{x.alternative ? `(${x.alternative})` : ""}{x.sub_label ?? ""}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-snug">{x.text}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <Badge tone={x.marks == null ? "warn" : "neutral"}>{x.marks ?? "?"} marks{x.marks_source !== "explicit" ? ` · ${x.marks_source}` : ""}</Badge>
                      {x.intent && <Badge>{x.intent}</Badge>}
                      {x.confidence < 0.7 && <Badge tone="warn">confidence {pct(x.confidence)}</Badge>}
                      {x.flags.filter((f) => f !== "container").map((f) => <Badge key={f} tone="warn">{f.replace(/_/g, " ")}</Badge>)}
                      {x.confirmed && <Badge tone="accent">confirmed</Badge>}
                      {x.user_edited && <Badge tone="gold">edited</Badge>}
                    </div>
                  </div>
                  {!demo && (
                    <div className="flex shrink-0 flex-col items-end gap-1 text-[12px]">
                      <button className="link text-muted" onClick={(e) => { e.stopPropagation(); setEditing(x); }}>Edit</button>
                      {i < qs.length - 1 && <button className="link text-muted" onClick={(e) => { e.stopPropagation(); merge.mutate(x.id); }}>Merge ↓</button>}
                      <button className="link text-muted" onClick={(e) => { e.stopPropagation(); patchQ.mutate({ id: x.id, body: { excluded: !x.excluded } }); }}>{x.excluded ? "Include" : "Exclude"}</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!demo && <p className="mt-3 text-[12px] text-muted">Edits are kept across re-analysis. After verifying, the analysis reruns automatically.</p>}
          <p className="mt-2 text-[12px] text-muted"><Link className="link" href={`${base}/archive`}>Back to archive</Link></p>
        </section>
      </div>
      {editing && <EditQuestion q={editing} onClose={() => setEditing(null)} onSaved={inv} />}
    </>
  );
}

function MetadataBar({ p, onSave }: { p: PaperDetail; onSave?: (b: Record<string, unknown>) => void }) {
  const [edit, setEdit] = React.useState(false);
  const [f, setF] = React.useState({ year: p.year ?? "", month: p.month ?? "", subject_code: p.subject_code ?? "", total_marks: p.total_marks ?? "", duration_minutes: p.duration_minutes ?? "" });
  const conf = p.metadata_confidence as Record<string, number>;
  const fields: [keyof typeof f, string][] = [["year", "Year"], ["month", "Session"], ["subject_code", "Code"], ["total_marks", "Total marks"], ["duration_minutes", "Duration (min)"]];
  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border border-line bg-surface px-4 py-3 text-[13px]">
      {fields.map(([k, l]) => (
        <div key={k}>
          <div className="font-mono text-[10.5px] uppercase tracking-wider text-faint">{l}{conf?.[k] != null && conf[k] < 0.8 && <span className="text-warn"> · check</span>}</div>
          {edit ? <Input className="mt-1 h-8 w-28" value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} /> : <div className="mt-0.5">{String(p[k as keyof PaperDetail] ?? "—")}</div>}
        </div>
      ))}
      {onSave && (edit
        ? <div className="ml-auto flex gap-2"><Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Cancel</Button><Button size="sm" variant="primary" onClick={() => { onSave({ year: f.year ? +f.year : null, month: f.month || null, subject_code: f.subject_code || null, total_marks: f.total_marks ? +f.total_marks : null, duration_minutes: f.duration_minutes ? +f.duration_minutes : null }); setEdit(false); }}>Save</Button></div>
        : <button className="link ml-auto text-muted" onClick={() => setEdit(true)}>Edit details</button>)}
    </div>
  );
}

function EditQuestion({ q, onClose, onSaved }: { q: ExtractedQuestion; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = React.useState(q.text);
  const [marks, setMarks] = React.useState(q.marks == null ? "" : String(q.marks));
  const [splitAt, setSplitAt] = React.useState<number | null>(null);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const save = useMutation({ mutationFn: () => api(`/questions/${q.id}`, { method: "PATCH", json: { text, marks: marks === "" ? null : +marks, confirmed: true } }), onSuccess: () => { onSaved(); onClose(); } });
  const split = useMutation({ mutationFn: () => api(`/questions/${q.id}/split`, { method: "POST", json: { at: splitAt } }), onSuccess: () => { onSaved(); onClose(); } });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Edit question ${q.number}`} description="Correct the text or marks. To split, place the cursor where the second question begins." wide>
      <div className="space-y-4">
        <Field label="Question text"><Textarea ref={ref} className="min-h-40" value={text} onChange={(e) => setText(e.target.value)} onSelect={(e) => setSplitAt((e.target as HTMLTextAreaElement).selectionStart)} /></Field>
        <Field label="Marks"><Input type="number" min={0} max={100} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} className="w-32" /></Field>
        {(save.error || split.error) && <p className="text-sm text-danger">{err(save.error ?? split.error)}</p>}
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="quiet" disabled={!splitAt || splitAt <= 0 || splitAt >= text.length || text !== q.text || split.isPending} onClick={() => split.mutate()}>Split at cursor{splitAt ? ` (char ${splitAt})` : ""}</Button>
          <div className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending || text.trim().length < 1}>Save and confirm</Button></div>
        </div>
      </div>
    </Dialog>
  );
}
