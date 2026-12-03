"use client";
import { useState } from "react";
import { GoalsTab } from "@/components/savings/GoalsTab";
import { InvestmentsTab } from "@/components/savings/InvestmentsTab";
import { useApi } from "@/lib/api";
import { rupees } from "@/lib/format";
import { KIND_LABEL, type SavingsSummary } from "@/lib/savings";

export default function SavingsPage() {
  const [tab, setTab] = useState<"Goals" | "Investments">("Goals");
  const s = useApi<SavingsSummary>("/savings/summary");
  const d = s.data;
  return (
    <>
      <div className="page-head"><div><h1>Savings and investments</h1><div className="muted small">Plan goals and keep track of what you hold. Projections are estimates, not promises.</div></div></div>
      {d && (
        <div className="debt-top">
          <div className="hero debt-hero">
            <div className="who2"><b>Total held</b></div>
            <div className="amount">{rupees(d.totalValue)}</div>
            <div className="sub2">Put in {rupees(d.totalInvested)} · {d.gain < 0 ? "down" : "up"} {rupees(Math.abs(d.gain))}{d.gainPct !== null ? ` (${d.gainPct}%)` : ""}</div>
            <div className="cap">Planned saving {rupees(d.plannedMonthlyContributions)} a month across all goals</div>
          </div>
          <div className="card debt-share">
            <div className="card-head"><h2>Holdings by type</h2></div>
            {Object.entries(d.byKind).length === 0 && <div className="muted small">No holdings yet.</div>}
            {Object.entries(d.byKind).sort((p, q) => q[1] - p[1]).map(([k, v]) => {
              const pct = d.totalValue ? (v / d.totalValue) * 100 : 0;
              return (
                <div key={k} className="share-row">
                  <span>{KIND_LABEL[k] ?? k}</span><b className="num">{Math.round(pct)}%</b>
                  <div className="share-bar"><i style={{ width: `${pct}%` }} /></div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {d && d.staleCount > 0 && <div className="banner warn" role="status">{d.staleCount} holding{d.staleCount === 1 ? "" : "s"} {d.staleCount === 1 ? "has" : "have"} not been updated for over a month, so the total may be off.</div>}
      <div className="sub-tabs" role="tablist">
        {(["Goals", "Investments"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className="tab" aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Goals" ? <GoalsTab reload={s.reload} /> : <InvestmentsTab reload={s.reload} />}
      <p className="muted small">Total across goals and holdings is not added together: a goal's savings may already be inside a holding, so counting both would double count.</p>
    </>
  );
}
