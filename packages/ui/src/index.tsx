/* PaperSignal brand system: symbol, wordmark and the Signal Line motif. */
import * as React from "react";

type SvgProps = React.SVGProps<SVGSVGElement> & { title?: string };

/**
 * The PaperSignal symbol: a folded examination sheet whose lines of text resolve into a
 * signal that leaves the page. Monochrome by default (currentColor); `accent` colours the signal.
 */
export function Symbol({ title = "PaperSignal", accent, ...props }: SvgProps & { accent?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" role="img" aria-label={title} {...props}>
      <path d="M5.5 2.75h13.25L25.5 9.5v19.75h-20z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M18.75 2.75V9.5h6.75" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 12.25h7.5M9 15.75h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M9 22.5h2.75l1.6-4.25 2.15 7.25 2.1-9.5 1.9 6.25 1.4-2.25H30.5"
        stroke={accent ?? "currentColor"}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark({ className, accent }: { className?: string; accent?: string }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "center", gap: "0.45em", lineHeight: 1 }}>
      <Symbol accent={accent} style={{ width: "1.35em", height: "1.35em", flex: "none" }} aria-hidden title="" />
      <span style={{ fontFamily: "var(--font-serif)", fontSize: "1.18em", letterSpacing: "-0.01em" }}>
        Paper<em style={{ fontStyle: "italic" }}>Signal</em>
      </span>
    </span>
  );
}

/**
 * The Signal Line: rows of exam text (flat strokes) that progressively become a waveform.
 * `progress` 0 = all text lines, 1 = full signal. Purely presentational SVG; respects reduced motion
 * because it only renders the state it is given.
 */
export function SignalLine({ progress = 1, rows = 5, width = 600, height = 120, className, stroke = "currentColor", accent }: {
  progress?: number; rows?: number; width?: number; height?: number; className?: string; stroke?: string; accent?: string;
}) {
  const p = Math.max(0, Math.min(1, progress));
  const pts = 64;
  const mid = height / 2;
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const y0 = (height / (rows + 1)) * (r + 1);
    let d = "";
    for (let i = 0; i <= pts; i++) {
      const x = (width / pts) * i;
      const phase = i / pts;
      const local = Math.max(0, Math.min(1, (p * 1.6 - phase * 0.6) ));
      const wave = Math.sin(phase * Math.PI * (6 + r)) * (height * 0.28) * Math.exp(-Math.pow((phase - 0.62) * 3.2, 2));
      const y = y0 * (1 - local) + (mid + wave * (r === Math.floor(rows / 2) ? 1 : 0.35 / (1 + Math.abs(r - rows / 2)))) * local;
      d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)} `;
    }
    lines.push(d);
  }
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className} fill="none" aria-hidden preserveAspectRatio="none">
      {lines.map((d, i) => (
        <path key={i} d={d} stroke={i === Math.floor(rows / 2) && accent ? accent : stroke} strokeWidth={i === Math.floor(rows / 2) ? 1.6 : 1}
          strokeOpacity={i === Math.floor(rows / 2) ? 1 : 0.45} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

export const brand = {
  parchment: "#F4F1E8",
  ink: "#141916",
  evergreen: "#244D3D",
  gold: "#B99A60",
  sage: "#A6B4A2",
  stone: "#E1E0D8",
  critical: "#A9433A",
  night: { bg: "#101512", surface: "#19211C", text: "#E9E8DF", muted: "#9AA79E", green: "#77A68B", gold: "#C4A66D" },
} as const;
