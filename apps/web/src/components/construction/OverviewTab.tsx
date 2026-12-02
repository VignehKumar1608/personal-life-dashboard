"use client";
import { StageChart } from "./StageChart";
import type { Overview } from "@/lib/construction";
import { formatDate, rupees, rupeesShort } from "@/lib/format";

export function OverviewTab({ o }: { o: Overview }) {
  const t = o.totals;
  const e = o.estimate;
  const late = o.schedule.delayDays !== null && o.schedule.delayDays > 0;
  const usedPct = t.budget > 0 ? Math.min(100, (t.used / t.budget) * 100) : 0;
  const paidPct = t.budget > 0 ? Math.min(100, (t.paid / t.budget) * 100) : 0;
  return (
    <>
      {o.alerts.map((a, i) => (
        <div key={i} className={`banner ${a.severity === "high" ? "bad" : a.severity === "medium" ? "warn" : "info"}`} role="status">{a.message}</div>
      ))}

      <div className="grid cols-4">
        <div className="card stat"><div className="label">Budget</div><div className="value">{rupeesShort(t.budget)}</div><div className="sub">Approved {rupeesShort(t.approved)}</div></div>
        <div className="card stat"><div className="label">Paid</div><div className="value">{rupeesShort(t.paid)}</div><div className="sub">Billed, unpaid {rupeesShort(t.committed)}</div></div>
        <div className="card stat"><div className="label">Remaining budget</div><div className={`value ${t.remaining < 0 ? "bad" : ""}`}>{rupeesShort(t.remaining)}</div><div className="sub">After paid and committed</div></div>
        <div className="card stat"><div className="label">Current stage</div><div className="value" style={{ fontSize: 18 }}>{o.currentStage ? o.currentStage.name : o.stages.length ? "All done" : "—"}</div><div className="sub">{o.currentStage ? `${o.currentStage.completionPct}% complete` : "Add stages in Schedule"}</div></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Budget used</h2>
          <span className="muted small num">{rupees(t.used)} of {rupees(t.budget)}</span>
        </div>
        <div style={{ height: 12, background: "var(--surface-2)", borderRadius: 6, margin: "10px 0", position: "relative", overflow: "hidden" }} role="img" aria-label={`${Math.round(usedPct)} percent of the budget used`}>
          <div style={{ position: "absolute", inset: 0, width: `${usedPct}%`, background: "color-mix(in srgb, var(--accent) 45%, transparent)" }} />
          <div style={{ position: "absolute", inset: 0, width: `${paidPct}%`, background: "var(--accent)" }} />
        </div>
        <div className="legend"><span><i style={{ background: "var(--accent)" }} />Paid</span><span><i style={{ background: "var(--accent)", opacity: 0.45 }} />Billed, unpaid</span></div>
      </div>

      <div className="grid cols-3" style={{ marginTop: 16 }}>
        <div className="card stat"><div className="label">Estimated final cost</div><div className="value">{rupeesShort(e.estimatedFinalCost)}</div><div className="sub">Overruns kept, unspent budget assumed spent</div></div>
        <div className="card stat"><div className="label">Still to pay to finish</div><div className="value">{rupeesShort(e.remainingFundsRequired)}</div><div className="sub">{e.fundsAvailable !== null ? `Money secured ${rupeesShort(e.fundsAvailable)}` : "Add money secured in project details"}</div></div>
        <div className="card stat"><div className="label">Funding gap</div><div className={`value ${e.fundingGap ? "bad" : "good"}`}>{e.fundingGap === null ? "—" : e.fundingGap === 0 ? "None" : rupeesShort(e.fundingGap)}</div><div className="sub">{e.fundingGap ? "More money needed than secured" : e.fundingGap === 0 ? "Covered by money secured" : ""}</div></div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Timeline</h2>
          <span className={`pill ${late ? "bad" : "good"}`}>
            {o.schedule.projectedCompletion ? `Finish ${formatDate(o.schedule.projectedCompletion)}${late ? ` (${o.schedule.delayDays} days late)` : ""}` : "No dates yet"}
          </span>
        </div>
        <div style={{ marginTop: 12 }}><StageChart stages={o.stages} today={o.today} /></div>
        {o.schedule.plannedCompletion && <p className="muted small" style={{ marginBottom: 0 }}>Planned finish {formatDate(o.schedule.plannedCompletion)}. Projection assumes unfinished work continues at its planned pace from today.</p>}
      </div>
    </>
  );
}
