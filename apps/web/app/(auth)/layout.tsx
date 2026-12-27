import Link from "next/link";
import { SignalLine, Wordmark } from "@papersignal/ui";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" aria-label="PaperSignal home" className="self-start"><Wordmark className="text-[19px]" accent="var(--accent)" /></Link>
        <main id="main" className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-12">{children}</main>
        <p className="text-[12.5px] text-faint">PaperSignal describes past papers. It never predicts exam questions.</p>
      </div>
      <aside className="relative hidden overflow-hidden border-l border-line bg-[var(--ink)] text-[#eae6da] lg:flex lg:flex-col lg:justify-end lg:p-14" aria-hidden>
        <div className="absolute inset-x-0 top-1/3 opacity-70"><SignalLine width={720} height={160} rows={5} stroke="#3c4a41" accent="#46b07f" progress={1} className="w-full" /></div>
        <p className="relative max-w-[18ch] font-serif text-[2.6rem] leading-[1.08]">The past is evidence, not a prophecy.</p>
        <p className="relative mt-4 max-w-[40ch] text-[15px] text-[#b9b5a9]">Every topic, score and plan in PaperSignal links back to the questions it came from.</p>
      </aside>
    </div>
  );
}
