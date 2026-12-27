"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { cx, inputCls } from "@/components/ui";
import type { SubjectIndexRow } from "@/lib/helper";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

export function SubjectBrowser({ rows, branches, semester }: { rows: SubjectIndexRow[]; branches: { id: string; label: string; subjects: string[] }[]; semester?: number }) {
  const router = useRouter();
  const [q, setQ] = React.useState("");
  const [branch, setBranch] = React.useState("");
  const b = branches.find((x) => x.id === branch);
  const allow = b ? new Set(b.subjects) : null;
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!allow || allow.has(`${r.n}|${r.name}`)) && (!needle || r.name.toLowerCase().includes(needle) || r.codes.some((c) => c.toLowerCase().includes(needle))));
  return (
    <div>
      <div className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr]">
        <label className="block text-[13px] text-muted"><span className="mb-1 block">Search subjects</span><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or course code" /></label>
        <label className="block text-[13px] text-muted"><span className="mb-1 block">Choose semester</span>
          <select className={inputCls} value={semester ?? ""} onChange={(e) => router.push(e.target.value ? `/helper/semesters/${e.target.value}` : "/helper/semesters")}>
            <option value="">All semesters</option>
            {ROMAN.map((r, i) => <option key={r} value={i + 1}>Semester {r}</option>)}
          </select>
        </label>
        <label className="block text-[13px] text-muted"><span className="mb-1 block">Choose branch</span>
          <select className={inputCls} value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">All branches</option>
            {branches.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex items-center justify-between text-[13.5px] text-muted">
        <p aria-live="polite">{shown.length} {shown.length === 1 ? "subject" : "subjects"} found.</p>
        {(q || branch) && <button type="button" className="hover:text-ink" onClick={() => { setQ(""); setBranch(""); }}>Clear</button>}
      </div>
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {shown.slice(0, 400).map((r) => (
          <li key={`${r.n}-${r.slug}`}>
            <Link href={`/helper/semesters/${r.n}/${r.slug}`} className="group flex items-center justify-between gap-4 py-4 hover:bg-surface">
              <span className="min-w-0">
                <b className="block font-serif text-[1.25rem] font-normal leading-tight">{r.name}</b>
                <small className="mt-1 block text-[13px] text-muted">
                  {r.codes.length > 0 && <span className="mr-2 font-mono text-[12px] text-faint">{r.codes.join(" · ")}</span>}
                  {semester ? "" : `Semester ${ROMAN[r.n - 1]} · `}{r.count ? `${r.count} ${r.count === 1 ? "resource" : "resources"}` : "Notes, papers and study resources"}
                </small>
              </span>
              <span className="shrink-0 border border-line-strong px-3 py-1.5 text-[13px] group-hover:bg-ink group-hover:text-bg">Open subject</span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length > 400 && <p className="mt-4 text-[13.5px] text-muted">Showing the first 400. Search or pick a semester to narrow it down.</p>}
      {shown.length === 0 && <p className="py-10 text-center text-muted">No subjects match. Try another name, code or branch.</p>}
    </div>
  );
}

type Item = { n: string; u: string; c?: string };
const TABS: [string, string][] = [["pyqs", "Previous year papers"], ["notes", "Notes & resources"], ["strategies", "Exam strategies"], ["syllabus", "Syllabus"]];

export function ResourceTabs({ pyqs, notes, strategies, syllabus, origin }: { pyqs: Item[]; notes: Item[]; strategies: Item[]; syllabus: string | null; origin: string }) {
  const lists: Record<string, Item[]> = { pyqs, notes, strategies, syllabus: syllabus ? [{ n: "Syllabus", u: syllabus }] : [] };
  const [tab, setTab] = React.useState("pyqs");
  const [q, setQ] = React.useState("");
  const [sort, setSort] = React.useState("orig");
  let items = lists[tab].filter((x) => !q.trim() || x.n.toLowerCase().includes(q.trim().toLowerCase()));
  if (sort !== "orig") items = [...items].sort((a, b) => (sort === "az" ? 1 : -1) * a.n.localeCompare(b.n));
  const href = (u: string) => (u.startsWith("http") ? u : origin + u);
  return (
    <div>
      <div role="tablist" aria-label="Resource category" className="flex flex-wrap gap-2 border-b border-line pb-3">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("h-9 border px-3 text-[13.5px]", tab === k ? "border-ink bg-ink text-bg" : "border-line-strong hover:bg-surface")}>
            {l} <span className="ml-1 font-mono text-[11px] opacity-70">{lists[k].length}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-5">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <label className="block text-[13px] text-muted"><span className="mb-1 block">Search this category</span><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a paper or resource" /></label>
          <label className="block text-[13px] text-muted"><span className="mb-1 block">Sort resources</span>
            <select className={inputCls} value={sort} onChange={(e) => setSort(e.target.value)}><option value="orig">Original order</option><option value="az">Name (A → Z)</option><option value="za">Name (Z → A)</option></select>
          </label>
        </div>
        {items.length === 0 ? (
          <p className="py-10 text-center text-muted">{lists[tab].length ? "Nothing matches that search." : "No resources in this category yet."}</p>
        ) : (
          <ul className="mt-5 grid gap-3 md:grid-cols-2">
            {items.map((x, i) => (
              <li key={`${x.u}-${i}`}>
                <a href={href(x.u)} target="_blank" rel="noopener noreferrer" className="group block h-full border border-line-strong bg-bg p-4 hover:bg-surface">
                  <span className="block font-medium text-ink">{x.n}</span>
                  <span className="mt-1 block text-[13px] text-muted">Document · Open in reader ↗{x.c ? ` · Contributed by ${x.c}` : ""}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
