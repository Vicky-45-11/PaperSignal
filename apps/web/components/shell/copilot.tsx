"use client";
import type { CopilotReply } from "@papersignal/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { Badge, Button, cx } from "@/components/ui";
import { useLink, useSubject } from "@/hooks/data";
import { api, ApiError } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { IconClose, IconSpark } from "./icons";

type Turn = { role: "user"; text: string } | { role: "assistant"; reply: CopilotReply } | { role: "error"; text: string };

const SUGGESTIONS = [
  "Why is the top topic ranked first?",
  "Show every 13-mark question on LSTM",
  "Which topics are emerging recently?",
  "What changed in the latest syllabus?",
  "Plan my next 3 days",
];

const KIND_LABEL: Record<string, { label: string; tone: "accent" | "gold" | "neutral" | "warn" }> = {
  fact: { label: "From your analysis", tone: "accent" },
  answer: { label: "From your sources", tone: "accent" },
  suggestion: { label: "Suggestion", tone: "gold" },
  note: { label: "Note", tone: "neutral" },
  warning: { label: "Caution", tone: "warn" },
};

export function CopilotDrawer({ onClose }: { onClose: () => void }) {
  const { subjectId, demo } = useWorkspace();
  const subject = useSubject();
  const link = useLink();
  const pathname = usePathname();
  const qc = useQueryClient();
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const [text, setText] = React.useState("");
  const [pending, setPending] = React.useState<CopilotReply["actions"][number] | null>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  const topicFromPath = pathname.match(/\/topics\/([^/]+)/)?.[1];

  const ask = useMutation({
    mutationFn: (message: string) => api<CopilotReply>(`/subjects/${subjectId}/copilot`, { method: "POST", json: { message, topic: topicFromPath } }),
    onSuccess: (reply) => setTurns((t) => [...t, { role: "assistant", reply }]),
    onError: (e) => setTurns((t) => [...t, { role: "error", text: e instanceof ApiError ? e.message : "Copilot is unavailable right now." }]),
  });
  const act = useMutation({
    mutationFn: (a: NonNullable<typeof pending>) => api<{ message: string }>(`/subjects/${subjectId}/copilot/actions`, { method: "POST", json: { type: a.type, params: a.params, confirmed: true } }),
    onSuccess: (r) => { setTurns((t) => [...t, { role: "error", text: r.message ?? "Done." }]); setPending(null); qc.invalidateQueries(); },
    onError: (e) => { setTurns((t) => [...t, { role: "error", text: e instanceof ApiError ? e.message : "That action failed." }]); setPending(null); },
  });

  React.useEffect(() => endRef.current?.scrollIntoView({ block: "end" }), [turns.length, ask.isPending]);

  const send = (m: string) => {
    const msg = m.trim();
    if (!msg || !subjectId) return;
    setTurns((t) => [...t, { role: "user", text: msg }]);
    setText("");
    ask.mutate(msg);
  };

  return (
    <aside className="sticky top-14 flex h-[calc(100dvh-3.5rem)] w-full max-w-[400px] shrink-0 flex-col border-l border-line bg-surface max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:top-0 max-lg:z-50 max-lg:h-dvh max-lg:shadow-2xl" aria-label="Signal Copilot">
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-2">
          <IconSpark className="text-accent" />
          <div>
            <div className="text-sm font-semibold">Signal Copilot</div>
            <div className="text-[11.5px] text-muted truncate max-w-[260px]">Grounded in {subject.data?.name ?? "this subject"}</div>
          </div>
        </div>
        <button onClick={onClose} className="p-2 text-muted hover:text-ink" aria-label="Close Copilot"><IconClose /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {turns.length === 0 && (
          <div>
            <p className="text-sm text-muted">
              Ask about your papers, topics and plan. Answers come from your analysis and uploaded sources, and say which.
              {demo ? " In the demo, Copilot can explain but cannot change anything." : " Copilot asks before it changes anything."}
            </p>
            <div className="mt-4 flex flex-col gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)} className="border border-line px-3 py-2 text-left text-[13px] hover:border-line-strong hover:bg-surface-2">{s}</button>
              ))}
            </div>
          </div>
        )}
        <div className="space-y-4">
          {turns.map((t, i) => {
            if (t.role === "user") return <div key={i} className="ml-8 bg-surface-2 px-3 py-2 text-sm">{t.text}</div>;
            if (t.role === "error") return <div key={i} className="border-l-2 border-gold pl-3 text-sm text-muted">{t.text}</div>;
            return (
              <div key={i} className="space-y-3">
                {t.reply.blocks.map((b, j) => {
                  const k = KIND_LABEL[b.kind] ?? KIND_LABEL.note;
                  return (
                    <div key={j} className={cx("text-sm leading-relaxed", b.kind === "suggestion" && "border-l-2 border-gold pl-3")}>
                      <Badge tone={k.tone} className="mb-1.5">{k.label}</Badge>
                      <p>{b.text}</p>
                      {b.questions && b.questions.length > 0 && (
                        <ul className="mt-2 space-y-1.5">
                          {b.questions.map((q) => (
                            <li key={q.id} className="border-l border-line pl-2.5 text-[13px]">
                              <span>{q.text}</span>
                              <span className="block font-mono text-[11px] text-muted">{q.paper} · Q{q.number}{q.marks ? ` · ${q.marks} marks` : ""}{q.page ? ` · p.${q.page}` : ""}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {b.citations && b.citations.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          {b.citations.map((c, n) => c.link ? (
                            <Link key={n} href={link(c.link)} className="font-mono text-[11px] text-accent link">[{c.label}]</Link>
                          ) : <span key={n} className="font-mono text-[11px] text-muted">[{c.label}]</span>)}
                        </div>
                      )}
                    </div>
                  );
                })}
                {!demo && t.reply.actions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {t.reply.actions.map((a, n) => <Button key={n} size="sm" variant="quiet" onClick={() => setPending(a)}>{a.label}</Button>)}
                  </div>
                )}
              </div>
            );
          })}
          {ask.isPending && <div className="flex items-center gap-2 text-sm text-muted"><span className="inline-block h-1.5 w-1.5 animate-pulse bg-accent" /> Reading your analysis…</div>}
          {pending && (
            <div className="border border-line-strong p-3 text-sm" role="alertdialog" aria-label="Confirm action">
              <p className="font-medium">Confirm: {pending.label}?</p>
              <p className="mt-1 text-muted">This changes your study plan. You can undo it from the plan page.</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="primary" onClick={() => act.mutate(pending)} disabled={act.isPending}>Confirm</Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label htmlFor="copilot-input" className="sr-only">Message Signal Copilot</label>
        <div className="flex gap-2">
          <input id="copilot-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Ask about this subject…"
            className="h-10 flex-1 border border-line bg-bg px-3 text-sm outline-none focus:border-line-strong" />
          <Button type="submit" variant="primary" disabled={!text.trim() || ask.isPending}>Ask</Button>
        </div>
        <p className="mt-2 text-[11px] text-faint">Copilot never predicts exam questions. Check cited sources before relying on an answer.</p>
      </form>
    </aside>
  );
}
