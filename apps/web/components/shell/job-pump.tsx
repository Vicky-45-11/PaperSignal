"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useCapabilities } from "@/hooks/data";
import { api } from "@/lib/api";

const ACTIVE = ["queued", "validating", "extracting", "ocr_processing", "parsing", "embedding", "clustering", "analysing"];

/**
 * On serverless hosts there is no background worker. While the signed-in user has jobs
 * pending, this keeps one POST /api/jobs/pump request in flight; each request processes
 * jobs on the server for a bounded time. Renders nothing.
 */
export function JobPump() {
  const caps = useCapabilities();
  const enabled = !!caps.data?.job_pump;
  const qc = useQueryClient();
  const running = React.useRef(false);
  const jobs = useQuery({
    queryKey: ["jobs", "pump"],
    queryFn: () => api<{ state: string }[]>("/jobs"),
    enabled,
    refetchInterval: 4000,
  });
  const pending = (jobs.data ?? []).some((j) => ACTIVE.includes(j.state));
  React.useEffect(() => {
    if (!enabled || !pending || running.current) return;
    running.current = true;
    api<{ ran: number; pending: number }>("/jobs/pump", { method: "POST" })
      .then((r) => { if (r.ran) qc.invalidateQueries(); })
      .catch(() => {})
      .finally(() => { running.current = false; jobs.refetch(); });
  }, [enabled, pending, qc, jobs]);
  return null;
}
