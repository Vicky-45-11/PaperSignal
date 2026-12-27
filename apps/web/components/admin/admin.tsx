"use client";
import type { Job } from "@papersignal/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Wordmark } from "@papersignal/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { Badge, Button, ErrorState, PageHeader, Panel, Section, SkeletonBlock, Stat, cx } from "@/components/ui";
import { useMe } from "@/hooks/data";
import { api } from "@/lib/api";
import { STATE_LABEL } from "@/lib/labels";

const NAV = [["", "Overview"], ["/users", "Users"], ["/documents", "Documents"], ["/jobs", "Jobs"], ["/moderation", "Moderation"], ["/usage", "Usage"], ["/system", "System"]];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  React.useEffect(() => { if (me.error) router.replace("/login?next=/admin"); }, [me.error, router]);
  if (me.isLoading) return <div className="p-10"><SkeletonBlock /></div>;
  if (me.data?.role !== "admin") return <div className="mx-auto max-w-lg p-10"><ErrorState error={new Error("Administrator access required.")} /></div>;
  return (
    <div className="min-h-dvh">
      <header className="flex h-14 items-center gap-6 border-b border-line px-6">
        <Link href="/admin"><Wordmark className="text-[16px]" accent="var(--accent)" /></Link>
        <Badge tone="danger">Admin</Badge>
        <nav className="flex gap-4 overflow-x-auto text-sm" aria-label="Admin">{NAV.map(([h, l]) => <Link key={h} href={`/admin${h}`} aria-current={path === `/admin${h}` ? "page" : undefined} className={cx("whitespace-nowrap", path === `/admin${h}` ? "font-semibold" : "text-muted hover:text-ink")}>{l}</Link>)}</nav>
        <Link href="/app" className="ml-auto text-sm text-muted hover:text-ink">Back to app</Link>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}

function useAdmin<T>(path: string) { return useQuery({ queryKey: ["admin", path], queryFn: () => api<T>(`/admin${path}`) }); }
function Load<T>({ q, children }: { q: { isLoading: boolean; error: unknown; data?: T; refetch: () => void }; children: (d: T) => React.ReactNode }) {
  if (q.isLoading) return <SkeletonBlock rows={6} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  return <>{children(q.data as T)}</>;
}
const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) => (
  <div className="overflow-x-auto border-y border-line"><table className="w-full text-[13px]"><thead className="bg-surface-2 text-left"><tr>{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);
const Td = ({ children, className }: { children: React.ReactNode; className?: string }) => <td className={cx("border-t border-line px-3 py-2", className)}>{children}</td>;

export function AdminOverview() {
  const q = useAdmin<{ users: number; subjects: number; papers: number; jobs: Record<string, number>; pending_moderation: number; open_reports: number; signups_7d: number }>("/overview");
  return <><PageHeader kicker="Administration" title="Overview" /><Load q={q}>{(d) => (
    <>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-4"><Stat label="Users" value={d.users} hint={`${d.signups_7d} in 7 days`} /><Stat label="Subjects" value={d.subjects} /><Stat label="Papers" value={d.papers} /><Stat label="Moderation queue" value={d.pending_moderation} hint={`${d.open_reports} open reports`} /></div>
      <Section className="mt-10" title="Jobs by state"><div className="flex flex-wrap gap-3">{Object.entries(d.jobs).map(([k, v]) => <Panel key={k} className="min-w-32"><div className="text-[12px] text-muted">{STATE_LABEL[k] ?? k}</div><div className="num text-2xl">{v}</div></Panel>)}</div></Section>
    </>
  )}</Load></>;
}

export function AdminUsers() {
  const qc = useQueryClient();
  const q = useAdmin<{ id: string; email: string; role: string; is_active: boolean; created_at: string; last_login_at: string | null; papers: number }[]>("/users");
  const m = useMutation({ mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api(`/admin/users/${id}`, { method: "PATCH", json: body }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }) });
  return <><PageHeader kicker="Administration" title="Users">Administrators can suspend accounts and change roles. They cannot read users’ documents.</PageHeader><Load q={q}>{(d) => (
    <Table head={["Email", "Role", "Papers", "Joined", "Last login", ""]}>{d.map((u) => <tr key={u.id}><Td>{u.email}</Td><Td><Badge tone={u.role === "admin" ? "danger" : "neutral"}>{u.role}</Badge></Td><Td className="num">{u.papers}</Td><Td>{new Date(u.created_at).toLocaleDateString()}</Td><Td>{u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "—"}</Td><Td><Button size="sm" variant={u.is_active ? "ghost" : "quiet"} onClick={() => m.mutate({ id: u.id, body: { is_active: !u.is_active } })}>{u.is_active ? "Suspend" : "Reactivate"}</Button></Td></tr>)}</Table>
  )}</Load></>;
}

export function AdminDocuments() {
  const q = useAdmin<{ id: string; owner_id: string; filename: string; status: string; pages: number; size_bytes: number; shared: boolean; created_at: string }[]>("/documents");
  return <><PageHeader kicker="Administration" title="Documents">Filenames are masked and contents are not viewable here, by design.</PageHeader><Load q={q}>{(d) => (
    <Table head={["File", "Owner", "Status", "Pages", "Size", "Shared", "Uploaded"]}>{d.map((p) => <tr key={p.id}><Td className="font-mono">{p.filename}</Td><Td className="font-mono text-[11px]">{p.owner_id.slice(0, 8)}</Td><Td>{p.status}</Td><Td className="num">{p.pages}</Td><Td className="num">{(p.size_bytes / 1024).toFixed(0)} KB</Td><Td>{p.shared ? "yes" : "no"}</Td><Td>{new Date(p.created_at).toLocaleString()}</Td></tr>)}</Table>
  )}</Load></>;
}

export function AdminJobs() {
  const qc = useQueryClient();
  const q = useAdmin<(Job & { owner_id: string })[]>("/jobs");
  const retry = useMutation({ mutationFn: (id: string) => api(`/admin/jobs/${id}/retry`, { method: "POST" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }) });
  return <><PageHeader kicker="Administration" title="Jobs">Durable queue: failed jobs retry with exponential backoff; after the final attempt they move to the dead-letter list.</PageHeader><Load q={q}>{(d) => (
    <Table head={["Kind", "State", "Detail", "Attempts", "Error", ""]}>{d.map((j) => <tr key={j.id}><Td>{j.kind}</Td><Td><Badge tone={j.state === "failed" ? "danger" : "neutral"}>{STATE_LABEL[j.state] ?? j.state}</Badge>{j.dead_letter && <Badge tone="danger" className="ml-1">dead letter</Badge>}</Td><Td className="max-w-xs truncate">{j.detail}</Td><Td className="num">{j.attempts}/{j.max_attempts}</Td><Td className="max-w-xs text-danger">{j.error}</Td><Td>{(j.state === "failed" || j.dead_letter) && <Button size="sm" variant="quiet" onClick={() => retry.mutate(j.id)}>Retry</Button>}</Td></tr>)}</Table>
  )}</Load></>;
}

export function AdminModeration() {
  const qc = useQueryClient();
  const q = useAdmin<{ pending: { id: string; subject: string; subject_code: string | null; year: number | null; institution: string | null; redactions: string[]; created_at: string }[]; reports: { id: string; submission_id: string; kind: string; reason: string; created_at: string }[] }>("/moderation");
  const decide = useMutation({ mutationFn: ({ id, decision }: { id: string; decision: string }) => api(`/admin/moderation/${id}`, { method: "POST", json: { decision, reason: "" } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }) });
  return <><PageHeader kicker="Administration" title="Moderation" /><Load q={q}>{(d) => (
    <div className="grid gap-10 lg:grid-cols-2">
      <Section title={`Pending submissions (${d.pending.length})`}>{d.pending.length ? <ul className="divide-y divide-line border-y border-line">{d.pending.map((s) => <li key={s.id} className="py-3 text-sm"><b>{s.subject}</b> {s.subject_code} · {s.year} · {s.institution}<div className="text-[12px] text-muted">Redacted: {s.redactions.join(", ") || "nothing"}</div><div className="mt-2 flex gap-2"><Button size="sm" variant="primary" onClick={() => decide.mutate({ id: s.id, decision: "approved" })}>Approve</Button><Button size="sm" variant="danger" onClick={() => decide.mutate({ id: s.id, decision: "rejected" })}>Reject</Button></div></li>)}</ul> : <p className="text-sm text-muted">Queue is empty.</p>}</Section>
      <Section title={`Reports (${d.reports.length})`}>{d.reports.length ? <ul className="divide-y divide-line border-y border-line">{d.reports.map((r) => <li key={r.id} className="py-3 text-sm"><Badge tone={r.kind === "copyright" ? "danger" : "warn"}>{r.kind}</Badge> {r.reason}<div className="mt-2"><Button size="sm" variant="danger" onClick={() => decide.mutate({ id: r.submission_id, decision: "removed" })}>Remove paper</Button></div></li>)}</ul> : <p className="text-sm text-muted">No open reports.</p>}</Section>
    </div>
  )}</Load></>;
}

export function AdminUsage() {
  const q = useAdmin<{ window_days: number; usage: { kind: string; total: number; events: number }[]; llm: { provider: string; model: string | null; tokens_30d: number; note: string } }>("/usage");
  return <><PageHeader kicker="Administration" title="Usage" /><Load q={q}>{(d) => (
    <>
      <div className="grid grid-cols-2 gap-6 md:grid-cols-3"><Stat label="AI provider" value={<span className="text-lg">{d.llm.provider}</span>} hint={d.llm.model ?? "deterministic fallback only"} /><Stat label="LLM tokens (30 days)" value={d.llm.tokens_30d.toLocaleString()} /></div>
      <p className="mt-2 text-[12px] text-muted">{d.llm.note}</p>
      <Section className="mt-8" title={`Metered events, last ${d.window_days} days`}><Table head={["Kind", "Total", "Events"]}>{d.usage.map((u) => <tr key={u.kind}><Td>{u.kind}</Td><Td className="num">{u.total.toLocaleString()}</Td><Td className="num">{u.events}</Td></tr>)}</Table></Section>
    </>
  )}</Load></>;
}

export function AdminSystem() {
  const qc = useQueryClient();
  const q = useAdmin<Record<string, unknown>>("/system");
  const flags = useAdmin<{ key: string; enabled: boolean; description: string }[]>("/flags");
  const toggle = useMutation({ mutationFn: (f: { key: string; enabled: boolean }) => api(`/admin/flags/${f.key}`, { method: "PUT", json: { enabled: !f.enabled } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["admin"] }) });
  return <><PageHeader kicker="Administration" title="System" /><div className="grid gap-10 lg:grid-cols-2">
    <Section title="Health"><Load q={q}>{(d) => <pre className="overflow-auto border border-line bg-surface p-4 font-mono text-[12px]">{JSON.stringify(d, null, 2)}</pre>}</Load></Section>
    <Section title="Feature flags"><Load q={flags}>{(d) => <ul className="divide-y divide-line border-y border-line">{d.map((f) => <li key={f.key} className="flex items-center justify-between gap-4 py-3 text-sm"><span><b className="font-mono text-[13px]">{f.key}</b><span className="block text-[12px] text-muted">{f.description}</span></span><Button size="sm" variant={f.enabled ? "primary" : "quiet"} onClick={() => toggle.mutate(f)} aria-pressed={f.enabled}>{f.enabled ? "On" : "Off"}</Button></li>)}</ul>}</Load></Section>
  </div></>;
}
