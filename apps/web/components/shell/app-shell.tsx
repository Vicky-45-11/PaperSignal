"use client";
import { Symbol, Wordmark } from "@papersignal/ui";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { Kbd, cx } from "@/components/ui";
import { useMe, useSubject, useSubjects } from "@/hooks/data";
import { api } from "@/lib/api";
import { usePrefs } from "@/lib/store";
import { useWorkspace } from "@/lib/subject-context";
import { CommandPalette } from "./command-palette";
import { CopilotDrawer } from "./copilot";
import { JobPump } from "./job-pump";
import { IconClose, IconMenu, IconMoon, IconSearch, IconSidebar, IconSpark, IconSun } from "./icons";
import { ACCOUNT_NAV, ALL_ITEMS, NAV, titleFor } from "./nav";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { base, demo } = useWorkspace();
  const pathname = usePathname();
  const router = useRouter();
  const collapsed = usePrefs((s) => s.sidebarCollapsed);
  const toggleSidebar = usePrefs((s) => s.toggleSidebar);
  const copilotOpen = usePrefs((s) => s.copilotOpen);
  const setCopilot = usePrefs((s) => s.setCopilot);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);

  const [lastPath, setLastPath] = React.useState(pathname);
  if (pathname !== lastPath) { setLastPath(pathname); setMobileOpen(false); }

  // Keyboard shortcuts: ⌘K palette, ⌘J copilot, ⌘\ sidebar, "g" + key to jump.
  React.useEffect(() => {
    let g = false;
    let t: ReturnType<typeof setTimeout> | undefined;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((o) => !o); return; }
      if (mod && e.key.toLowerCase() === "j") { e.preventDefault(); setCopilot(!usePrefs.getState().copilotOpen); return; }
      if (mod && e.key === "\\") { e.preventDefault(); toggleSidebar(); return; }
      if (typing || mod || e.altKey) return;
      if (e.key === "?") { e.preventDefault(); setPaletteOpen(true); return; }
      if (g) {
        const it = ALL_ITEMS.find((i) => i.key === e.key.toLowerCase());
        g = false;
        if (it && (!demo || it.demo)) { e.preventDefault(); router.push(base + it.href); }
        return;
      }
      if (e.key === "g") { g = true; clearTimeout(t); t = setTimeout(() => (g = false), 900); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [base, demo, router, setCopilot, toggleSidebar]);

  const crumb = titleFor(pathname, base);

  return (
    <div className="min-h-dvh bg-bg text-ink">
      {!demo && <JobPump />}
      {demo && (
        <div className="relative z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-gold/60 bg-[color-mix(in_srgb,var(--gold)_16%,var(--bg))] px-4 py-1.5 text-center text-[13px]">
          <span className="font-mono text-[11px] uppercase tracking-wider text-gold-text">Public demo</span>
          <span>Synthetic papers for a fictional institution, analysed by the real engine. Read-only.</span>
          <Link href="/signup" className="link font-medium">Create a free workspace</Link>
        </div>
      )}
      <div className="flex">
        {/* Desktop sidebar */}
        <aside
          className={cx("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface lg:flex transition-[width] duration-200", collapsed ? "w-[64px]" : "w-[252px]")}
          aria-label="Primary"
        >
          <SidebarContents collapsed={collapsed} />
        </aside>

        {/* Mobile drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <button className="absolute inset-0 bg-ink/40" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[288px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-xl">
              <div className="flex justify-end p-2"><button className="p-2" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><IconClose /></button></div>
              <SidebarContents collapsed={false} />
            </aside>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/95 px-3 backdrop-blur-[2px] sm:px-5">
            <button className="p-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><IconMenu /></button>
            <button className="hidden p-2 text-muted hover:text-ink lg:block" onClick={toggleSidebar} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title="Toggle sidebar (⌘\)"><IconSidebar /></button>
            <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-sm">
              <ol className="flex items-center gap-2 truncate">
                <li className="hidden text-muted sm:block">{crumb?.group ?? "PaperSignal"}</li>
                <li className="hidden text-faint sm:block" aria-hidden>/</li>
                <li className="truncate font-medium" aria-current="page">{crumb?.label ?? ""}</li>
              </ol>
            </nav>
            <SubjectSwitcher />
            <button onClick={() => setPaletteOpen(true)} className="hidden h-9 items-center gap-2 border border-line bg-surface px-3 text-sm text-muted hover:border-line-strong md:flex" aria-label="Open command palette">
              <IconSearch width={16} height={16} /> <span>Search or jump</span> <Kbd>⌘K</Kbd>
            </button>
            <button onClick={() => setPaletteOpen(true)} className="p-2 md:hidden" aria-label="Open command palette"><IconSearch /></button>
            <ThemeToggle />
            <button
              onClick={() => setCopilot(!copilotOpen)}
              className={cx("flex h-9 items-center gap-1.5 border px-3 text-sm", copilotOpen ? "border-accent bg-accent text-accent-contrast" : "border-line hover:border-line-strong")}
              aria-pressed={copilotOpen} title="Signal Copilot (⌘J)"
            >
              <IconSpark width={16} height={16} /> <span className="hidden sm:inline">Copilot</span>
            </button>
          </header>
          <div className="flex">
            <main id="main" className="min-w-0 flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-10 lg:pt-8"><React.Suspense fallback={null}>{children}</React.Suspense></main>
            {copilotOpen && <CopilotDrawer onClose={() => setCopilot(false)} />}
          </div>
        </div>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}

function SidebarContents({ collapsed }: { collapsed: boolean }) {
  const { base, demo } = useWorkspace();
  const pathname = usePathname();
  const isActive = (href: string) => (href === "" ? pathname === base : pathname === base + href || pathname.startsWith(base + href + "/"));
  return (
    <>
      <div className={cx("flex h-14 shrink-0 items-center border-b border-line", collapsed ? "justify-center" : "px-4")}>
        <Link href={base} aria-label="PaperSignal home">
          {collapsed ? <Symbol className="h-6 w-6" accent="var(--accent)" /> : <Wordmark className="text-[17px]" accent="var(--accent)" />}
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto py-3" aria-label="Workspace">
        {NAV.map((g) => (
          <div key={g.title} className="mb-3">
            {!collapsed && <div className="px-4 pb-1 pt-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-faint">{g.title}</div>}
            {collapsed && <div className="mx-3 my-2 border-t border-line" />}
            <ul>
              {g.items.map((it) => {
                const active = isActive(it.href);
                const locked = demo && !it.demo;
                return (
                  <li key={it.href}>
                    <Link
                      href={locked ? "/signup" : base + it.href}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? it.label : locked ? "Available in your own workspace" : undefined}
                      className={cx(
                        "relative flex items-center gap-2.5 text-[13.5px] transition-colors",
                        collapsed ? "mx-2 justify-center py-2" : "mx-2 px-2.5 py-1.5",
                        active ? "bg-accent-soft text-ink font-medium" : "text-muted hover:bg-surface-2 hover:text-ink",
                        locked && "opacity-60",
                      )}
                    >
                      {active && <span className="absolute inset-y-1 left-0 w-[2px] bg-accent" aria-hidden />}
                      {collapsed ? <span className="font-mono text-[11px] uppercase">{it.label.slice(0, 2)}</span> : <span className="truncate">{it.label}</span>}
                      {!collapsed && locked && <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-faint">Sign up</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line py-2">
        {!demo && ACCOUNT_NAV.map((it) => (
          <Link key={it.href} href={base + it.href} className={cx("mx-2 flex px-2.5 py-1.5 text-[13px] text-muted hover:bg-surface-2 hover:text-ink", collapsed && "justify-center")} title={collapsed ? it.label : undefined}>
            {collapsed ? it.label.slice(0, 2) : it.label}
          </Link>
        ))}
        {!collapsed && <AccountFooter />}
      </div>
    </>
  );
}

function AccountFooter() {
  const { demo } = useWorkspace();
  const me = useMe(!demo);
  const qc = useQueryClient();
  const router = useRouter();
  if (demo) {
    return (
      <div className="mx-4 mt-2 text-[12.5px] text-muted">
        Exploring the demo. <Link className="link text-ink" href="/login">Sign in</Link>
      </div>
    );
  }
  return (
    <div className="mx-4 mt-2 flex items-center justify-between gap-2 text-[12.5px]">
      <span className="truncate text-muted" title={me.data?.email}>{me.data?.profile?.display_name || me.data?.email || " "}</span>
      <button
        className="link text-muted hover:text-ink"
        onClick={async () => {
          await api("/auth/logout", { method: "POST" }).catch(() => undefined);
          qc.clear();
          router.push("/login");
        }}
      >
        Sign out
      </button>
    </div>
  );
}

function ThemeToggle() {
  const theme = usePrefs((s) => s.theme);
  const setTheme = usePrefs((s) => s.setTheme);
  const dark = theme === "observatory";
  return (
    <button
      onClick={() => setTheme(dark ? "scholar" : "observatory")}
      className="p-2 text-muted hover:text-ink"
      aria-label={dark ? "Switch to the Digital Scholar light theme" : "Switch to the Signal Observatory dark theme"}
      title={dark ? "Digital Scholar (light)" : "Signal Observatory (dark)"}
    >
      {dark ? <IconSun /> : <IconMoon />}
    </button>
  );
}

function SubjectSwitcher() {
  const { demo } = useWorkspace();
  const subject = useSubject();
  const subjects = useSubjects(!demo);
  const setSubject = usePrefs((s) => s.setSubject);
  const qc = useQueryClient();
  if (demo) {
    return <span className="hidden max-w-[220px] truncate border border-line px-3 py-1.5 text-[13px] text-muted xl:block" title={subject.data?.name}>{subject.data?.name ?? "Demo subject"}</span>;
  }
  const list = subjects.data ?? [];
  if (!list.length) return null;
  return (
    <label className="hidden xl:block">
      <span className="sr-only">Subject</span>
      <select
        className="h-9 max-w-[230px] truncate border border-line bg-surface px-2 text-[13px]"
        value={subject.data?.id ?? ""}
        onChange={(e) => { setSubject(e.target.value); qc.invalidateQueries(); }}
      >
        {list.map((s) => <option key={s.id} value={s.id}>{s.name}{s.is_demo ? " (demo)" : ""}</option>)}
      </select>
    </label>
  );
}
