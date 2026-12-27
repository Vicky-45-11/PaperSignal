"use client";
import * as TooltipP from "@radix-ui/react-tooltip";
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { usePrefs } from "@/lib/store";

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, retry: (n, e) => (e as { status?: number })?.status === 0 ? n < 3 : false, refetchOnWindowFocus: false } },
    queryCache: new QueryCache(), mutationCache: new MutationCache(),
  }));
  const theme = usePrefs((s) => s.theme);
  const motion = usePrefs((s) => s.motion);
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "observatory") el.dataset.theme = "observatory"; else delete el.dataset.theme;
    if (motion === "reduced") el.dataset.motion = "reduced"; else delete el.dataset.motion;
  }, [theme, motion]);
  return (
    <QueryClientProvider client={qc}>
      <TooltipP.Provider>{children}</TooltipP.Provider>
    </QueryClientProvider>
  );
}
