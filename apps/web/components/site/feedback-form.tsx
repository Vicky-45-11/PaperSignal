"use client";
import * as React from "react";
import { Button, Field, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { STATIC_DEMO } from "@/lib/static-demo";

export function FeedbackForm() {
  if (STATIC_DEMO) return <p className="border-l-2 border-accent bg-surface px-5 py-4">Feedback is collected in the full app. For now, please open an issue on the project&apos;s GitHub repository.</p>;
  return <FeedbackFormLive />;
}

function FeedbackFormLive() {
  const [msg, setMsg] = React.useState("");
  const [state, setState] = React.useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = React.useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (msg.trim().length < 3) { setErr("Please write a few words."); setState("error"); return; }
    setState("sending");
    try {
      await api("/feedback", { method: "POST", json: { message: msg.trim(), page: "/help" } });
      setState("sent"); setMsg("");
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "Something went wrong."); setState("error");
    }
  };
  if (state === "sent") return <p role="status" className="border-l-2 border-accent bg-surface px-5 py-4">Thank you. Your note has been received.</p>;
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Your message" htmlFor="fb" hint="Bugs, ideas, or something that confused you. Please do not include passwords." error={state === "error" ? err : undefined}>
        <Textarea id="fb" rows={5} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={4000} aria-invalid={state === "error"} />
      </Field>
      <Button type="submit" variant="primary" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send feedback"}</Button>
    </form>
  );
}
