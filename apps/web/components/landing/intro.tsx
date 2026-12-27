"use client";
import { Wordmark } from "@papersignal/ui";
import * as React from "react";

/**
 * Opening sequence (about 5 s, once per session, skippable, never shown with reduced motion):
 * a paper appears, question lines highlight, related lines connect, a timeline of years forms,
 * the questions gather into topic clusters, the clusters spread into a recurrence map,
 * and the map resolves into the PaperSignal identity.
 */
const DURATION = 5200;
const W = 640, H = 420;
const LINES = 10;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const seg = (t: number, a: number, b: number) => ease(Math.max(0, Math.min(1, (t - a) / (b - a))));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const lineY = (i: number) => 92 + i * 25;
const lineW = [150, 120, 168, 96, 140, 158, 110, 132, 150, 90];
const HIGHLIGHT = [1, 4, 7];
const clusterOf = [0, 1, 0, 2, 1, 2, 0, 1, 2, 0];
const CLUSTERS = [{ x: 200, y: 170 }, { x: 320, y: 120 }, { x: 440, y: 180 }];

function done_() { try { sessionStorage.setItem("ps.intro", "1"); } catch { /* storage unavailable */ } }

export function Intro() {
  const [t, setT] = React.useState<number | null>(null);
  const [gone, setGone] = React.useState(false);
  const raf = React.useRef(0);
  const done = React.useCallback(() => { done_(); setGone(true); }, []);

  React.useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
    let seen = false;
    try { seen = sessionStorage.getItem("ps.intro") === "1"; } catch { /* storage unavailable */ }
    if (reduced || seen) { setGone(true); return; }
    const start = performance.now();
    const tick = (now: number) => {
      const v = Math.min(1.12, (now - start) / DURATION);
      setT(v);
      if (v < 1.12) raf.current = requestAnimationFrame(tick); else done();
    };
    raf.current = requestAnimationFrame(tick);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") skip(); };
    window.addEventListener("keydown", onKey);
    return () => { cancelAnimationFrame(raf.current); window.removeEventListener("keydown", onKey); };
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  const skip = () => { cancelAnimationFrame(raf.current); done(); };
  if (gone || t == null) return null;

  const pIn = seg(t, 0, 0.14), pHi = seg(t, 0.16, 0.3), pCon = seg(t, 0.3, 0.44), pTime = seg(t, 0.44, 0.58);
  const pClu = seg(t, 0.58, 0.72), pMap = seg(t, 0.72, 0.86), pId = seg(t, 0.86, 0.98), pOut = seg(t, 1.0, 1.12);
  const years = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-bg" style={{ opacity: 1 - pOut }}>
      <div aria-hidden="true" className="contents">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-[min(92vw,760px)]" style={{ opacity: 1 - pId * 0.85 }}>
        {/* the examination paper */}
        <g style={{ opacity: pIn * (1 - pClu) }}>
          <path d="M210 52h170l40 40v290H210z" fill="var(--surface)" stroke="var(--text)" strokeWidth={1.2} />
          <path d="M380 52v40h40" fill="none" stroke="var(--text)" strokeWidth={1.2} />
        </g>
        {/* question lines */}
        {Array.from({ length: LINES }).map((_, i) => {
          const hi = HIGHLIGHT.includes(i);
          const w = lineW[i] * seg(t, 0.02 + i * 0.01, 0.12 + i * 0.01);
          const c = CLUSTERS[clusterOf[i]];
          const k = pClu;
          const x0 = 232, y0 = lineY(i);
          const cx = lerp(x0 + w / 2, c.x + ((i % 3) - 1) * 14, k);
          const cy = lerp(y0, c.y + (Math.floor(i / 3) - 1) * 12, k);
          // map positions: a recurrence grid (topics × years)
          const gx = 140 + (i % 8) * 50, gy = 150 + clusterOf[i] * 46;
          const mx = lerp(cx, gx, pMap), my = lerp(cy, gy, pMap);
          const len = lerp(w, 0, k);
          return (
            <g key={i}>
              {hi && <rect x={x0 - 4} y={y0 - 7} width={(lineW[i] + 8) * pHi} height={14} fill="var(--gold)" opacity={0.35 * (1 - k)} />}
              <line x1={mx - len / 2} x2={mx + len / 2} y1={my} y2={my} stroke="var(--text)" strokeWidth={2} strokeLinecap="round" opacity={1 - pMap * 0.2} />
              <circle cx={mx} cy={my} r={lerp(0, 4 + (i % 3) * 2.5, Math.max(k, 0))} fill={k > 0 ? `var(--chart-${clusterOf[i] + 1})` : "transparent"} />
            </g>
          );
        })}
        {/* connections between related (highlighted) questions */}
        <g style={{ opacity: pCon * (1 - pClu) }} fill="none" stroke="var(--accent)" strokeWidth={1.4}>
          <path d={`M${232 + lineW[1]} ${lineY(1)} C 470 ${lineY(1)}, 470 ${lineY(4)}, ${232 + lineW[4]} ${lineY(4)}`} strokeDasharray="300" strokeDashoffset={300 * (1 - pCon)} />
          <path d={`M${232 + lineW[4]} ${lineY(4)} C 480 ${lineY(4)}, 480 ${lineY(7)}, ${232 + lineW[7]} ${lineY(7)}`} strokeDasharray="300" strokeDashoffset={300 * (1 - pCon)} />
        </g>
        {/* historical timeline */}
        <g style={{ opacity: pTime }}>
          <line x1={130} x2={510} y1={360} y2={360} stroke="var(--text-muted)" strokeWidth={1} />
          {years.map((y, i) => (
            <g key={y} style={{ opacity: seg(t, 0.44 + i * 0.012, 0.5 + i * 0.012) }}>
              <circle cx={140 + i * 50} cy={360} r={3} fill="var(--text)" />
              <text x={140 + i * 50} y={382} textAnchor="middle" fontSize={11} fontFamily="var(--font-mono)" fill="var(--text-muted)">{y}</text>
            </g>
          ))}
        </g>
        {/* recurrence map: the full topic × year grid fills in */}
        <g style={{ opacity: pMap }}>
          {[0, 1, 2].flatMap((r) => years.map((_, i) => {
            const v = ((r * 7 + i * 5) % 9) / 9;
            if (v < 0.2) return null;
            return <circle key={`${r}-${i}`} cx={140 + i * 50} cy={150 + r * 46} r={(3 + v * 7) * seg(t, 0.74 + i * 0.012, 0.84 + i * 0.012)} fill={`var(--chart-${r + 1})`} fillOpacity={0.55} />;
          }))}
          {["Topic A", "Topic B", "Topic C"].map((l, r) => <text key={l} x={112} y={154 + r * 46} textAnchor="end" fontSize={10} fontFamily="var(--font-mono)" fill="var(--text-faint)">{l}</text>)}
        </g>
        {/* recurrence map gridlines */}
        <g style={{ opacity: pMap * (1 - pId) }} stroke="var(--chart-grid)">
          {[0, 1, 2].map((r) => <line key={r} x1={120} x2={520} y1={150 + r * 46} y2={150 + r * 46} />)}
          {years.map((_, i) => <line key={i} x1={140 + i * 50} x2={140 + i * 50} y1={130} y2={350} strokeDasharray="2 4" />)}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center" style={{ opacity: pId }}>
        <Wordmark className="text-[clamp(2rem,1.4rem+3vw,3.6rem)]" accent="var(--accent)" />
      </div>
      </div>
      <button onClick={skip} className="pointer-events-auto absolute bottom-8 right-8 border border-line bg-surface px-4 py-2 font-mono text-[12px] uppercase tracking-wider text-muted hover:text-ink" autoFocus>
        Skip intro
      </button>
    </div>
  );
}
