import type { Metadata } from "next";
import Link from "next/link";
import { SubjectBrowser } from "@/components/helper/browser";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";
import { branchIndex, ROMAN, semesters, subjectIndex } from "@/lib/helper";

export const metadata: Metadata = { title: "Resources · The Helper", description: "Notes, PYQs and study resources for every SRMIST semester, subject by subject.", alternates: { canonical: "/helper/semesters" } };

export default function Semesters() {
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 sm:px-8">
        <Crumbs items={[["The Helper", "/helper"], ["Resources"]]} />
        <h1 className="display mt-6 max-w-[14ch]">Your semester, subject by subject.</h1>
        <p className="mt-5 max-w-[52ch] text-[17px] text-muted">Notes, papers and study resources, organized for you.</p>
        <ul className="mt-10 grid grid-cols-2 gap-px border border-line-strong bg-line-strong sm:grid-cols-4">
          {semesters.map((s) => (
            <li key={s.n}><Link href={`/helper/semesters/${s.n}`} className="block bg-bg p-5 hover:bg-surface"><span className="font-mono text-[13px] text-faint">{String(s.n).padStart(2, "0")}</span><span className="mt-1 block font-serif text-[1.4rem]">Semester {ROMAN[s.n - 1]}</span><span className="text-[13px] text-muted">{s.subjects.length} subjects</span></Link></li>
          ))}
        </ul>
      </section>
      <section className="mx-auto max-w-[1240px] border-t border-line px-5 py-12 sm:px-8">
        <h2 className="h2 mb-6">Find a subject, note or paper</h2>
        <SubjectBrowser rows={subjectIndex()} branches={branchIndex()} />
      </section>
      <HelperFootnote />
    </>
  );
}
