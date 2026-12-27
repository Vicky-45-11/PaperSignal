"use client";
import type { Analysis, Topic } from "@papersignal/contracts";
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { Badge, EvidenceBadge, LinkButton, PageHeader, Panel, Tabs, TabPanel, cx } from "@/components/ui";
import { UNIT_COLOR } from "@/components/viz";
import { pct } from "@/lib/api";
import { useWorkspace } from "@/lib/subject-context";
import { WithAnalysis } from "./common";

type TopicNodeData = { topic: Topic; dim: boolean; selected: boolean };

function TopicNode({ data }: NodeProps<Node<TopicNodeData>>) {
  const t = data.topic;
  const s = t.score?.score ?? 0;
  return (
    <div className={cx("w-[180px] border bg-surface px-2.5 py-2 text-left shadow-sm transition-opacity", data.selected ? "border-line-strong ring-1 ring-ink" : "border-line", data.dim && "opacity-25")}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-line-strong" />
      <div className="flex items-start justify-between gap-2">
        <span className="text-[12.5px] leading-tight">{t.label}</span>
        <span className="num text-[12px]">{s.toFixed(0)}</span>
      </div>
      <div className="mt-1.5 h-1 w-full bg-surface-2"><div className="h-full" style={{ width: `${s}%`, background: UNIT_COLOR(t.unit_position) }} /></div>
      {t.mastery != null && <div className="mt-1 font-mono text-[10px] text-muted">mastery {pct(t.mastery)}</div>}
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-line-strong" />
    </div>
  );
}
const nodeTypes = { topic: TopicNode };

function layout(a: Analysis) {
  // Columns by prerequisite depth (learning order), rows grouped by unit then score.
  const prereq = a.relationships.filter((r) => r.kind === "prerequisite");
  const depth: Record<string, number> = {};
  const keys = a.topics.map((t) => t.key);
  const parents = (k: string) => prereq.filter((r) => r.target === k).map((r) => r.source);
  const d = (k: string, seen = new Set<string>()): number => {
    if (depth[k] != null) return depth[k];
    if (seen.has(k)) return 0;
    seen.add(k);
    const ps = parents(k).filter((p) => keys.includes(p));
    return (depth[k] = ps.length ? 1 + Math.max(...ps.map((p) => d(p, seen))) : 0);
  };
  keys.forEach((k) => d(k));
  const cols: Record<number, Topic[]> = {};
  for (const t of a.topics) (cols[depth[t.key]] ??= []).push(t);
  const pos: Record<string, { x: number; y: number }> = {};
  Object.entries(cols).forEach(([c, ts]) => {
    ts.sort((x, y) => (x.unit_position ?? 9) - (y.unit_position ?? 9) || (y.score?.score ?? 0) - (x.score?.score ?? 0));
    ts.forEach((t, i) => (pos[t.key] = { x: (i - (ts.length - 1) / 2) * 196, y: +c * 118 }));
  });
  return pos;
}

export default function Atlas() {
  return <WithAnalysis>{(a) => <AtlasView a={a} />}</WithAnalysis>;
}

function AtlasView({ a }: { a: Analysis }) {
  const { base } = useWorkspace();
  const sp = useSearchParams();
  const [sel, setSel] = React.useState<string | null>(sp.get("focus"));
  const [showCo, setShowCo] = React.useState(false);
  const pos = React.useMemo(() => layout(a), [a]);
  const rels = a.relationships.filter((r) => r.kind === "prerequisite" || showCo);
  const neighbours = React.useMemo(() => {
    if (!sel) return null;
    const n = new Set([sel]);
    rels.forEach((r) => { if (r.source === sel) n.add(r.target); if (r.target === sel) n.add(r.source); });
    return n;
  }, [sel, rels]);
  const nodes: Node<TopicNodeData>[] = a.topics.map((t) => ({ id: t.key, type: "topic", position: pos[t.key] ?? { x: 0, y: 0 }, data: { topic: t, dim: !!neighbours && !neighbours.has(t.key), selected: sel === t.key } }));
  const edges: Edge[] = rels.map((r, i) => ({
    id: `e${i}`, source: r.source, target: r.target, animated: false,
    style: { stroke: r.kind === "prerequisite" ? "var(--text-muted)" : "var(--gold)", strokeWidth: r.kind === "prerequisite" ? 1.5 : 1, strokeDasharray: r.verified ? undefined : "4 3", opacity: neighbours && !(neighbours.has(r.source) && neighbours.has(r.target)) ? 0.1 : 0.9 },
    markerEnd: r.kind === "prerequisite" ? { type: MarkerType.ArrowClosed, width: 14, height: 14, color: "var(--text-muted)" } : undefined,
  }));
  const t = a.topics.find((x) => x.key === sel);
  const tRels = rels.filter((r) => r.source === sel || r.target === sel);
  const label = (k: string) => a.topics.find((x) => x.key === k)?.label ?? k;

  return (
    <>
      <PageHeader kicker="The Atlas" title="How the syllabus fits together">
        Rows follow learning order from the official prerequisite list: everything in a row builds on the rows above it. Card bars show the Signal Score, coloured by unit.
      </PageHeader>
      <Tabs tabs={[{ value: "graph", label: "Graph" }, { value: "list", label: "Accessible list" }]}>
        <TabPanel value="graph" >
          <div className="mb-3 flex flex-wrap items-center gap-4 text-[12.5px] text-muted">
            <span className="flex items-center gap-1.5"><span className="h-px w-6 bg-muted" /> prerequisite (syllabus)</span>
            <span className="flex items-center gap-1.5"><span className="h-px w-6 border-t border-dashed border-gold" /> inferred, not verified</span>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={showCo} onChange={(e) => setShowCo(e.target.checked)} /> Show co-occurrence links</label>
            {sel && <button className="link" onClick={() => setSel(null)}>Clear focus</button>}
          </div>
          <div className="relative">
            <div className="h-[74vh] min-h-[480px] border border-line bg-surface">
              <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.06 }} minZoom={0.3} maxZoom={1.6} nodesDraggable nodesConnectable={false}
                onNodeClick={(_, n) => setSel(n.id === sel ? null : n.id)} onPaneClick={() => setSel(null)} proOptions={{ hideAttribution: true }}>
                <Background gap={24} size={1} color="var(--chart-grid)" />
                <Controls showInteractive={false} />
              </ReactFlow>
            </div>
            <aside className="mt-4 xl:absolute xl:right-3 xl:top-3 xl:mt-0 xl:w-[300px]">
              {t ? (
                <Panel>
                  <div className="kicker mb-1">{t.unit?.split(" — ")[0]}</div>
                  <h3 className="h3">{t.label}</h3>
                  <div className="mt-2 flex items-center gap-2"><span className="num text-2xl">{t.score.score.toFixed(0)}</span><EvidenceBadge strength={t.score.evidence_strength} /></div>
                  <p className="mt-1 text-[12.5px] text-muted">{t.score.evidence_text}</p>
                  <ul className="mt-4 space-y-1.5 text-sm">
                    {tRels.map((r, i) => (
                      <li key={i}>{r.target === sel ? <>Needs <button className="link" onClick={() => setSel(r.source)}>{label(r.source)}</button></> : <>Leads to <button className="link" onClick={() => setSel(r.target)}>{label(r.target)}</button></>}
                        {" "}<span className="text-[11px] text-faint">{r.kind.replace("_", " ")}</span>{!r.verified && <Badge tone="warn" className="ml-1">inferred</Badge>}</li>
                    ))}
                  </ul>
                  <LinkButton href={`${base}/topics/${t.key}`} size="sm" variant="primary" className="mt-4">Open topic</LinkButton>
                </Panel>
              ): <p className="bg-surface/90 p-2 text-[12.5px] text-muted">Select a topic to see what it depends on and what it unlocks. Drag cards to rearrange; scroll to zoom.</p>}
            </aside>
          </div>
        </TabPanel>
        <TabPanel value="list" >
          <ul className="divide-y divide-line border-y border-line">
            {[...a.topics].sort((x, y) => (x.unit_position ?? 9) - (y.unit_position ?? 9)).map((tp) => {
              const pre = a.relationships.filter((r) => r.kind === "prerequisite" && r.target === tp.key).map((r) => label(r.source));
              return (
                <li key={tp.key} className="grid gap-2 py-2.5 text-sm sm:grid-cols-[1fr_1fr_60px]">
                  <Link className="hover:underline" href={`${base}/topics/${tp.key}`}>{tp.label}</Link>
                  <span className="text-muted">{pre.length ? `Requires: ${pre.join(", ")}` : "No prerequisites"}</span>
                  <span className="num text-right">{tp.score.score.toFixed(0)}</span>
                </li>
              );
            })}
          </ul>
        </TabPanel>
      </Tabs>
    </>
  );
}
