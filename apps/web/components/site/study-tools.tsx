"use client";
import * as React from "react";
import { cx, inputCls } from "@/components/ui";

/* Free study tools that run entirely in the browser. Nothing here is sent to a server. */

const SCALE: [string, number][] = [["O", 10], ["A+", 9], ["A", 8], ["B+", 7], ["B", 6], ["C", 5], ["P", 4], ["F", 0]];
const NOTES_KEY = "papersignal.tools.notes";
const ROWS_KEY = "papersignal.tools.gpa";

type Row = { id: number; name: string; credits: string; grade: string };
const blank = (id: number): Row => ({ id, name: "", credits: "", grade: "O" });

function num(s: string) { const n = Number(s); return Number.isFinite(n) ? n : NaN; }
function fmt(n: number) { return Number.isFinite(n) ? n.toFixed(2) : "–"; }

function Card({ kicker, title, children, className }: { kicker: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx("border border-line-strong bg-surface p-6", className)} aria-label={title}>
      <p className="kicker">{kicker}</p>
      <h2 className="mt-2 font-serif text-[1.7rem] leading-tight">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Labeled({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor: string }) {
  return <label htmlFor={htmlFor} className="block text-[13px] text-muted"><span className="mb-1 block">{label}</span>{children}</label>;
}

function Result({ label, value, note, tone = "ink" }: { label: string; value: string; note?: string; tone?: "ink" | "warn" | "ok" }) {
  return (
    <div className="mt-5 border-t border-line pt-4" aria-live="polite">
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className={cx("mt-1 font-serif text-[2.4rem] leading-none", tone === "warn" ? "text-danger" : tone === "ok" ? "text-accent" : "text-ink")}>{value}</p>
      {note && <p className="mt-2 text-[13.5px] text-muted">{note}</p>}
    </div>
  );
}

export function GpaCalculator({ onGpa }: { onGpa?: (gpa: number, credits: number) => void }) {
  // This module is only rendered on the client (see study-tools-client.tsx), so reading storage here is safe.
  const [rows, setRows] = React.useState<Row[]>(() => {
    try { const saved = JSON.parse(localStorage.getItem(ROWS_KEY) ?? "null"); if (Array.isArray(saved) && saved.length) return saved as Row[]; } catch { /* ignore */ }
    return [blank(1), blank(2), blank(3)];
  });
  React.useEffect(() => { localStorage.setItem(ROWS_KEY, JSON.stringify(rows)); }, [rows]);

  const pts = Object.fromEntries(SCALE);
  const valid = rows.filter((r) => num(r.credits) > 0);
  const credits = valid.reduce((s, r) => s + num(r.credits), 0);
  const gpa = credits > 0 ? valid.reduce((s, r) => s + num(r.credits) * pts[r.grade], 0) / credits : NaN;
  React.useEffect(() => { onGpa?.(gpa, credits); }, [gpa, credits, onGpa]);
  const set = (id: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));

  return (
    <Card kicker="Semester" title="GPA calculator">
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_80px_90px_32px] gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-faint"><span>Course</span><span>Credits</span><span>Grade</span><span /></div>
        {rows.map((r, i) => (
          <div key={r.id} className="grid grid-cols-[1fr_80px_90px_32px] gap-2">
            <input aria-label={`Course ${i + 1} name`} className={inputCls} placeholder={`Course ${i + 1}`} value={r.name} onChange={(e) => set(r.id, "name", e.target.value)} />
            <input aria-label={`Course ${i + 1} credits`} className={inputCls} inputMode="decimal" placeholder="4" value={r.credits} onChange={(e) => set(r.id, "credits", e.target.value)} />
            <select aria-label={`Course ${i + 1} grade`} className={inputCls} value={r.grade} onChange={(e) => set(r.id, "grade", e.target.value)}>
              {SCALE.map(([g, p]) => <option key={g} value={g}>{g} ({p})</option>)}
            </select>
            <button type="button" aria-label={`Remove course ${i + 1}`} className="text-faint hover:text-ink disabled:opacity-30" disabled={rows.length <= 1} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>×</button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-[13.5px]">
        <button type="button" className="text-accent hover:underline" onClick={() => setRows((rs) => [...rs, blank(Math.max(0, ...rs.map((x) => x.id)) + 1)])}>+ Add course</button>
        <button type="button" className="text-muted hover:text-ink" onClick={() => setRows([blank(1), blank(2), blank(3)])}>Clear</button>
      </div>
      <Result label="Semester GPA" value={fmt(gpa)} note={credits > 0 ? `${credits} credits counted. Courses without credits are skipped.` : "Add credits for at least one course."} />
    </Card>
  );
}

export function CgpaCalculator({ semesterGpa, semesterCredits }: { semesterGpa: number; semesterCredits: number }) {
  const [prev, setPrev] = React.useState("");
  const [prevCredits, setPrevCredits] = React.useState("");
  const p = num(prev), pc = num(prevCredits);
  const ok = Number.isFinite(semesterGpa) && semesterCredits > 0;
  const base = p >= 0 && pc >= 0 && prev !== "" && prevCredits !== "";
  const cgpa = ok ? (base ? (p * pc + semesterGpa * semesterCredits) / (pc + semesterCredits) : semesterGpa) : NaN;
  return (
    <Card kicker="Overall" title="CGPA after this semester">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labeled label="CGPA so far" htmlFor="cg-prev"><input id="cg-prev" className={inputCls} inputMode="decimal" placeholder="8.20" value={prev} onChange={(e) => setPrev(e.target.value)} /></Labeled>
        <Labeled label="Credits completed so far" htmlFor="cg-pc"><input id="cg-pc" className={inputCls} inputMode="decimal" placeholder="60" value={prevCredits} onChange={(e) => setPrevCredits(e.target.value)} /></Labeled>
      </div>
      <p className="mt-3 text-[13.5px] text-muted">Uses the semester GPA from the calculator{ok ? ` (${fmt(semesterGpa)} over ${semesterCredits} credits)` : ""}. Leave both fields empty if this is your first semester.</p>
      <Result label="New CGPA" value={fmt(cgpa)} />
    </Card>
  );
}

export function GradePredictor() {
  const [cur, setCur] = React.useState("");
  const [done, setDone] = React.useState("");
  const [next, setNext] = React.useState("");
  const [target, setTarget] = React.useState("");
  const c = num(cur), d = num(done), n = num(next), t = num(target);
  const ready = [cur, done, next, target].every((s) => s !== "") && d >= 0 && n > 0;
  const need = ready ? (t * (d + n) - c * d) / n : NaN;
  let tone: "ink" | "warn" | "ok" = "ink", note = "Fill in all four fields.";
  if (ready) {
    if (need > 10) { tone = "warn"; note = "Above 10, so this target is out of reach in one semester. Try spreading it over more semesters."; }
    else if (need <= 0) { tone = "ok"; note = "You are already above this target. Any passing GPA keeps you there."; }
    else { const g = SCALE.find(([, p]) => p <= need) ?? SCALE[SCALE.length - 1]; const up = [...SCALE].reverse().find(([, p]) => p >= need); note = `That is an average of about ${up ? up[0] : g[0]} across ${n} credits.`; }
  }
  return (
    <Card kicker="Planning" title="What GPA do I need?">
      <div className="grid gap-3 sm:grid-cols-2">
        <Labeled label="Current CGPA" htmlFor="gp-c"><input id="gp-c" className={inputCls} inputMode="decimal" placeholder="7.80" value={cur} onChange={(e) => setCur(e.target.value)} /></Labeled>
        <Labeled label="Credits completed" htmlFor="gp-d"><input id="gp-d" className={inputCls} inputMode="decimal" placeholder="80" value={done} onChange={(e) => setDone(e.target.value)} /></Labeled>
        <Labeled label="Credits next semester" htmlFor="gp-n"><input id="gp-n" className={inputCls} inputMode="decimal" placeholder="22" value={next} onChange={(e) => setNext(e.target.value)} /></Labeled>
        <Labeled label="Target CGPA" htmlFor="gp-t"><input id="gp-t" className={inputCls} inputMode="decimal" placeholder="8.00" value={target} onChange={(e) => setTarget(e.target.value)} /></Labeled>
      </div>
      <Result label="GPA needed next semester" value={ready ? (need > 10 ? "> 10" : need <= 0 ? "Done" : fmt(need)) : "–"} note={note} tone={tone} />
    </Card>
  );
}

const PRESETS: [string, number][] = [["Focus 25", 25], ["Focus 50", 50], ["Break 5", 5], ["Break 15", 15]];

export function FocusTimer() {
  const [len, setLen] = React.useState(25);
  const [left, setLeft] = React.useState(25 * 60);
  const [running, setRunning] = React.useState(false);
  const [rounds, setRounds] = React.useState(0);
  const endRef = React.useRef(0);
  React.useEffect(() => {
    if (!running) return;
    endRef.current = Date.now() + left * 1000;
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.round((endRef.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { setRunning(false); if (len >= 25) setRounds((r) => r + 1); }
    }, 250);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  React.useEffect(() => { if (running) document.title = `${mm}:${ss} · Focus`; else document.title = "Study tools · PaperSignal"; }, [running, mm, ss]);
  const pick = (m: number) => { setRunning(false); setLen(m); setLeft(m * 60); };
  return (
    <Card kicker="Focus" title="Focus timer">
      <div className="flex flex-wrap gap-2">{PRESETS.map(([l, m]) => <button key={l} type="button" aria-pressed={len === m} onClick={() => pick(m)} className={cx("h-8 border px-3 text-[13px]", len === m ? "border-ink bg-ink text-bg" : "border-line-strong hover:bg-ink hover:text-bg")}>{l}</button>)}</div>
      <p className="mt-6 text-center font-mono text-[clamp(3.5rem,2.5rem+4vw,5.5rem)] leading-none tabular-nums" role="timer" aria-live="off">{mm}:{ss}</p>
      <div className="mt-6 flex justify-center gap-3">
        <button type="button" onClick={() => (left === 0 ? (setLeft(len * 60), setRunning(true)) : setRunning((r) => !r))} className="inline-flex h-11 items-center bg-accent px-6 text-[14px] font-medium text-accent-contrast hover:brightness-110">{running ? "Pause" : left === len * 60 || left === 0 ? "Start" : "Resume"}</button>
        <button type="button" onClick={() => pick(len)} className="inline-flex h-11 items-center border border-line-strong px-5 text-[14px] hover:bg-ink hover:text-bg">Reset</button>
      </div>
      <p className="mt-4 text-center text-[13px] text-muted">{rounds ? `${rounds} focus ${rounds === 1 ? "session" : "sessions"} finished in this visit.` : "Work in short blocks with breaks in between."}</p>
    </Card>
  );
}

export function QuickNotes() {
  const [text, setText] = React.useState(() => localStorage.getItem(NOTES_KEY) ?? "");
  const [saved, setSaved] = React.useState<string | null>(null);
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) { first.current = false; return; }
    const id = window.setTimeout(() => { localStorage.setItem(NOTES_KEY, text); setSaved(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })); }, 400);
    return () => window.clearTimeout(id);
  }, [text]);
  return (
    <Card kicker="Scratchpad" title="Quick notes">
      <label htmlFor="qn" className="sr-only">Quick notes</label>
      <textarea id="qn" value={text} onChange={(e) => setText(e.target.value)} rows={9} placeholder="Formulas to remember, doubts for class, a to-do for tonight…" className={cx(inputCls, "h-auto resize-y py-2 leading-relaxed")} />
      <div className="mt-2 flex items-center justify-between text-[13px] text-muted">
        <span>{saved ? `Saved in this browser at ${saved}` : "Saved only in this browser."}</span>
        <span>{text.trim() ? text.trim().split(/\s+/).length : 0} words</span>
      </div>
    </Card>
  );
}

export function StudyTools() {
  const [g, setG] = React.useState<{ gpa: number; credits: number }>({ gpa: NaN, credits: 0 });
  const onGpa = React.useCallback((gpa: number, credits: number) => setG({ gpa, credits }), []);
  return (
    <div className="mx-auto grid max-w-[1240px] gap-6 border-t border-line px-5 py-14 sm:px-8 lg:grid-cols-2 lg:items-start">
      <GpaCalculator onGpa={onGpa} />
      <div className="grid gap-6">
        <CgpaCalculator semesterGpa={g.gpa} semesterCredits={g.credits} />
        <GradePredictor />
      </div>
      <FocusTimer />
      <QuickNotes />
    </div>
  );
}
