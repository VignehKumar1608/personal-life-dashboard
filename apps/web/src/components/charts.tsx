"use client";
import { rupeesShort } from "@/lib/format";

/** Smooth-ish line with a soft fill, for use on a coloured card (draws in white). */
export function Sparkline({ values, height = 56 }: { values: number[]; height?: number }) {
  if (values.length < 2) return null;
  const W = 240;
  const lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, height - 6 - ((v - lo) / span) * (height - 14)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d} L${W},${height} L0,${height} Z`} fill="rgba(255,255,255,.18)" />
      <path d={d} fill="none" stroke="rgba(255,255,255,.95)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export const PALETTE = ["#2f5cf6", "#0c0d12", "#9db4ff", "#f5b942", "#ff8a5c", "#8892a6", "#4aa3c9"];

export interface Slice { label: string; value: number }

/** Donut with the total in the middle and a legend beside it. */
export function Donut({ slices, centre, caption }: { slices: Slice[]; centre: string; caption: string }) {
  const total = slices.reduce((a, s) => a + s.value, 0);
  const R = 54, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={`${caption}: ${centre}`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="16" />
        {total > 0 && slices.map((s, i) => {
          const len = (s.value / total) * C;
          const el = (
            <circle key={s.label} cx="70" cy="70" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="16"
              strokeDasharray={`${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" strokeLinecap="round">
              <title>{`${s.label}: ${Math.round((s.value / total) * 100)}%`}</title>
            </circle>
          );
          offset += len;
          return el;
        })}
        <text x="70" y="66" textAnchor="middle" className="donut-num">{centre}</text>
        <text x="70" y="84" textAnchor="middle" className="donut-cap">{caption}</text>
      </svg>
      <ul className="donut-legend">
        {slices.map((s, i) => (
          <li key={s.label}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} />
            <span>{s.label}</span>
            <b className="num">{total ? Math.round((s.value / total) * 100) : 0}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Pill bars: solid green for a surplus (darkest = best month), hatched for a shortfall. */
export function BarsMini({ items }: { items: { label: string; value: number }[] }) {
  if (!items.length) return null;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const top = items.reduce((a, b) => (b.value > a.value ? b : a));
  return (
    <div className="bars pill-bars" role="img" aria-label="Monthly surplus by month; hatched bars are shortfalls">
      {items.map((i) => (
        <div key={i.label} className="bar-col" title={`${i.label}: ${rupeesShort(i.value)}`}>
          <div className="bar-track">
            <div className={`bar ${i.value < 0 ? "neg" : i === top ? "peak" : ""}`} style={{ height: `${Math.max(10, (Math.abs(i.value) / max) * 100)}%` }} />
          </div>
          <span>{i.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Half-circle gauge: filled arc for the share done, hatched arc for what is left. */
export function HalfGauge({ pct, caption }: { pct: number; caption: string }) {
  const p = Math.max(0, Math.min(100, pct));
  const R = 90, cx = 110, cy = 105, C = Math.PI * R;
  const arc = `M ${cx - R} ${cy} A ${R} ${R} 0 0 1 ${cx + R} ${cy}`;
  return (
    <div className="gauge">
      <svg viewBox="0 0 220 125" role="img" aria-label={`${Math.round(p)}% ${caption}`}>
        <defs>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="var(--muted)" strokeOpacity=".5" strokeWidth="2" /></pattern>
        </defs>
        <path d={arc} fill="none" stroke="url(#hatch)" strokeWidth="26" />
        <path d={arc} fill="none" stroke="var(--accent)" strokeWidth="26" strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} />
        <text x={cx} y={cy - 12} textAnchor="middle" className="gauge-num">{Math.round(p)}%</text>
        <text x={cx} y={cy + 6} textAnchor="middle" className="gauge-cap">{caption}</text>
      </svg>
    </div>
  );
}

export function Ring({ pct, size = 44 }: { pct: number; size?: number }) {
  const R = 16, C = 2 * Math.PI * R, p = Math.max(0, Math.min(100, pct));
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-label={`${p}%`}>
      <circle cx="20" cy="20" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
      <circle cx="20" cy="20" r={R} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${(p / 100) * C} ${C}`} transform="rotate(-90 20 20)" />
      <text x="20" y="24" textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--text)">{Math.round(p)}</text>
    </svg>
  );
}
