/* Minimal line icons drawn for PaperSignal (1.5px strokes, 20px grid). */
import * as React from "react";
type P = React.SVGProps<SVGSVGElement>;
const I = ({ children, ...p }: P & { children: React.ReactNode }) => (
  <svg viewBox="0 0 20 20" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden {...p}>{children}</svg>
);
export const IconMenu = (p: P) => <I {...p}><path d="M3 5.5h14M3 10h14M3 14.5h14" /></I>;
export const IconClose = (p: P) => <I {...p}><path d="M5 5l10 10M15 5L5 15" /></I>;
export const IconSearch = (p: P) => <I {...p}><circle cx="9" cy="9" r="5.5" /><path d="M13.2 13.2L17 17" /></I>;
export const IconSidebar = (p: P) => <I {...p}><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1" /><path d="M7.5 3.75v12.5" /></I>;
export const IconSun = (p: P) => <I {...p}><circle cx="10" cy="10" r="3.25" /><path d="M10 2.5v1.5M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1 1M14.3 14.3l1 1M4.7 15.3l1-1M14.3 5.7l1-1" /></I>;
export const IconMoon = (p: P) => <I {...p}><path d="M15.5 12.3A6.25 6.25 0 017.7 4.5a6.25 6.25 0 107.8 7.8z" /></I>;
export const IconSpark = (p: P) => <I {...p}><path d="M3 10.5h3l1.5-4 2.5 8 2-6 1.5 3H17" /></I>;
export const IconChevron = (p: P) => <I {...p}><path d="M7.5 5l5 5-5 5" /></I>;
export const IconDown = (p: P) => <I {...p}><path d="M5 7.5l5 5 5-5" /></I>;
export const IconUpload = (p: P) => <I {...p}><path d="M10 13V3.5M6 7.5l4-4 4 4M3.5 13.5v3h13v-3" /></I>;
export const IconExternal = (p: P) => <I {...p}><path d="M11 3.5h5.5V9M16.5 3.5L9 11M14 12v4.5H3.5V6H8" /></I>;
export const IconCheck = (p: P) => <I {...p}><path d="M4 10.5l4 4 8-9" /></I>;
export const IconFlag = (p: P) => <I {...p}><path d="M4.5 17V3.5M4.5 4h9l-2 3 2 3h-9" /></I>;
export const IconPlay = (p: P) => <I {...p}><path d="M6 4l10 6-10 6z" /></I>;
export const IconPause = (p: P) => <I {...p}><path d="M6.5 4v12M13.5 4v12" /></I>;
export const IconDoc = (p: P) => <I {...p}><path d="M5 2.75h7l3.5 3.5V17.25H5z" /><path d="M12 2.75v3.5h3.5" /></I>;
export const IconArrow = (p: P) => <I {...p}><path d="M3.5 10h13M11.5 5l5 5-5 5" /></I>;
