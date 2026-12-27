import data from "./helper-data.json";

/* The Helper's catalogue (thehelpers.tech), imported at its owner's request.
   Files themselves are served by The Helper's own reader, so resource links point there. */

export type HelperItem = { n: string; u: string; c?: string };
export type HelperSubject = { name: string; slug: string; codes: string[]; syllabus: string | null; pyqs: HelperItem[]; notes: HelperItem[]; strategies: HelperItem[] };
export type HelperSemester = { n: number; subjects: HelperSubject[] };
export type HelperBranch = { id: string; label: string; subjects: [number, string][] };
export type HelperCt = { id: string; name: string; code: string; groups: { t: string; papers: { n: string; u: string }[] }[] };

const D = data as unknown as { semesters: HelperSemester[]; branches: HelperBranch[]; ct: HelperCt[] };

export const HELPER_ORIGIN = "https://www.thehelpers.tech";
export const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
export const semesters = D.semesters;
export const branches = D.branches;
export const ctPapers = D.ct;

export function semester(n: number) { return D.semesters.find((s) => s.n === n); }
export function subject(n: number, slug: string) { return semester(n)?.subjects.find((s) => s.slug === slug); }
export function fileUrl(u: string) { return u.startsWith("http") ? u : HELPER_ORIGIN + u; }
export function resourceCount(s: HelperSubject) { return s.pyqs.length + s.notes.length + s.strategies.length; }

/** Light index for client-side search and branch filtering. */
export type SubjectIndexRow = { n: number; name: string; slug: string; codes: string[]; count: number };
export function subjectIndex(n?: number): SubjectIndexRow[] {
  return D.semesters.filter((s) => n === undefined || s.n === n).flatMap((s) => s.subjects.map((x) => ({ n: s.n, name: x.name, slug: x.slug, codes: x.codes, count: resourceCount(x) })));
}
export function branchIndex() { return D.branches.map((b) => ({ id: b.id, label: b.label, subjects: b.subjects.map(([n, name]) => `${n}|${name}`) })); }
