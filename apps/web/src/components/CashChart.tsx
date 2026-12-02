"use client";
import { formatMonth, rupeesShort } from "@/lib/format";

export interface ProjMonth {
  month: string;
  surplus: number;
  commitments: number;
  cashEnd: number;
  oneOffNames: string[];
  flags: string[];
}

/**
 * Cash at the end of each month (line) over monthly surplus or shortfall (bars), sharing one
 * rupee axis so a shortfall bar visibly drains the line. Zero is always on the axis.
 */
export function CashChart({ months }: { months: ProjMonth[] }) {
  if (!months.length) return null;
  const W = 760, H = 260, L = 64, R = 12, T = 14, B = 30;
  const values = months.flatMap((m) => [m.cashEnd, m.surplus, 0]);
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo === hi) hi = lo + 1;
  const pad = (hi - lo) * 0.08;
  lo -= pad; hi += pad;
  const x = (i: number) => L + ((i + 0.5) * (W - L - R)) / months.length;
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const bw = Math.max(3, ((W - L - R) / months.length) * 0.55);
  const ticks = niceTicks(lo, hi, 5);
  const line = months.map((m, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(m.cashEnd).toFixed(1)}`).join(" ");
  const labelEvery = months.length > 12 ? 3 : 1;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Projected cash at month end and monthly surplus">
        {ticks.map((t) => (
          <g key={t}>
            <line className="axis" x1={L} x2={W - R} y1={y(t)} y2={y(t)} strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end">{rupeesShort(t)}</text>
          </g>
        ))}
        {months.map((m, i) => (
          <rect key={m.month} x={x(i) - bw / 2} width={bw} y={Math.min(y(0), y(m.surplus))} height={Math.abs(y(m.surplus) - y(0))}
            fill={m.surplus < 0 ? "var(--bad)" : "var(--good)"} opacity={0.35} rx={2}>
            <title>{`${formatMonth(m.month)}: surplus ${rupeesShort(m.surplus)}, cash ${rupeesShort(m.cashEnd)}${m.oneOffNames.length ? ` (${m.oneOffNames.join(", ")})` : ""}`}</title>
          </rect>
        ))}
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2.25} strokeLinejoin="round" />
        {months.map((m, i) => (
          <circle key={m.month} cx={x(i)} cy={y(m.cashEnd)} r={m.cashEnd < 0 ? 4 : 2.5} fill={m.cashEnd < 0 ? "var(--bad)" : "var(--accent)"} />
        ))}
        {months.map((m, i) => (i % labelEvery === 0 ? <text key={m.month} x={x(i)} y={H - 10} textAnchor="middle">{formatMonth(m.month)}</text> : null))}
      </svg>
      <div className="legend">
        <span><i style={{ background: "var(--accent)" }} />Cash at month end</span>
        <span><i style={{ background: "var(--good)", opacity: 0.5 }} />Monthly surplus</span>
        <span><i style={{ background: "var(--bad)", opacity: 0.5 }} />Monthly shortfall</span>
      </div>
    </div>
  );
}

function niceTicks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(Math.round(v) || 0);
  if (!out.includes(0) && lo < 0 && hi > 0) out.push(0);
  return out;
}
