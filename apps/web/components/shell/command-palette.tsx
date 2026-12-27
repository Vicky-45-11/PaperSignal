"use client";
import * as DialogP from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useAnalysis } from "@/hooks/data";
import { usePrefs } from "@/lib/store";
import { useWorkspace } from "@/lib/subject-context";
import { ALL_ITEMS } from "./nav";

const itemCls = "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm aria-selected:bg-accent-soft aria-selected:text-ink";
const groupCls = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:text-faint";

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { base, demo } = useWorkspace();
  const router = useRouter();
  const analysis = useAnalysis();
  const setTheme = usePrefs((s) => s.setTheme);
  const theme = usePrefs((s) => s.theme);
  const setCopilot = usePrefs((s) => s.setCopilot);
  const go = (href: string) => { onOpenChange(false); router.push(href); };
  const topics = analysis.data?.topics ?? [];

  return (
    <DialogP.Root open={open} onOpenChange={onOpenChange}>
      <DialogP.Portal>
        <DialogP.Overlay className="fixed inset-0 z-[60] bg-ink/35" />
        <DialogP.Content className="fixed left-1/2 top-[12vh] z-[61] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 border border-line-strong bg-surface shadow-2xl" aria-describedby={undefined}>
          <DialogP.Title className="sr-only">Command palette</DialogP.Title>
          <Command label="Command palette" loop>
            <Command.Input autoFocus placeholder="Jump to a page, topic or action…" className="h-12 w-full border-b border-line bg-transparent px-4 text-[15px] outline-none placeholder:text-faint" />
            <Command.List className="max-h-[60vh] overflow-y-auto pb-2">
              <Command.Empty className="px-4 py-6 text-sm text-muted">Nothing matches. Try a topic name such as “attention”.</Command.Empty>
              <Command.Group heading="Go to" className={groupCls}>
                {ALL_ITEMS.filter((i) => !demo || i.demo).map((i) => (
                  <Command.Item key={i.href} value={`${i.label} ${i.group}`} onSelect={() => go(base + i.href)} className={itemCls}>
                    <span>{i.label} <span className="text-faint">· {i.group}</span></span>
                    {i.key && <span className="font-mono text-[11px] text-faint">g {i.key}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
              {topics.length > 0 && (
                <Command.Group heading="Topics" className={groupCls}>
                  {topics.map((t) => (
                    <Command.Item key={t.key} value={`topic ${t.label} ${t.keywords.join(" ")}`} onSelect={() => go(`${base}/topics/${t.key}`)} className={itemCls}>
                      <span className="truncate">{t.label}</span>
                      <span className="num text-xs text-muted">{t.score?.score?.toFixed(0)}</span>
                    </Command.Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Actions" className={groupCls}>
                {!demo && <Command.Item onSelect={() => go(`${base}/upload`)} className={itemCls}>Upload past papers</Command.Item>}
                {!demo && <Command.Item onSelect={() => go(`${base}/mock-exams`)} className={itemCls}>Start a mock examination</Command.Item>}
                <Command.Item onSelect={() => { onOpenChange(false); setCopilot(true); }} className={itemCls}>Ask Signal Copilot <span className="font-mono text-[11px] text-faint">⌘J</span></Command.Item>
                <Command.Item onSelect={() => { setTheme(theme === "observatory" ? "scholar" : "observatory"); onOpenChange(false); }} className={itemCls}>
                  Switch to {theme === "observatory" ? "Digital Scholar (light)" : "Signal Observatory (dark)"}
                </Command.Item>
                <Command.Item onSelect={() => go("/methodology")} className={itemCls}>Read the methodology</Command.Item>
                <Command.Item onSelect={() => go("/help")} className={itemCls}>Help centre</Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogP.Content>
      </DialogP.Portal>
    </DialogP.Root>
  );
}
