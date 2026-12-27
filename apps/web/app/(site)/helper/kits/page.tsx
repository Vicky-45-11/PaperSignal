import type { Metadata } from "next";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";
import { HELPER_ORIGIN } from "@/lib/helper";

export const metadata: Metadata = { title: "Prep Kits · The Helper", description: "End-sem Prep Kits and ENDGAME mock papers from The Helper.", alternates: { canonical: "/helper/kits" } };

export default function Kits() {
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-12 pt-12 sm:px-8">
        <Crumbs items={[["The Helper", "/helper"], ["Prep Kits"]]} />
        <p className="kicker mt-8">New · End-sem Prep Kits</p>
        <h1 className="display mt-4 max-w-[13ch]">Exam close? Study what comes.</h1>
        <p className="mt-5 max-w-[52ch] text-[17px] text-muted">Each kit turns past end-sem papers into one revision plan for your subject. Even if you are starting from zero, you know exactly where to begin.</p>
      </section>
      <div className="mx-auto grid max-w-[1240px] gap-6 border-t border-line px-5 py-12 sm:px-8 lg:grid-cols-2">
        <section className="border border-line-strong bg-surface p-8">
          <h2 className="font-serif text-[2rem] leading-tight">What&apos;s in a kit</h2>
          <ul className="mt-5 list-disc space-y-2 pl-5 text-[15.5px]">
            <li>Topics starred by how often they came in past papers</li>
            <li>Worked answers for short and long questions (first years: new 2026 pattern)</li>
            <li>Unit-wise notes, key formulas and practice questions</li>
          </ul>
          <p className="mt-6 text-[15px]"><strong>₹25 per subject</strong> <span className="text-muted">· surge pricing</span></p>
          <p className="mt-3 border-l-2 border-gold bg-bg px-4 py-3 text-[14px] text-muted"><strong className="text-ink">Surge pricing.</strong> Thank you for the huge response! Our servers are under very high load right now, so every Prep Kit is ₹25 for now.</p>
        </section>
        <section className="border border-line-strong bg-surface p-8">
          <p className="kicker">Prep Kits</p>
          <h2 className="mt-2 font-serif text-[2rem] leading-tight">ENDGAME mock papers</h2>
          <p className="mt-4 text-[15.5px] text-muted">3 to 5 mock end-sem papers for each subject, set the way SRM sets them. Each one comes with its answer key.</p>
          <ul className="mt-5 space-y-2 text-[15px]">
            <li>20 MCQs, 5 eight-markers, 1 fifteen-marker. 75 marks, 3 hours.</li>
            <li>Next to each question: the paper it came in, or NEW.</li>
            <li>Out now for TBVP, Discrete Maths, NMA, COA, DSA, OS, FLA and CN.</li>
          </ul>
          <p className="mt-5 text-[13.5px] text-muted">Bought the kit already? Open it, the papers are there.</p>
        </section>
      </div>
      <section className="mx-auto max-w-[1240px] px-5 pb-12 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border border-line-strong p-6">
          <p className="max-w-[60ch] text-[15px] text-muted">Kits are sold and delivered by The Helper, with a quick email login. PaperSignal does not take payments, so buying and opening a kit happens on The Helper.</p>
          <a href={`${HELPER_ORIGIN}/kits`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center bg-accent px-5 text-[14px] font-medium text-accent-contrast hover:brightness-110">Get your Prep Kit ↗</a>
        </div>
      </section>
      <HelperFootnote />
    </>
  );
}
