import Link from "next/link";
import { Wordmark } from "@papersignal/ui";

export default function NotFound() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-[46ch] text-center">
        <Link href="/" aria-label="PaperSignal home" className="inline-block"><Wordmark className="text-[19px]" accent="var(--accent)" /></Link>
        <p className="mt-12 font-mono text-[12px] uppercase tracking-[0.14em] text-faint">404 · No record</p>
        <h1 className="mt-4 font-serif text-[3rem] leading-tight">This page isn&apos;t in the archive.</h1>
        <p className="mt-4 text-muted">The link may be old, or the page may have moved.</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/" className="inline-flex h-11 items-center bg-accent px-5 text-[14px] font-medium text-accent-contrast">Go home</Link>
          <Link href="/demo" className="inline-flex h-11 items-center border border-line-strong px-5 text-[14px]">Open the demo</Link>
        </div>
      </div>
    </main>
  );
}
