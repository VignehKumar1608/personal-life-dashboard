"use client";
import { formatDate } from "@/lib/format";
import type { StageRow } from "@/lib/construction";

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Planned dates (thin grey bar) against where each stage is now projected to land (thick bar,
 * red when late), with today marked. The gap between the two is the delay.
 */
export function StageChart({ stages, today }: { stages: StageRow[]; today: string }) {
  const rows = stages.filter((s) => (s.projectedStart && s.projectedEnd) || (s.plannedStart && s.plannedEnd));
  if (!rows.length) return <p className="muted">Add planned start and end dates to see the timeline.</p>;
  const dates = rows.flatMap((s) => [s.plannedStart, s.plannedEnd, s.projectedStart, s.projectedEnd].filter((d): d is string => !!d)).concat(today);
  const lo = Math.min(...dates.map(day));
  const hi = Math.max(...dates.map(day)) + 1;
  const L = 130, R = 12, T = 22, rowH = 34, W = 760;
  const H = T + rows.length * rowH + 8;
  const x = (d: string) => L + ((day(d) - lo) / (hi - lo)) * (W - L - R);
  const bar = (a: string, b: string) => ({ x: x(a), w: Math.max(3, x(b) - x(a)) });
  const color = (s: StageRow) => (s.status === "DONE" ? "var(--good)" : s.delayed ? "var(--bad)" : "var(--accent)");
  const months: string[] = [];
  for (let d = new Date(lo * 86_400_000); d.getTime() < hi * 86_400_000; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) months.push(d.toISOString().slice(0, 7) + "-01");
  const skip = Math.ceil(months.length / 8);

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Construction stage timeline: planned against projected">
        {months.map((m, i) => (
          <g key={m}>
            <line className="axis" x1={x(m)} x2={x(m)} y1={T - 4} y2={H - 6} strokeDasharray="2 4" />
            {i % skip === 0 && <text x={x(m) + 3} y={12}>{new Date(m).toLocaleString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" })}</text>}
          </g>
        ))}
        {rows.map((s, i) => {
          const y = T + i * rowH;
          const planned = s.plannedStart && s.plannedEnd ? bar(s.plannedStart, s.plannedEnd) : null;
          const proj = s.projectedStart && s.projectedEnd ? bar(s.projectedStart, s.projectedEnd) : null;
          return (
            <g key={s.id}>
              <text x={L - 8} y={y + 17} textAnchor="end" style={{ fill: "var(--text)", fontSize: 12 }}>{s.name.length > 18 ? `${s.name.slice(0, 17)}…` : s.name}</text>
              {planned && <rect x={planned.x} y={y + 4} width={planned.w} height={4} rx={2} fill="var(--border)" />}
              {proj && (
                <rect x={proj.x} y={y + 11} width={proj.w} height={12} rx={3} fill={color(s)} opacity={s.status === "NOT_STARTED" ? 0.55 : 1}>
                  <title>{`${s.name}: ${formatDate(s.projectedStart)} to ${formatDate(s.projectedEnd)}${s.delayDays ? `, ${s.delayDays > 0 ? `${s.delayDays} days late` : `${-s.delayDays} days early`}` : ""}`}</title>
                </rect>
              )}
              {proj && s.completionPct > 0 && s.status !== "DONE" && <rect x={proj.x} y={y + 11} width={(proj.w * s.completionPct) / 100} height={12} rx={3} fill="rgba(255,255,255,0.35)" />}
            </g>
          );
        })}
        <line x1={x(today)} x2={x(today)} y1={T - 6} y2={H - 4} stroke="var(--text)" strokeWidth={1} />
        <text x={x(today) + 3} y={H - 2}>Today</text>
      </svg>
      <div className="legend">
        <span><i style={{ background: "var(--border)" }} />Planned</span>
        <span><i style={{ background: "var(--accent)" }} />Projected</span>
        <span><i style={{ background: "var(--bad)" }} />Projected, late</span>
        <span><i style={{ background: "var(--good)" }} />Done</span>
      </div>
    </div>
  );
}
