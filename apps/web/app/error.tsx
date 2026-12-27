"use client";
import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main id="main" className="grid min-h-[70dvh] place-items-center px-6">
      <div className="max-w-[46ch] text-center">
        <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-faint">Something went wrong</p>
        <h1 className="mt-4 font-serif text-[2.6rem] leading-tight">This view failed to load.</h1>
        <p className="mt-4 text-muted">Your data is safe. Try again, and if it keeps happening, let us know through the help page.{error.digest ? ` Reference: ${error.digest}.` : ""}</p>
        <div className="mt-8 flex justify-center gap-3">
          <button onClick={reset} className="inline-flex h-11 items-center bg-accent px-5 text-[14px] font-medium text-accent-contrast">Try again</button>
          <Link href="/help#feedback" className="inline-flex h-11 items-center border border-line-strong px-5 text-[14px]">Report it</Link>
        </div>
      </div>
    </main>
  );
}
