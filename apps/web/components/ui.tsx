import { formatDuration, QUADRANT_INFO, QUADRANTS } from "@/lib/cbl";
import type { Quadrant } from "@/lib/types";

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  return (
    <div className="bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

export function QuadrantBadge({ q }: { q: Quadrant }) {
  return <span className={`badge q-${q}`}>{QUADRANT_INFO[q].label}</span>;
}

/** Stacked bar of quadrant counts. */
export function QuadrantBar({ counts }: { counts: Record<Quadrant, number> }) {
  const total = QUADRANTS.reduce((s, q) => s + counts[q], 0);
  if (!total) return <div className="qbar" />;
  return (
    <div className="qbar" title={QUADRANTS.map((q) => `${QUADRANT_INFO[q].label}: ${counts[q]}`).join(" · ")}>
      {QUADRANTS.map((q) =>
        counts[q] ? <div key={q} style={{ width: `${(counts[q] / total) * 100}%`, background: `var(--${q})` }} /> : null,
      )}
    </div>
  );
}

export function QuadrantLegend() {
  return (
    <div className="row small muted" style={{ gap: 16 }}>
      {QUADRANTS.map((q) => (
        <span key={q} className="row" style={{ gap: 6 }} title={QUADRANT_INFO[q].hint}>
          <span className={`dot q-${q}`} />
          {QUADRANT_INFO[q].label}
        </span>
      ))}
    </div>
  );
}

/** 2×2 knowledge-quadrant matrix: correctness × confidence. Without counts it only explains the quadrants. */
export function QuadrantMatrix({ counts }: { counts?: Record<Quadrant, number> }) {
  const cell = (q: Quadrant) => (
    <div className="cell">
      {counts ? <div className="n">{counts[q]}</div> : null}
      <div className="l">
        <span className={`dot q-${q}`} />
        {QUADRANT_INFO[q].label}
      </div>
      <div className="h">{QUADRANT_INFO[q].hint}</div>
    </div>
  );
  return (
    <div className="matrix">
      <div />
      <div className="axis">Confident</div>
      <div className="axis">Not confident</div>
      <div className="axis axis-y">Correct</div>
      {cell("mastery")}
      {cell("doubt")}
      <div className="axis axis-y">Incorrect</div>
      {cell("misinformed")}
      {cell("uninformed")}
    </div>
  );
}

/** One card holding a row of <Stat>s. */
export function StatStrip({ children }: { children: React.ReactNode }) {
  return <div className="card stat-strip">{children}</div>;
}

export function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub ? <div className="stat-sub">{sub}</div> : null}
    </div>
  );
}

/** Progress bar with its percentage beside it. */
export function Meter({ value }: { value: number }) {
  return (
    <div className="meter">
      <ProgressBar value={value} />
      <span>{value}%</span>
    </div>
  );
}

/** Time taken on one question: the bar is the time allowed, the tick is the ideal time. */
export function TimeBar({ taken, ideal, limit, timedOut }: { taken: number; ideal: number; limit?: number; timedOut?: boolean }) {
  const full = limit ?? Math.max(taken, ideal * 2);
  return (
    <div className="time-bar small">
      <div className="track" aria-hidden>
        <div className="fill" style={{ width: `${Math.min(100, (taken / full) * 100)}%` }} />
        <div className="tick" style={{ left: `${Math.min(100, (ideal / full) * 100)}%` }} />
      </div>
      <span>
        <strong>{formatDuration(taken)}</strong>
        <span className="muted">
          {limit ? ` of ${formatDuration(limit)}` : ""} · ideal {formatDuration(ideal)}
        </span>
        {timedOut ? <span className="bad"> · time ran out</span> : null}
      </span>
    </div>
  );
}

export function Loading() {
  return <div className="empty">Loading…</div>;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
