"use client";
import type { Analysis, ObservatoryData, Paper, QuestionRow, Subject, User } from "@papersignal/contracts";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";

/** Rewrites app links that the API returns (always /app/...) into the current workspace base. */
export function useLink() {
  const { base } = useWorkspace();
  return (href: string) => (href.startsWith("/app") ? base + href.slice(4) : href);
}

export function useMe(enabled = true) {
  return useQuery({ queryKey: ["me"], queryFn: () => api<User>("/auth/me"), enabled, retry: false, staleTime: 60_000 });
}
export function useSubjects(enabled = true) {
  return useQuery({ queryKey: ["subjects"], queryFn: () => api<Subject[]>("/subjects"), enabled });
}
export function useSubject() {
  const { subjectId } = useWorkspace();
  return useQuery({ queryKey: ["subject", subjectId], queryFn: () => api<Subject>(`/subjects/${subjectId}`), enabled: !!subjectId });
}
export function useAnalysis() {
  const { subjectId } = useWorkspace();
  return useQuery({ queryKey: ["analysis", subjectId], queryFn: () => api<Analysis>(`/subjects/${subjectId}/analysis`), enabled: !!subjectId, retry: false });
}
export function usePapers() {
  const { subjectId } = useWorkspace();
  return useQuery({ queryKey: ["papers", subjectId], queryFn: () => api<Paper[]>(`/subjects/${subjectId}/papers`), enabled: !!subjectId });
}
export function useQuestions(params: Record<string, string | number | undefined | null> = {}) {
  const { subjectId } = useWorkspace();
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString();
  return useQuery({ queryKey: ["questions", subjectId, qs], queryFn: () => api<QuestionRow[]>(`/subjects/${subjectId}/questions${qs ? `?${qs}` : ""}`), enabled: !!subjectId });
}
export function useObservatory(params: Record<string, string | number | undefined | null> = {}) {
  const { subjectId } = useWorkspace();
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)])).toString();
  return useQuery({ queryKey: ["observatory", subjectId, qs], queryFn: () => api<ObservatoryData>(`/subjects/${subjectId}/observatory${qs ? `?${qs}` : ""}`), enabled: !!subjectId, placeholderData: (p) => p });
}

export type Capabilities = { server_ocr: boolean; job_pump: boolean; max_upload_mb: number; upload_chunk_mb: number };
/** What this deployment can do (browser OCR and the job pump are used on serverless hosts). */
export function useCapabilities(enabled = true) {
  return useQuery({ queryKey: ["capabilities"], queryFn: () => api<Capabilities>("/capabilities"), enabled, staleTime: Infinity, retry: 1 });
}
