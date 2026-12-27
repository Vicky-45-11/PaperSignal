import type { Metadata } from "next";
import Link from "next/link";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";
import { ctPapers, fileUrl } from "@/lib/helper";

export const metadata: Metadata = { title: "CT Papers · The Helper", description: "All 2026 CT1 and CT2 papers for Semester 1, in one list.", alternates: { canonical: "/helper/ct-papers" } };

export default function CtPapers() {
  const total = ctPapers.reduce((s, c) => s + c.groups.reduce((t, g) => t + g.papers.length, 0), 0);
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 sm:px-8">
        <Crumbs items={[["The Helper", "/helper"], ["Resources", "/helper/semesters"], ["CT Papers"]]} />
        <p className="kicker mt-8">Semester 1 · 2026 regulation</p>
        <h1 className="display mt-4 max-w-[12ch]">All CT papers. One list.</h1>
        <p className="mt-5 max-w-[52ch] text-[17px] text-muted"><strong className="text-ink">{total}</strong> real papers from 2026 in <strong className="text-ink">{ctPapers.length}</strong> subjects. Tap your subject, then tap a paper to open it.</p>
        <ol className="mt-8 flex flex-wrap gap-2">
          {ctPapers.map((c, i) => <li key={c.id}><a href={`#${c.id}`} className="inline-flex items-center gap-2 border border-line-strong px-3 py-1.5 text-[13.5px] hover:bg-ink hover:text-bg"><span className="font-mono text-[11px] text-faint">{i + 1}</span>{c.name}<span className="font-mono text-[11px] text-faint">{c.groups.reduce((t, g) => t + g.papers.length, 0)}</span></a></li>)}
        </ol>
      </section>
      <ol className="mx-auto max-w-[1240px] space-y-6 border-t border-line px-5 py-12 sm:px-8">
        {ctPapers.map((c, i) => (
          <li key={c.id} id={c.id} className="scroll-mt-24 border border-line-strong bg-surface p-6">
            <div className="flex items-start gap-4">
              <span aria-hidden="true" className="font-mono text-[13px] text-faint">{i + 1}</span>
              <div><h2 className="font-serif text-[1.6rem] leading-tight">{c.name}</h2><p className="mt-1 text-[13.5px] text-muted"><span className="font-mono">{c.code}</span> · {c.groups.reduce((t, g) => t + g.papers.length, 0)} papers</p></div>
            </div>
            <div className="mt-5 grid gap-6 md:grid-cols-2">
              {c.groups.map((g) => (
                <div key={g.t}>
                  <h3 className="kicker">{g.t} <small className="text-faint">({g.papers.length})</small></h3>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {g.papers.map((p, j) => <li key={p.u + j}><a href={fileUrl(p.u)} target="_blank" rel="noopener noreferrer" className="inline-flex border border-line-strong bg-bg px-3 py-1.5 text-[13.5px] hover:bg-ink hover:text-bg">{p.n} ↗</a></li>)}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-4 text-[14px]"><Link href="/helper/semesters/1" className="text-accent hover:underline">Notes and older papers</Link><Link href="/helper/kits" className="text-accent hover:underline">Answers in the Prep Kit</Link></div>
          </li>
        ))}
      </ol>
      <HelperFootnote />
    </>
  );
}
