import type { Metadata } from "next";
import { UserWorkspace } from "@/components/shell/workspaces";

export const metadata: Metadata = { title: "Workspace", robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <UserWorkspace>{children}</UserWorkspace>;
}
