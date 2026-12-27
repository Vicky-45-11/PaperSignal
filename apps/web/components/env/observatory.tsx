"use client";
import Link from "next/link";
import * as React from "react";
import { Badge, Button, EvidenceBadge, Notice, PageHeader, Panel, Section, Select, SkeletonBlock, ErrorState, Tabs, TabPanel } from "@/components/ui";
import { DataTable, Heatmap, Histogram, HBars, TableToggle, UNIT_COLOR, UnitStack } from "@/components/viz";
import { useObservatory } from "@/hooks/data";
import { INTENT_LABEL } from "@/lib/labels";
import { pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { NoSubject } from "./common";

type F = { year_from?: string; year_to?: string; session?: string; unit?: string; intent?: string; min_marks?: string };

export default function Observatory() {
  const { subjectId, base } = useWorkspace();
  const [f, setF] = React.useState<F>({});
  const [tab, setTab] = React.useState("heatmap");
  const q = useObservatory(f);
  if (!subjectId) return <NoSubject />;
  const d = q.data;
  const set = (k: keyof F) => (e: React.ChangeEvent<HTMLSelectElement>) => setF((o) => ({ ...o, [k]: e.target.value || undefined }));
  const active = Object.values(f).some(Boolean);

  return (
    <>
      <PageHeader kicker="The Observatory" title="Historical patterns, paper by paper">
        Every figure on this page is computed from the questions that match your filters. Click any topic to open its evidence.
      </PageHeader>

      <div className="sticky top-14 z-20 -mx-4 mb-8 flex flex-wrap items-end gap-3 border-b border-line bg-bg/95 px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10" role="group" aria-label="Filters">
        <FilterSelect label="From" value={f.year_from} onChange={set("year_from")} options={(d?.all_years ?? []).map((y) => [String(y), String(y)])} />
        <FilterSelect label="To" value={f.year_to} onChange={set("year_to")} options={(d?.all_years ?? []).map((y) => [String(y), String(y)])} />
        <FilterSelect label="Session" value={f.session} onChange={set("session")} options={[["Even/Summer", "Apr/May (even)"], ["Odd/Winter", "Nov/Dec (odd)"]]} />
        <FilterSelect label="Unit" value={f.unit} onChange={set("unit")} options={Object.entries(d?.units ?? {}).map(([k, v]) => [k, v.split(" — ")[0]])} />
        <FilterSelect label="Intent" value={f.intent} onChange={set("intent")} options={Object.entries(INTENT_LABEL)} />
        <FilterSelect label="Marks" value={f.min_marks} onChange={set("min_marks")} options={[["5", "5+ marks"], ["10", "10+ marks"], ["13", "13+ marks"]]} />
        {active && <Button size="sm" variant="ghost" onClick={() => setF({})}>Clear filters</Button>}
        <div className="ml-auto text-right text-[12.5px] text-muted">
          {d && <><span className="num text-ink">{d.sample.papers}</span> papers · <span className="num text-ink">{d.sample.questions}</span> questions <EvidenceBadge strength={d.sample.evidence_strength} /></>}
          {q.isFetching && <span className="ml-2 text-faint">updating…</span>}
        </div>
      </div>

      {q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !d ? <SkeletonBlock rows={8} /> : d.sample.questions === 0 ? (
        <Notice title="No questions match these filters">Widen the year range or clear a filter.</Notice>
      ) : (
        <>
          <Tabs value={tab} onValueChange={setTab} tabs={[{ value: "heatmap", label: "Topic × paper" }, { value: "units", label: "Unit weight over time" }, { value: "shape", label: "Paper structure" }]}>
            <TabPanel value="heatmap" >
              <TableToggle table={<DataTable head={["Topic", ...d.papers.map((p) => p.label)]} rows={d.matrix.map((r) => [r.label, ...r.cells.map((c) => c.marks)])} />}>
                <Heatmap cols={d.papers} rowHref={(k) => `${base}/topics/${k}`}
                  rows={d.matrix.map((r) => ({ key: r.topic, label: r.label, unit: r.unit, cells: r.cells.map((c) => c.marks) }))} />
              </TableToggle>
              <p className="mt-2 text-[12px] text-faint">Either-or alternatives are counted at full marks for each topic offered, because a student could answer either.</p>
            </TabPanel>
            <TabPanel value="units" >
              <TableToggle table={<DataTable head={["Paper", ...Object.values(d.units)]} rows={d.timeline.map((t) => [t.label, ...Object.keys(d.units).map((k) => +(t.units[k] ?? 0).toFixed(1))])} />}>
                <UnitStack timeline={d.timeline} units={d.units} height={240} />
              </TableToggle>
            </TabPanel>
            <TabPanel value="shape" >
              <div className="grid gap-8 lg:grid-cols-2">
                <div>
                  <h3 className="h4 mb-3">Section layouts seen</h3>
                  <ul className="space-y-3">
                    {d.structure_variants.map((v, i) => (
                      <li key={i} className="border-l-2 border-line-strong pl-3 text-sm">
                        <div className="num">{Object.entries(v.sections).map(([s, n]) => `Part ${s}: ${n}`).join(" · ")}</div>
                        <div className="text-[12px] text-muted">{v.papers.join(", ")}</div>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="h4 mb-3">Marks per question</h3>
                  <Histogram bins={d.marks_distribution.map((m) => m.count)} labels={d.marks_distribution.map((m) => `${m.marks}`)} height={150} />
                  <p className="mt-2 text-[12px] text-faint">Number of questions at each mark value.</p>
                </div>
              </div>
            </TabPanel>
          </Tabs>

          <div className="mt-12 grid gap-10 lg:grid-cols-3">
            <Section kicker="Recent emphasis" title="Rising in recent papers">
              {d.emerging.length ? (
                <ul className="space-y-3">
                  {d.emerging.slice(0, 6).map((e) => (
                    <li key={e.topic} className="text-sm">
                      <Link className="hover:underline" href={`${base}/topics/${e.topic}`}>{e.label}</Link>
                      <div className="num text-[12px] text-muted">{pct(e.overall_rate)} of all papers → {pct(e.recent_rate)} of the last {d.stats[e.topic]?.recent_window ?? 4}</div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">No topic is notably more frequent recently.</p>}
            </Section>
            <Section kicker="Long absences" title="Not seen for a while">
              {d.gaps.length ? (
                <ul className="space-y-3">
                  {d.gaps.map((g) => (
                    <li key={g.topic} className="text-sm">
                      <Link className="hover:underline" href={`${base}/topics/${g.topic}`}>{g.label}</Link>
                      <div className="text-[12px] text-muted">Last seen {g.last_seen} · {g.papers_since_last} papers ago</div>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">No long absences in this range.</p>}
              <p className="mt-3 text-[12px] text-faint">{d.gap_note}</p>
            </Section>
            <Section kicker="Weight by unit" title="Marks share">
              <HBars format={(v) => v.toFixed(0)} items={d.unit_distribution.map((u) => ({ key: String(u.unit), label: u.label.split(" — ")[0] + " · " + (u.label.split(" — ")[1] ?? ""), value: u.marks, color: UNIT_COLOR(u.unit) }))} />
              <p className="mt-2 text-[12px] text-faint">Total offered marks across the filtered papers.</p>
            </Section>
          </div>

          <div className="mt-6 grid gap-10 lg:grid-cols-[1.3fr_1fr]">
            <Section kicker="Repeated question families" title="Questions that keep coming back, reworded">
              <ul className="divide-y divide-line border-y border-line">
                {d.repeated_families.slice(0, 8).map((fam) => (
                  <li key={fam.family} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link className="text-sm font-medium hover:underline" href={`${base}/topics/${fam.topic}`}>{fam.label}</Link>
                      <span className="num shrink-0 text-[12px] text-muted">{fam.count}× in {fam.papers} papers</span>
                    </div>
                    <p className="mt-1 text-[13px] text-muted">“{fam.examples[0]?.text}” <span className="font-mono text-[11px]">({fam.examples[0]?.paper})</span></p>
                  </li>
                ))}
              </ul>
            </Section>
            <Section kicker="Question intent" title="What examiners ask you to do">
              <IntentTable rows={d.intent_trends} />
            </Section>
          </div>
        </>
      )}
    </>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value?: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: [string, string][] }) {
  return (
    <label className="text-[12px]">
      <span className="mb-1 block font-mono uppercase tracking-wider text-faint">{label}</span>
      <Select value={value ?? ""} onChange={onChange} className="h-9 w-auto min-w-[110px] text-[13px]">
        <option value="">All</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </Select>
    </label>
  );
}

function IntentTable({ rows }: { rows: ({ year: number } & Record<string, number>)[] }) {
  const intents = Object.keys(INTENT_LABEL).filter((k) => rows.some((r) => r[k]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead><tr><th className="py-1 text-left font-normal text-muted">Intent</th>{rows.map((r) => <th key={r.year} className="num px-1 font-normal text-faint">{String(r.year).slice(2)}</th>)}</tr></thead>
        <tbody>
          {intents.map((k) => {
            const max = Math.max(1, ...rows.map((r) => r[k] ?? 0));
            return (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5 pr-2">{INTENT_LABEL[k]}</td>
                {rows.map((r) => (
                  <td key={r.year} className="px-1 text-center" title={`${INTENT_LABEL[k]} ${r.year}: ${r[k] ?? 0}`}>
                    <span className="mx-auto block rounded-full bg-accent" style={{ width: 4 + ((r[k] ?? 0) / max) * 12, height: 4 + ((r[k] ?? 0) / max) * 12, opacity: r[k] ? 1 : 0.12 }} />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-faint">Dot size is the number of questions with that intent in each year. <Badge>derived</Badge> Intent is detected from command verbs.</p>
    </div>
  );
}
