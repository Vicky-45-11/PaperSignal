"use client";
import * as DialogP from "@radix-ui/react-dialog";
import * as TabsP from "@radix-ui/react-tabs";
import * as TooltipP from "@radix-ui/react-tooltip";
import clsx from "clsx";
import Link from "next/link";
import * as React from "react";
import { STRENGTH_LABEL } from "@/lib/labels";

export const cx = clsx;

type BtnVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
const btn = (variant: BtnVariant = "secondary", size: "sm" | "md" | "lg" = "md") =>
  cx(
    "inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap",
    size === "sm" && "h-8 px-3 text-[13px] rounded-[3px]",
    size === "md" && "h-10 px-4 text-sm rounded-[4px]",
    size === "lg" && "h-12 px-6 text-[15px] rounded-[4px]",
    variant === "primary" && "bg-accent text-accent-contrast hover:brightness-110",
    variant === "secondary" && "border border-line-strong text-ink hover:bg-ink hover:text-bg",
    variant === "ghost" && "text-ink hover:bg-surface-2",
    variant === "quiet" && "border border-line text-ink hover:border-line-strong",
    variant === "danger" && "border border-danger text-danger hover:bg-danger hover:text-bg",
  );

export function Button({ variant, size, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  return <button className={cx(btn(variant, size), className)} {...p} />;
}
export function LinkButton({ variant, size, className, ...p }: React.ComponentProps<typeof Link> & { variant?: BtnVariant; size?: "sm" | "md" | "lg" }) {
  return <Link className={cx(btn(variant, size), className)} {...p} />;
}

export function PageHeader({ kicker, title, children, actions }: { kicker?: string; title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-8 grid gap-4 md:grid-cols-[1fr_auto] md:items-end border-b border-line-strong pb-6">
      <div>
        {kicker && <div className="kicker mb-2">{kicker}</div>}
        <h1 className="h2">{title}</h1>
        {children && <div className="mt-3 max-w-2xl text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, kicker, aside, children, className }: { title?: React.ReactNode; kicker?: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx("mb-10", className)}>
      {(title || kicker) && (
        <div className="mb-3 flex items-end justify-between gap-4 border-b border-line pb-2">
          <div>
            {kicker && <div className="kicker mb-1">{kicker}</div>}
            {title && <h2 className="h4">{title}</h2>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function Panel({ className, children, as: As = "div", ...p }: React.HTMLAttributes<HTMLDivElement> & { as?: React.ElementType }) {
  return <As className={cx("border border-line bg-surface p-4", className)} {...p}>{children}</As>;
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "accent" | "gold" | "danger" | "warn" | "ok"; children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] uppercase tracking-wider leading-none",
      tone === "neutral" && "border-line text-muted", tone === "accent" && "border-accent text-accent", tone === "gold" && "border-gold text-gold-text",
      tone === "danger" && "border-danger text-danger", tone === "warn" && "border-warn text-warn", tone === "ok" && "border-ok text-ok", className)}>
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, className }: { label: string; value: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("border-l border-line-strong pl-3", className)}>
      <div className="font-mono text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="num text-2xl leading-tight mt-1">{value}</div>
      {hint && <div className="text-xs text-faint mt-0.5">{hint}</div>}
    </div>
  );
}

export function Meter({ value, max = 1, label, tone = "accent", className }: { value: number; max?: number; label?: string; tone?: "accent" | "gold" | "danger"; className?: string }) {
  const p = Math.max(0, Math.min(1, value / max));
  return (
    <div className={cx("h-1.5 w-full bg-surface-2", className)} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <div className={cx("h-full", tone === "accent" && "bg-accent", tone === "gold" && "bg-gold", tone === "danger" && "bg-danger")} style={{ width: `${p * 100}%` }} />
    </div>
  );
}

export function EvidenceBadge({ strength }: { strength?: string }) {
  if (!strength) return null;
  const tone = strength === "strong" ? "accent" : strength === "moderate" ? "gold" : "warn";
  return <Badge tone={tone}>{STRENGTH_LABEL[strength] ?? strength}</Badge>;
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <label className="block" htmlFor={htmlFor}>
      <span className="mb-1 block text-[13px] font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-faint">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-danger" role="alert">{error}</span>}
    </label>
  );
}

export const inputCls = "w-full h-10 border border-line bg-surface px-3 text-sm text-ink placeholder:text-faint focus:border-line-strong outline-none rounded-[3px]";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cx(inputCls, className)} {...p} />;
});
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cx(inputCls, "h-auto min-h-24 py-2 leading-relaxed", className)} {...p} />;
});
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cx(inputCls, "pr-8", className)} {...p} />;
});

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("skeleton", className)} aria-hidden />;
}
export function SkeletonBlock({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className={cx("h-5", i % 3 === 2 ? "w-2/3" : "w-full")} />)}
    </div>
  );
}

export function Empty({ title, children, action, illustration }: { title: string; children?: React.ReactNode; action?: React.ReactNode; illustration?: React.ReactNode }) {
  return (
    <div className="border border-dashed border-line px-6 py-12 text-center">
      {illustration && <div className="mx-auto mb-4 w-48 text-faint">{illustration}</div>}
      <h3 className="h3">{title}</h3>
      {children && <div className="mx-auto mt-2 max-w-md text-muted text-sm">{children}</div>}
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", title, children, className }: { tone?: "info" | "warn" | "danger" | "demo"; title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div role={tone === "danger" ? "alert" : "note"} className={cx("border-l-2 px-4 py-3 text-sm bg-surface",
      tone === "info" && "border-accent", tone === "warn" && "border-warn", tone === "danger" && "border-danger", tone === "demo" && "border-gold", className)}>
      {title && <div className="font-semibold mb-0.5">{title}</div>}
      <div className="text-muted">{children}</div>
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof Error ? error.message : "Something went wrong.";
  const status = (error as { status?: number })?.status;
  return (
    <Notice tone={status === 409 ? "info" : "danger"} title={status === 409 ? "Not ready yet" : status === 0 ? "Offline" : status === 403 ? "Permission denied" : "Could not load"}>
      <p>{msg}</p>
      {retry && <button className="link mt-2 text-ink" onClick={retry}>Try again</button>}
    </Notice>
  );
}

export function Tabs({ tabs, value, onValueChange, children }: { tabs: { value: string; label: string }[]; value?: string; onValueChange?: (v: string) => void; children: React.ReactNode }) {
  return (
    <TabsP.Root value={value} defaultValue={tabs[0]?.value} onValueChange={onValueChange}>
      <TabsP.List className="mb-5 flex gap-6 border-b border-line overflow-x-auto" aria-label="Sections">
        {tabs.map((t) => (
          <TabsP.Trigger key={t.value} value={t.value}
            className="-mb-px border-b-2 border-transparent pb-2 text-sm text-muted data-[state=active]:border-line-strong data-[state=active]:text-ink whitespace-nowrap">
            {t.label}
          </TabsP.Trigger>
        ))}
      </TabsP.List>
      {children}
    </TabsP.Root>
  );
}
export const TabPanel = TabsP.Content;

export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <DialogP.Content className={cx("fixed left-1/2 top-1/2 z-50 max-h-[85vh] w-[92vw] -translate-x-1/2 -translate-y-1/2 overflow-y-auto border border-line-strong bg-bg p-6 shadow-xl", wide ? "max-w-4xl" : "max-w-lg")}>
          <DialogP.Title className="h3 mb-1">{title}</DialogP.Title>
          {description && <DialogP.Description className="text-sm text-muted mb-4">{description}</DialogP.Description>}
          {children}
          <DialogP.Close className="absolute right-4 top-4 text-muted hover:text-ink" aria-label="Close">✕</DialogP.Close>
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}

export function Tip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  return (
    <TooltipP.Root delayDuration={200}>
      <TooltipP.Trigger asChild>{children}</TooltipP.Trigger>
      <TooltipP.Portal>
        <TooltipP.Content sideOffset={6} className="z-50 max-w-xs border border-line-strong bg-bg px-3 py-2 text-xs text-ink shadow-lg">
          {content}
        </TooltipP.Content>
      </TooltipP.Portal>
    </TooltipP.Root>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted">{children}</kbd>;
}

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  return (
    <div role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-1 w-full bg-surface-2 overflow-hidden">
      <div className="h-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(2, value * 100)}%` }} />
    </div>
  );
}

export function ScoreBar({ score, className }: { score: number; className?: string }) {
  return (
    <div className={cx("flex items-center gap-2", className)}>
      <span className="num w-8 text-right text-sm">{Math.round(score)}</span>
      <div className="h-[6px] flex-1 bg-surface-2"><div className="h-full bg-accent" style={{ width: `${score}%` }} /></div>
    </div>
  );
}
