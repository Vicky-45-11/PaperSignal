"use client";
import dynamic from "next/dynamic";
import { SkeletonBlock } from "@/components/ui";

/** The tools keep their state in localStorage, so they render only in the browser. */
export const StudyToolsClient = dynamic(() => import("./study-tools").then((m) => m.StudyTools), {
  ssr: false,
  loading: () => <div className="mx-auto max-w-[1240px] border-t border-line px-5 py-14 sm:px-8"><SkeletonBlock rows={8} /></div>,
});
