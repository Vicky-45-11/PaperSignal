import Link from "next/link";
import { clsx as cx } from "clsx";

export function PageIntro({ kicker, title, children }: { kicker: string; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mx-auto max-w-[1240px] px-5 pb-12 pt-16 sm:px-8 lg:pt-24">
      <p className="kicker">{kicker}</p>
      <h1 className="mt-5 max-w-[18ch] font-serif text-[clamp(2.6rem,1.8rem+3.2vw,4.8rem)] leading-[1.02] tracking-[-0.01em]">{title}</h1>
      {children && <div className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-muted">{children}</div>}
    </header>
  );
}

/** Two-column documentation layout: sticky contents on the left, prose on the right. */
export function DocLayout({ toc, children }: { toc: { id: string; label: string }[]; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1240px] gap-12 border-t border-line px-5 py-14 sm:px-8 lg:grid-cols-[220px_1fr]">
      <nav aria-label="On this page" className="hidden lg:block">
        <div className="sticky top-24">
          <p className="mb-3 font-mono text-[11px] uppercase tracking-[0.14em] text-faint">On this page</p>
          <ul className="space-y-2 text-[14px]">{toc.map((t) => <li key={t.id}><a href={`#${t.id}`} className="text-muted hover:text-ink">{t.label}</a></li>)}</ul>
        </div>
      </nav>
      <div className="prose-ps max-w-[72ch]">{children}</div>
    </div>
  );
}

export function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="scroll-mt-24 font-serif text-[2rem] leading-tight first:mt-0 mt-14">{children}</h2>;
}

export function Callout({ title, children, tone = "accent" }: { title: string; children: React.ReactNode; tone?: "accent" | "gold" }) {
  return (
    <aside className={cx("my-6 border-l-2 bg-surface px-5 py-4", tone === "accent" ? "border-accent" : "border-gold")}>
      <p className="font-medium text-ink">{title}</p>
      <div className="mt-1 text-[15px] text-muted">{children}</div>
    </aside>
  );
}

export function CtaStrip() {
  return (
    <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-4 border-t border-line px-5 py-12 sm:px-8">
      <p className="font-serif text-2xl">See it on real-looking data first.</p>
      <div className="flex gap-3">
        <Link href="/demo" className="inline-flex h-11 items-center border border-line-strong px-5 text-[14px] hover:bg-ink hover:text-bg">Open the live demo</Link>
        <Link href="/signup" className="inline-flex h-11 items-center bg-accent px-5 text-[14px] font-medium text-accent-contrast hover:brightness-110">Analyse your first paper</Link>
      </div>
    </div>
  );
}
