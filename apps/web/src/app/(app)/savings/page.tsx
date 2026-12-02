"use client";
import { useState } from "react";
import { GoalsTab } from "@/components/savings/GoalsTab";
import { InvestmentsTab } from "@/components/savings/InvestmentsTab";
import { useApi } from "@/lib/api";
import { rupees, rupeesShort } from "@/lib/format";
import { KIND_LABEL, type SavingsSummary } from "@/lib/savings";

export default function SavingsPage() {
  const [tab, setTab] = useState<"Goals" | "Investments">("Goals");
  const s = useApi<SavingsSummary>("/savings/summary");
  const d = s.data;
  return (
    <>
      <div className="page-head"><div><h1>Savings and investments</h1><div className="muted small">Plan goals and keep track of what you hold. Projections are estimates, not promises.</div></div></div>
      {d && (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          <div className="card stat"><div className="label">Total held</div><div className="value">{rupeesShort(d.totalValue)}</div><div className="sub">Put in {rupeesShort(d.totalInvested)}</div></div>
          <div className="card stat"><div className="label">Gain or loss</div><div className={`value ${d.gain < 0 ? "bad" : "good"}`}>{rupeesShort(d.gain)}</div><div className="sub">{d.gainPct !== null ? `${d.gainPct}%` : ""}</div></div>
          <div className="card stat"><div className="label">Planned saving a month</div><div className="value">{rupeesShort(d.plannedMonthlyContributions)}</div><div className="sub">Across all goals</div></div>
          <div className="card stat"><div className="label">By type</div><div className="sub">{Object.entries(d.byKind).map(([k, v]) => `${KIND_LABEL[k] ?? k} ${rupeesShort(v)}`).join(" · ") || "—"}</div></div>
        </div>
      )}
      {d && d.staleCount > 0 && <div className="banner warn" role="status">{d.staleCount} holding{d.staleCount === 1 ? "" : "s"} {d.staleCount === 1 ? "has" : "have"} not been updated for over a month, so the total may be off.</div>}
      <div className="row" role="tablist" style={{ marginBottom: 16 }}>
        {(["Goals", "Investments"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "primary" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Goals" ? <GoalsTab reload={s.reload} /> : <InvestmentsTab reload={s.reload} />}
      <p className="muted small">Total across goals and holdings is not added together: a goal's savings may already be inside a holding, so counting both would double count.</p>
    </>
  );
}
