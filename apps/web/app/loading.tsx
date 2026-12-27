export default function Loading() {
  return (
    <div className="grid min-h-[60dvh] place-items-center" role="status" aria-label="Loading">
      <svg viewBox="0 0 120 24" className="h-6 w-32 text-accent" aria-hidden>
        <path d="M0 12h30l6-9 8 18 8-15 7 11 5-5h56" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="signal-draw" />
      </svg>
    </div>
  );
}
