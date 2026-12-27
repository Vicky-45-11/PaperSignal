"use client";
import { createContext, useContext } from "react";

/** Which subject the workspace shows, and whether it is the read-only public demo. */
export type Workspace = { subjectId: string | null; demo: boolean; base: "/app" | "/demo" };
export const WorkspaceContext = createContext<Workspace>({ subjectId: null, demo: false, base: "/app" });
export const useWorkspace = () => useContext(WorkspaceContext);
