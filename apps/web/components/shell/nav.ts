export type NavItem = { href: string; label: string; key?: string; demo?: boolean; hint?: string };
export type NavGroup = { title: string; blurb: string; items: NavItem[] };

/** The six environments from the product architecture, plus home and account. */
export const NAV: NavGroup[] = [
  { title: "Command", blurb: "What to do next", items: [
    { href: "", label: "Command Centre", key: "h", demo: true },
    { href: "/war-room", label: "Exam War Room", key: "w", demo: true },
  ] },
  { title: "The Archive", blurb: "Your papers", items: [
    { href: "/subjects", label: "Subjects", demo: true },
    { href: "/archive", label: "Archive", key: "a", demo: true },
    { href: "/upload", label: "Upload papers", key: "u" },
  ] },
  { title: "The Observatory", blurb: "Historical patterns", items: [
    { href: "/observatory", label: "Observatory", key: "o", demo: true },
    { href: "/exam-replay", label: "Exam Time Machine", key: "r", demo: true },
    { href: "/fingerprints", label: "Question fingerprints", key: "f", demo: true },
  ] },
  { title: "The Atlas", blurb: "How topics connect", items: [
    { href: "/atlas", label: "Knowledge Atlas", key: "k", demo: true },
  ] },
  { title: "The Strategy Room", blurb: "Plan your time", items: [
    { href: "/strategy", label: "Strategy Room", key: "s", demo: true },
    { href: "/optimiser", label: "Signal Optimiser", demo: true },
    { href: "/alternate-futures", label: "Alternate Futures", demo: true },
    { href: "/study-plan", label: "Study plan", key: "p" },
  ] },
  { title: "The Study Studio", blurb: "Practise and prepare", items: [
    { href: "/answer-studio", label: "Answer Architect", demo: true },
    { href: "/mock-exams", label: "Mock exams", key: "m" },
    { href: "/flashcards", label: "Flashcards", key: "c" },
    { href: "/focus", label: "Focus Room" },
  ] },
  { title: "The Evidence Ledger", blurb: "Check every claim", items: [
    { href: "/evidence", label: "Evidence Ledger", key: "e", demo: true },
    { href: "/progress", label: "Progress & Passport" },
    { href: "/community", label: "Community Archive" },
  ] },
];

export const ACCOUNT_NAV: NavItem[] = [
  { href: "/settings", label: "Settings" },
  { href: "/account", label: "Account & privacy" },
];

export const ALL_ITEMS = [...NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))), ...ACCOUNT_NAV.map((i) => ({ ...i, group: "Account" }))];

export function titleFor(path: string, base: string): { group: string; label: string } | null {
  const rest = path.slice(base.length) || "";
  let best: (typeof ALL_ITEMS)[number] | null = null;
  for (const it of ALL_ITEMS) {
    if (rest === it.href || (it.href && rest.startsWith(it.href + "/"))) if (!best || it.href.length > best.href.length) best = it;
  }
  if (!best && rest === "") best = ALL_ITEMS[0];
  if (rest.startsWith("/topics/")) return { group: "The Observatory", label: "Topic" };
  if (rest.startsWith("/papers/")) return { group: "The Archive", label: "Verification Studio" };
  if (rest.startsWith("/analysis/")) return { group: "The Observatory", label: "Analysis" };
  if (rest.startsWith("/onboarding")) return { group: "Command", label: "Onboarding" };
  return best ? { group: best.group, label: best.label } : null;
}
