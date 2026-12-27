import type { Metadata } from "next";
import Link from "next/link";
import { SignalField } from "@/components/landing/hero";
import { Intro } from "@/components/landing/intro";
import { FAQ_ITEMS } from "@/components/landing/faq-data";
import { EvidenceSection, Faq, FinalCta, FormatsPrivacy, Philosophy, Playground, ToolsTeaser } from "@/components/landing/sections";
import { Story } from "@/components/landing/story";

export const metadata: Metadata = {
  title: { absolute: "PaperSignal — Find the signal in the past" },
  alternates: { canonical: "/" },
};

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "SoftwareApplication", name: "PaperSignal", applicationCategory: "EducationalApplication", operatingSystem: "Web", url: SITE,
      description: "Academic intelligence for past examination papers: extraction, topic patterns, explainable study priorities and personalised plans." },
    { "@type": "FAQPage", mainEntity: FAQ_ITEMS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ],
};

export default function Landing() {
  return (
    <>
      <Intro />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="mx-auto grid max-w-[1240px] gap-12 px-5 pb-24 pt-14 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:pt-20" aria-labelledby="hero-h">
        <div>
          <p className="kicker">Academic intelligence <span className="text-faint">/</span> Built for the curious</p>
          <h1 id="hero-h" className="display mt-6 max-w-[11ch]">Find the signal in the past.</h1>
          <p className="mt-6 font-serif text-[clamp(1.35rem,1.15rem+0.8vw,1.9rem)] italic leading-snug text-muted">Your next exam deserves more than guesswork.</p>
          <p className="mt-6 max-w-[46ch] text-[17px] leading-relaxed text-muted">Transform years of examination papers into evidence-backed insights, meaningful topic patterns and a study strategy built around you.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex h-12 items-center bg-accent px-6 text-[15px] font-medium text-accent-contrast hover:brightness-110">Analyse your first paper</Link>
            <Link href="/demo/observatory" className="inline-flex h-12 items-center border border-line-strong px-6 text-[15px] hover:bg-ink hover:text-bg">Explore the Observatory</Link>
          </div>
          <p className="mt-6 text-[13px] text-faint">No predictions. Every insight links back to the questions it came from.</p>
        </div>
        <SignalField />
      </section>
      <Story />
      <Playground />
      <EvidenceSection />
      <FormatsPrivacy />
      <Philosophy />
      <ToolsTeaser />
      <Faq />
      <FinalCta />
    </>
  );
}
