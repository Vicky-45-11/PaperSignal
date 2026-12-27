"use client";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { ErrorState, Skeleton } from "@/components/ui";
import { useMe, useSubjects } from "@/hooks/data";
import { api } from "@/lib/api";
import { usePrefs } from "@/lib/store";
import { WorkspaceContext } from "@/lib/subject-context";
import { AppShell } from "./app-shell";

function ShellSkeleton() {
  return (
    <div className="flex min-h-dvh" aria-busy="true" aria-label="Loading workspace">
      <div className="hidden w-[252px] border-r border-line bg-surface lg:block" />
      <div className="flex-1 p-10 space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-4 w-96" /><Skeleton className="h-64 w-full" /></div>
    </div>
  );
}

/** Public, read-only workspace on the synthetic demo subject. */
export function DemoWorkspace({ children }: { children: React.ReactNode }) {
  const demo = useQuery({ queryKey: ["demo"], queryFn: () => api<{ subject_id: string | null; notice: string }>("/demo"), staleTime: Infinity });
  if (demo.isLoading) return <ShellSkeleton />;
  if (demo.error || !demo.data?.subject_id) {
    return <div className="mx-auto max-w-xl p-10"><ErrorState error={demo.error ?? new Error("The demo workspace is not available on this server. Run the demo seed (python -m papersignal.seed).")} retry={() => demo.refetch()} /></div>;
  }
  return (
    <WorkspaceContext.Provider value={{ subjectId: demo.data.subject_id, demo: true, base: "/demo" }}>
      <AppShell>{children}</AppShell>
    </WorkspaceContext.Provider>
  );
}

/** Authenticated workspace. Picks the remembered subject, else the first one; sends new users to onboarding. */
export function UserWorkspace({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const subjects = useSubjects(!!me.data);
  const stored = usePrefs((s) => s.subjectId);
  const setSubject = usePrefs((s) => s.setSubject);
  const router = useRouter();
  const pathname = usePathname();
  const list = subjects.data;
  const own = list?.filter((s) => !s.is_demo) ?? [];
  const subjectId = list?.find((s) => s.id === stored)?.id ?? own[0]?.id ?? null;

  React.useEffect(() => {
    if (subjectId && subjectId !== stored) setSubject(subjectId);
  }, [subjectId, stored, setSubject]);
  React.useEffect(() => {
    if (me.error) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me.error, pathname, router]);
  React.useEffect(() => {
    if (me.data && list && !own.length && !me.data.profile?.onboarded && !pathname.startsWith("/app/onboarding")) router.replace("/app/onboarding");
  }, [me.data, list, own.length, pathname, router]);

  if (me.isLoading || (me.data && subjects.isLoading)) return <ShellSkeleton />;
  if (me.error) return <ShellSkeleton />;
  return (
    <WorkspaceContext.Provider value={{ subjectId, demo: false, base: "/app" }}>
      <AppShell>{children}</AppShell>
    </WorkspaceContext.Provider>
  );
}
