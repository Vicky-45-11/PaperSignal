import type { Metadata } from "next";
import { DemoWorkspace } from "@/components/shell/workspaces";

export const metadata: Metadata = {
  title: "Live demo",
  description: "Explore PaperSignal on sixteen synthetic past papers for a fictional Deep Learning course, analysed by the real engine.",
  alternates: { canonical: "/demo" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <DemoWorkspace>{children}</DemoWorkspace>;
}
