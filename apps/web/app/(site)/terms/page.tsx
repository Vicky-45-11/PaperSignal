import type { Metadata } from "next";
import { DocLayout, H2, PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = { title: "Terms", description: "The terms for using PaperSignal.", alternates: { canonical: "/terms" } };

const TOC = [{ id: "service", label: "The service" }, { id: "content", label: "Your content" }, { id: "use", label: "Acceptable use" }, { id: "advice", label: "No guarantees about exams" }, { id: "availability", label: "Availability" }, { id: "changes", label: "Changes" }];

export default function Terms() {
  return (
    <>
      <PageIntro kicker="Terms of use" title="Plain terms for a study tool.">
        <p>Last updated 27 December 2026. These terms are a starting point for whoever operates a PaperSignal deployment and should be reviewed for the jurisdiction it serves.</p>
      </PageIntro>
      <DocLayout toc={TOC}>
        <H2 id="service">The service</H2>
        <p>PaperSignal analyses examination papers you upload and presents historical patterns, study priorities and practice tools. Creating an account means you accept these terms and the privacy policy.</p>
        <H2 id="content">Your content</H2>
        <p>You keep all rights to what you upload. You give PaperSignal permission to store and process it only to provide the service to you. Upload only papers you have the right to use. Sharing to the Community Archive requires that you have the right to share the paper, and shared papers may be removed after review.</p>
        <H2 id="use">Acceptable use</H2>
        <ul>
          <li>Do not upload material obtained by bypassing access controls, or confidential papers for exams that have not yet taken place.</li>
          <li>Do not attempt to access other people&apos;s data, overload the service, or probe it for vulnerabilities without permission.</li>
          <li>Do not use PaperSignal to help anyone cheat in an assessment.</li>
        </ul>
        <H2 id="advice">No guarantees about exams</H2>
        <p>PaperSignal describes the past. It does not know, and does not claim to know, what any future exam will contain. Signal Scores, plans and readiness indicators are aids to your judgement, not promises of results. Advisory feedback on answers is not an examiner&apos;s mark.</p>
        <H2 id="availability">Availability</H2>
        <p>The service is provided as is. We work to keep it available and your data safe, but cannot guarantee uninterrupted service. Keep your own copies of important files.</p>
        <H2 id="changes">Changes</H2>
        <p>If these terms change materially, signed-in users will be told before the change takes effect.</p>
      </DocLayout>
    </>
  );
}
