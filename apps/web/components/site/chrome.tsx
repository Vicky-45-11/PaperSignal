"use client";
import { Symbol, Wordmark } from "@papersignal/ui";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { IconClose, IconMenu } from "@/components/shell/icons";
import { cx } from "@/components/ui";

const LINKS = [["/features", "Features"], ["/methodology", "Methodology"], ["/demo", "Live demo"], ["/tools", "Study tools"], ["/helper", "The Helper"], ["/help", "Help"]];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => { const f = () => setScrolled(window.scrollY > 8); f(); window.addEventListener("scroll", f, { passive: true }); return () => window.removeEventListener("scroll", f); }, []);
  const [lastPath, setLastPath] = React.useState(path);
  if (path !== lastPath) { setLastPath(path); setOpen(false); }
  return (
    <header className={cx("sticky top-0 z-40 border-b transition-colors", scrolled ? "border-line bg-bg/95 backdrop-blur-[2px]" : "border-transparent bg-bg")}>
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-8 px-5 sm:px-8">
        <Link href="/" aria-label="PaperSignal home"><Wordmark className="text-[19px]" accent="var(--accent)" /></Link>
        <nav className="hidden flex-1 gap-7 text-[14.5px] md:flex" aria-label="Main">
          {LINKS.map(([h, l]) => <Link key={h} href={h} aria-current={path === h ? "page" : undefined} className={cx("hover:text-ink", path === h ? "text-ink" : "text-muted")}>{l}</Link>)}
        </nav>
        <div className="ml-auto hidden items-center gap-3 md:flex">
          <Link href="/login" className="text-[14.5px] text-muted hover:text-ink">Sign in</Link>
          <Link href="/signup" className="inline-flex h-10 items-center bg-accent px-4 text-[14px] font-medium text-accent-contrast hover:brightness-110">Analyse your first paper</Link>
        </div>
        <button className="ml-auto p-2 md:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"}>{open ? <IconClose /> : <IconMenu />}</button>
      </div>
      {open && (
        <nav className="border-t border-line bg-bg px-5 py-4 md:hidden" aria-label="Mobile">
          <ul className="space-y-3 text-lg">{[...LINKS, ["/login", "Sign in"]].map(([h, l]) => <li key={h}><Link href={h}>{l}</Link></li>)}</ul>
          <Link href="/signup" className="mt-4 flex h-12 items-center justify-center bg-accent text-accent-contrast">Analyse your first paper</Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const cols: [string, [string, string][]][] = [
    ["Product", [["/features", "Features"], ["/demo", "Live demo"], ["/tools", "Study tools"], ["/helper", "The Helper"], ["/changelog", "Changelog"], ["/signup", "Create an account"]]],
    ["Trust", [["/methodology", "Methodology"], ["/privacy", "Privacy"], ["/terms", "Terms"]]],
    ["Support", [["/help", "Help centre"], ["/help#feedback", "Send feedback"], ["/login", "Sign in"]]],
  ];
  return (
    <footer className="border-t border-line-strong bg-surface">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Wordmark className="text-[20px]" accent="var(--accent)" />
          <p className="mt-4 max-w-xs text-sm text-muted">Academic intelligence for past examination papers. Explainable, evidence-linked and private by default.</p>
          <p className="mt-4 max-w-xs text-[12.5px] text-faint">PaperSignal finds patterns in past papers. It does not know, and never claims to know, what your next exam will ask.</p>
        </div>
        {cols.map(([t, ls]) => (
          <div key={t}><div className="kicker mb-3">{t}</div><ul className="space-y-2 text-sm">{ls.map(([h, l]) => <li key={h}><Link href={h} className="text-muted hover:text-ink">{l}</Link></li>)}</ul></div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-5 text-[12.5px] text-faint sm:px-8">
          <span className="flex items-center gap-2"><Symbol className="h-4 w-4" aria-hidden title="" /> © {new Date().getFullYear()} PaperSignal</span>
          <span>Demo data is synthetic and belongs to a fictional institution.</span>
        </div>
      </div>
    </footer>
  );
}
