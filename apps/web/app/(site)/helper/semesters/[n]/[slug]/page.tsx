import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ResourceTabs } from "@/components/helper/browser";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";
import { fileUrl, HELPER_ORIGIN, ROMAN, subject } from "@/lib/helper";

type P = { params: Promise<{ n: string; slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { n, slug } = await params;
  const s = subject(Number(n), slug);
  return s ? { title: `${s.name} · The Helper`, description: `PYQs, notes and study resources for ${s.name}.`, alternates: { canonical: `/helper/semesters/${n}/${slug}` } } : {};
}

export default async function SubjectPage({ params }: P) {
  const { n: ns, slug } = await params;
  const n = Number(ns);
  const s = subject(n, slug);
  if (!s) notFound();
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 sm:px-8">
        <Crumbs items={[["Resources", "/helper/semesters"], [`Semester ${n}`, `/helper/semesters/${n}`], [s.name]]} />
        <h1 className="mt-8 max-w-[22ch] font-serif text-[clamp(2.4rem,1.7rem+3vw,4.4rem)] leading-[1.03]">{s.name}<span className="text-accent">.</span></h1>
        {s.codes.length > 0 && <p className="mt-3 text-[15px] text-muted">Course code <strong className="font-mono text-ink">{s.codes.join(" · ")}</strong></p>}
        <p className="mt-4 max-w-[52ch] text-[17px] text-muted"><strong className="text-ink">Find PYQs, notes and other study resources</strong> for this subject, all in one place.</p>
        {s.syllabus && (
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-line-strong bg-surface p-5">
            <div><p className="font-serif text-[1.3rem]">Syllabus</p><p className="text-[14px] text-muted">Quickly view the syllabus for this subject.</p></div>
            <a href={fileUrl(s.syllabus)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center border border-line-strong px-4 text-[14px] hover:bg-ink hover:text-bg">Open syllabus ↗</a>
          </div>
        )}
      </section>
      <section className="mx-auto max-w-[1240px] border-t border-line px-5 py-12 sm:px-8">
        <h2 className="h2 mb-6">In this subject</h2>
        <ResourceTabs pyqs={s.pyqs} notes={s.notes} strategies={s.strategies} syllabus={s.syllabus} origin={HELPER_ORIGIN} />
        <div className="mt-12 border-t border-line pt-8">
          <p className="font-serif text-[1.4rem]">Have a resource to share?</p>
          <p className="mt-1 text-[15px] text-muted">Good resources get better when we build them together.</p>
          <Link href="/help#feedback" className="mt-3 inline-block text-[14px] text-accent hover:underline">Share feedback</Link>
        </div>
      </section>
      <HelperFootnote />
    </>
  );
}
