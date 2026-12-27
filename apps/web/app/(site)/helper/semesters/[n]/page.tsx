import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubjectBrowser } from "@/components/helper/browser";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";
import { branchIndex, ROMAN, semester, subjectIndex } from "@/lib/helper";

type P = { params: Promise<{ n: string }> };
export function generateStaticParams() { return [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ n: String(n) })); }
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { n } = await params;
  return { title: `Semester ${ROMAN[Number(n) - 1] ?? n} · The Helper`, alternates: { canonical: `/helper/semesters/${n}` } };
}

export default async function SemesterPage({ params }: P) {
  const n = Number((await params).n);
  const s = semester(n);
  if (!s) notFound();
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 sm:px-8">
        <Crumbs items={[["The Helper", "/helper"], ["Semesters", "/helper/semesters"], [`Semester ${ROMAN[n - 1]}`]]} />
        <p className="kicker mt-8">Semester {ROMAN[n - 1]}</p>
        <h1 className="display mt-4 max-w-[14ch]">Your semester, subject by subject.</h1>
        <p className="mt-5 max-w-[52ch] text-[17px] text-muted">Notes, papers and study resources, organized for you.</p>
        {n === 1 && (
          <div className="mt-8 border-l-2 border-gold bg-surface px-5 py-4">
            <p className="kicker">New · 2026 regulation</p>
            <p className="mt-1 font-serif text-[1.35rem]">Semester 1 on the 2026 syllabus?</p>
            <p className="mt-1 text-[15px] text-muted">Real CT1 and CT2 papers from 2026, unit PPTs, videos and Prep Kits for Maths, Physics, Chemistry, BEEE, PPS, English and more.</p>
            <Link href="/helper/ct-papers" className="mt-3 inline-block text-[14px] text-accent hover:underline">Open 2026 Regulation</Link>
          </div>
        )}
      </section>
      <section className="mx-auto max-w-[1240px] border-t border-line px-5 py-12 sm:px-8">
        <SubjectBrowser rows={subjectIndex(n)} branches={branchIndex()} semester={n} />
      </section>
      <HelperFootnote />
    </>
  );
}
