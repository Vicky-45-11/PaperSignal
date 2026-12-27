import type { Metadata } from "next";
import { Callout, CtaStrip, PageIntro } from "@/components/site/page-kit";
import { StudyToolsClient } from "@/components/site/study-tools-client";

export const metadata: Metadata = {
  title: "Study tools",
  description: "Free GPA and CGPA calculator, a target-grade planner, a focus timer and quick notes. No account needed, nothing leaves your browser.",
  alternates: { canonical: "/tools" },
};

export default function Tools() {
  return (
    <>
      <PageIntro kicker="Free study tools" title="Small tools for a busy semester.">
        <p>Work out your GPA and CGPA, see what you need next semester to reach a target, and keep a timer and notes beside you while you revise. No account needed, and everything stays in your browser.</p>
      </PageIntro>
      <StudyToolsClient />
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <Callout title="Check your own regulations" tone="gold">These calculators use a common 10-point scale (O = 10, A+ = 9, A = 8, B+ = 7, B = 6, C = 5, P = 4, F = 0) and credit-weighted averages. Universities differ in grade points, rounding and how failed or repeated courses count, so treat the numbers as a planning guide and use your official grade sheet for anything that matters.</Callout>
      </div>
      <CtaStrip />
    </>
  );
}
