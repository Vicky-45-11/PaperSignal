import type { Metadata } from "next";
import { Crumbs, HelperFootnote } from "@/components/helper/kit";

export const metadata: Metadata = { title: "Academia ReVanced · The Helper", description: "A free, student-built browser extension for the SRM Student and Academia portals.", alternates: { canonical: "/helper/academia-revanced" } };

const FEATURES: [string, string][] = [
  ["Academic Insights", "Track your GPA, grades, marks, and overall academic performance."],
  ["Placement Preparation & Insights", "Practice LEETCODE & Hackerrank DSA, SQL, 1.8k+ Company Wise aptitude questions, and view Official SRM placement Insights."],
  ["Revanced Timetable", "Customize and download your class timetable directly from Academia and student portal."],
  ["Smart Auto Feedback", "Fill course feedback forms quickly with one click in academia portal."],
  ["OD/ML Marking", "Track OD and Medical Leave hours and predict attendance margins."],
  ["Marks & Margin Insights", "View and understand your marks and attendance at a glance."],
  ["Estimated Marks to Score", "Check how many marks you may need for best grade based on your internal marks."],
  ["Clean UI Enhancements", "Auto Captcha Solver for Student portal and simple, modern, and minimal portal experience."],
  ["Contact Information", "Get official Contact information related to college and faculty along with venues."],
  ["Privacy First", "Everything runs locally in your browser Academia Revanced does not store your SRM NetID and Password."],
];

export default function AcademiaRevanced() {
  return (
    <>
      <section className="mx-auto max-w-[1240px] px-5 pb-12 pt-12 sm:px-8">
        <Crumbs items={[["The Helper", "/helper"], ["Academia ReVanced"]]} />
        <p className="kicker mt-8">One Extension | Countless Features | Absolutely Free</p>
        <h1 className="display mt-4 max-w-[12ch]">Academia ReVanced</h1>
        <p className="mt-5 max-w-[56ch] text-[17px] text-muted">It&apos;s not another random wrapper that looks free until your wallet gets involved. Academia ReVanced enhances the SRM Student &amp; Academia portals with much-needed, countless cool features.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="https://chromewebstore.google.com/detail/academia-revanced/kkhjcadiccbncoajcohhndhdiijpgmdj" target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center bg-accent px-6 text-[15px] font-medium text-accent-contrast hover:brightness-110">Add to Chrome ↗</a>
          <a href="https://github.com/ivaishnavraj/AcademiaRevanced" target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center border border-line-strong px-6 text-[15px] hover:bg-ink hover:text-bg">View source ↗</a>
        </div>
        <p className="mt-4 text-[13.5px] text-muted">Works on Chrome, Brave, Edge and other Chromium browsers, including extension-friendly mobile browsers.</p>
      </section>
      <section className="mx-auto max-w-[1240px] border-t border-line px-5 py-12 sm:px-8">
        <h2 className="h1">ReVanced Features</h2>
        <p className="mt-3 text-[16px] text-muted"><strong className="text-ink">10</strong> tools inside one extension.</p>
        <ol className="mt-8 grid gap-px border border-line-strong bg-line-strong md:grid-cols-2">
          {FEATURES.map(([t, d], i) => <li key={t} className="bg-bg p-6"><span className="font-mono text-[12px] text-faint">{String(i + 1).padStart(2, "0")}</span><p className="mt-1 font-serif text-[1.35rem]">{t}</p><p className="mt-2 text-[14.5px] text-muted">{d}</p></li>)}
        </ol>
        <p className="mt-8 text-[14px] text-muted">Maintained by <strong className="text-ink">Vaishnav Raj</strong></p>
      </section>
      <HelperFootnote />
    </>
  );
}
