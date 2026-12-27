import Link from "next/link";
import type { Metadata } from "next";
import { Callout, DocLayout, H2, PageIntro } from "@/components/site/page-kit";

export const metadata: Metadata = { title: "Privacy", description: "What PaperSignal stores, why, who can see it, and how to export or delete it.", alternates: { canonical: "/privacy" } };

const TOC = [{ id: "summary", label: "Summary" }, { id: "collect", label: "What we store" }, { id: "use", label: "How it is used" }, { id: "access", label: "Who can see it" }, { id: "ai", label: "Language models" }, { id: "rights", label: "Export and deletion" }, { id: "minors", label: "Younger students" }, { id: "contact", label: "Contact" }];

export default function Privacy() {
  return (
    <>
      <PageIntro kicker="Privacy" title="Your papers stay yours.">
        <p>Last updated 27 December 2026. This describes how the PaperSignal software behaves. Whoever operates a PaperSignal deployment is responsible for it and should review this policy before launch.</p>
      </PageIntro>
      <DocLayout toc={TOC}>
        <H2 id="summary">Summary</H2>
        <ul>
          <li>Your documents are private by default and visible only to you.</li>
          <li>We do not sell data and do not use your documents to advertise to you.</li>
          <li>You can export everything or delete everything from your account page at any time.</li>
        </ul>
        <H2 id="collect">What we store</H2>
        <ul>
          <li><strong>Account:</strong> email address, a password hash (Argon2id; we never store your password), display name, and preferences such as theme and score weights.</li>
          <li><strong>Documents:</strong> the files you upload, the text and questions extracted from them, and your corrections.</li>
          <li><strong>Learning activity:</strong> study plans, flashcard reviews, mock attempts and focus sessions, used to compute your mastery and readiness.</li>
          <li><strong>Operational records:</strong> sign-in sessions, processing jobs, an audit log of security-relevant actions, and coarse usage counts. Error logs never include document contents.</li>
        </ul>
        <H2 id="use">How it is used</H2>
        <p>Only to provide the product to you: to analyse your papers, show your results, keep your account secure and fix problems. Anonymous demo visitors are not tracked.</p>
        <H2 id="access">Who can see it</H2>
        <p>Files are stored privately and served only through short-lived signed links. Every database query is scoped to the signed-in user, and PostgreSQL row-level security policies add a second layer for any other database role. Administrators can see account details and file metadata with masked filenames for support and moderation; they cannot open your documents. Papers you choose to share in the Community Archive are reviewed before anyone else sees them, and you can withdraw them.</p>
        <H2 id="ai">Language models</H2>
        <p>PaperSignal works without any language model. If the operator enables one (Anthropic&apos;s Claude), the question text needed to answer a Copilot request or draft an outline is sent to that provider under its terms, which for the default model include 30-day retention. Your files themselves are not sent.</p>
        <Callout title="Operator note">If you deploy PaperSignal, list your hosting provider, storage location and any language model provider here before opening sign-ups.</Callout>
        <H2 id="rights">Export and deletion</H2>
        <p>From Account settings you can download a ZIP export containing your records as JSON and your original documents, delete all your documents, sign out of every device, or delete your account. Deletion removes your files from storage and your records from the database immediately; backups, if the operator keeps them, expire on their normal schedule.</p>
        <H2 id="minors">Younger students</H2>
        <p>If you are under the age of digital consent where you live, you may use PaperSignal only with permission from a parent or guardian, which you confirm at sign-up.</p>
        <H2 id="contact">Contact</H2>
        <p>Questions about privacy can be sent through the <Link href="/help#feedback">feedback form</Link>.</p>
      </DocLayout>
    </>
  );
}
