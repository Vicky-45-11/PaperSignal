"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

type Prefs = {
  subjectId: string | null;
  theme: "scholar" | "observatory";
  motion: "system" | "reduced";
  sidebarCollapsed: boolean;
  copilotOpen: boolean;
  setSubject: (id: string | null) => void;
  setTheme: (t: Prefs["theme"]) => void;
  setMotion: (m: Prefs["motion"]) => void;
  toggleSidebar: () => void;
  setCopilot: (o: boolean) => void;
};

export const usePrefs = create<Prefs>()(
  persist(
    (set) => ({
      subjectId: null,
      theme: "scholar",
      motion: "system",
      sidebarCollapsed: false,
      copilotOpen: false,
      setSubject: (subjectId) => set({ subjectId }),
      setTheme: (theme) => set({ theme }),
      setMotion: (motion) => set({ motion }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setCopilot: (copilotOpen) => set({ copilotOpen }),
    }),
    { name: "papersignal.prefs", partialize: (s) => ({ subjectId: s.subjectId, theme: s.theme, motion: s.motion, sidebarCollapsed: s.sidebarCollapsed }) },
  ),
);
