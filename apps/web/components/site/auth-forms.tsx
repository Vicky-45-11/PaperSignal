"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, Input, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { STATIC_DEMO } from "@/lib/static-demo";

function StaticNotice({ title }: { title: string }) {
  return (
    <>
      <h1 className="font-serif text-[2.6rem] leading-tight">{title}</h1>
      <p className="mt-4 text-muted">This is the static edition of PaperSignal: the landing page, the methodology and a read-only demo on sixteen synthetic papers. Accounts, uploads and your own analyses need the full app, which is not deployed yet.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/demo" className="inline-flex h-11 items-center bg-accent px-5 text-[14px] font-medium text-accent-contrast">Explore the demo</Link>
        <Link href="/methodology" className="inline-flex h-11 items-center border border-line-strong px-5 text-[14px]">Read the methodology</Link>
      </div>
    </>
  );
}


function safeNext(n: string | null) {
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

function useErrors() {
  const [form, setForm] = React.useState("");
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const handle = (x: unknown) => {
    if (x instanceof ApiError) {
      setForm(x.errors?.length ? "" : x.message);
      setFields(Object.fromEntries((x.errors ?? []).map((e) => [e.field.split(".").pop() ?? e.field, e.message])));
    } else setForm("Something went wrong. Please try again.");
  };
  return { form, fields, setFields, setForm, handle };
}

export function LoginForm() {
  if (STATIC_DEMO) return <StaticNotice title="Sign-in is coming." />;
  return <LoginFormLive />;
}

function LoginFormLive() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const next = safeNext(sp.get("next"));
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const e = useErrors();
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    e.setForm(""); e.setFields({});
    setBusy(true);
    try {
      await api("/auth/login", { method: "POST", json: { email, password } });
      await qc.invalidateQueries();
      router.replace(next);
    } catch (x) { e.handle(x); setBusy(false); }
  };
  return (
    <>
      <h1 className="font-serif text-[2.6rem] leading-tight">Welcome back.</h1>
      <p className="mt-2 text-muted">Sign in to your workspace.</p>
      {sp.get("expired") && <Notice className="mt-6" tone="warn">Your session ended. Please sign in again.</Notice>}
      <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
        <Field label="Email" htmlFor="email" error={e.fields.email}><Input id="email" type="email" autoComplete="email" required value={email} onChange={(x) => setEmail(x.target.value)} /></Field>
        <Field label="Password" htmlFor="password" error={e.fields.password}><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(x) => setPassword(x.target.value)} /></Field>
        {e.form && <p role="alert" className="text-[14px] text-danger">{e.form}</p>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
      </form>
      <p className="mt-6 text-[14px] text-muted">New here? <Link href={`/signup${next !== "/app" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-accent underline underline-offset-4">Create an account</Link> or <Link href="/demo" className="text-accent underline underline-offset-4">try the demo</Link>.</p>
    </>
  );
}

export function SignupForm() {
  if (STATIC_DEMO) return <StaticNotice title="Accounts are coming." />;
  return <SignupFormLive />;
}

function SignupFormLive() {
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const next = sp.get("next") ? safeNext(sp.get("next")) : "/app/onboarding";
  const [v, setV] = React.useState({ display_name: "", email: "", password: "", accept_terms: false, age: "" });
  const [busy, setBusy] = React.useState(false);
  const e = useErrors();
  const set = (k: keyof typeof v) => (x: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: x.target.type === "checkbox" ? x.target.checked : x.target.value });
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const local: Record<string, string> = {};
    if (v.password.length < 8) local.password = "Use at least 8 characters.";
    if (!v.accept_terms) local.accept_terms = "Please accept the terms to continue.";
    if (!v.age) local.age_confirmation = "Please choose one.";
    e.setForm(""); e.setFields(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api("/auth/signup", { method: "POST", json: { email: v.email, password: v.password, display_name: v.display_name || null, accept_terms: v.accept_terms, age_confirmation: v.age } });
      await qc.invalidateQueries();
      router.replace(next);
    } catch (x) { e.handle(x); setBusy(false); }
  };
  return (
    <>
      <h1 className="font-serif text-[2.6rem] leading-tight">Start with your papers.</h1>
      <p className="mt-2 text-muted">Your documents are private by default.</p>
      <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
        <Field label="Name (optional)" htmlFor="name"><Input id="name" autoComplete="name" value={v.display_name} onChange={set("display_name")} /></Field>
        <Field label="Email" htmlFor="email" error={e.fields.email}><Input id="email" type="email" autoComplete="email" required value={v.email} onChange={set("email")} /></Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters." error={e.fields.password}><Input id="password" type="password" autoComplete="new-password" required minLength={8} value={v.password} onChange={set("password")} /></Field>
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium">Age</legend>
          <div className="space-y-2 text-[14px]">
            <label className="flex items-start gap-2.5"><input type="radio" name="age" value="adult" checked={v.age === "adult"} onChange={set("age")} className="mt-1 accent-[var(--accent)]" />I am old enough to consent to this service where I live.</label>
            <label className="flex items-start gap-2.5"><input type="radio" name="age" value="minor_with_consent" checked={v.age === "minor_with_consent"} onChange={set("age")} className="mt-1 accent-[var(--accent)]" />I am younger, and a parent or guardian has agreed.</label>
          </div>
          {e.fields.age_confirmation && <p className="mt-1.5 text-[13px] text-danger">{e.fields.age_confirmation}</p>}
        </fieldset>
        <div>
          <label className="flex items-start gap-2.5 text-[14px]"><input type="checkbox" checked={v.accept_terms} onChange={set("accept_terms")} className="mt-1 accent-[var(--accent)]" /><span>I accept the <Link href="/terms" className="text-accent underline underline-offset-4">terms</Link> and <Link href="/privacy" className="text-accent underline underline-offset-4">privacy policy</Link>.</span></label>
          {e.fields.accept_terms && <p className="mt-1.5 text-[13px] text-danger">{e.fields.accept_terms}</p>}
        </div>
        {e.form && <p role="alert" className="text-[14px] text-danger">{e.form}</p>}
        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>{busy ? "Creating account…" : "Create account"}</Button>
      </form>
      <p className="mt-6 text-[14px] text-muted">Already have an account? <Link href="/login" className="text-accent underline underline-offset-4">Sign in</Link></p>
    </>
  );
}
