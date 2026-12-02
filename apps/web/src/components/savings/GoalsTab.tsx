"use client";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import { formatDate, formatMonth, parseRupees, rupees, rupeesShort } from "@/lib/format";
import { GOAL_KINDS, KIND_LABEL, type Goal } from "@/lib/savings";
import { useSubmit } from "@/lib/useSubmit";

const STATUS: Record<Goal["status"], [string, string]> = { complete: ["Reached", "good"], on_track: ["On track", "good"], behind: ["Behind", "bad"], no_date: ["No target date", ""], archived: ["Archived", ""] };

export function GoalsTab({ reload }: { reload: () => Promise<unknown> }) {
  const goals = useApi<Goal[]>("/savings/goals");
  const refresh = async () => { await Promise.all([goals.reload(), reload()]); };
  const { error, setError, submit } = useSubmit(refresh);
  const [open, setOpen] = useState<string | null>(null);

  const contribute = (id: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const amount = parseRupees(String(f.get("amount") ?? ""));
    if (amount === null || Number.isNaN(amount) || amount === 0) return setError("Enter an amount like 5,000");
    try {
      await api(`/savings/goals/${id}/contributions`, { method: "POST", body: { amount: f.get("kind") === "withdraw" ? -amount : amount, ...(f.get("month") ? { month: f.get("month") } : {}) } });
      form.reset();
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const archive = async (id: string) => { await api(`/savings/goals/${id}`, { method: "PATCH", body: { archived: true } }); await refresh(); };

  return (
    <>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {goals.data?.length === 0 && <p className="muted">No goals yet. Add one below.</p>}
      {goals.data?.map((g) => {
        const [label, tone] = STATUS[g.status];
        return (
          <div className="card" key={g.id} style={{ marginBottom: 16 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>{g.name} <span className="muted small">{KIND_LABEL[g.kind]}</span></h2>
              <span className={`pill ${tone}`}>{label}</span>
            </div>
            <div style={{ height: 12, background: "var(--surface-2)", borderRadius: 6, margin: "10px 0", overflow: "hidden" }} role="img" aria-label={`${g.progressPct} percent saved`}>
              <div style={{ width: `${g.progressPct}%`, height: "100%", background: "var(--accent)" }} />
            </div>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span><strong>{rupees(g.current)}</strong> of {rupees(g.targetAmount)} <span className="muted small">({g.progressPct}%)</span></span>
              <span className="muted small">{g.targetDate ? `By ${formatDate(g.targetDate)}` : "No target date"}</span>
            </div>
            <ul className="small" style={{ margin: "8px 0" }}>
              {g.status !== "complete" && g.monthsLeft !== null && <li>To reach it by the target date you need <strong>{rupees(g.requiredMonthly)}</strong> a month ({g.monthsLeft} months left). You plan {rupees(g.monthlyContribution)}{g.shortfallMonthly > 0 ? `, which is ${rupees(g.shortfallMonthly)} short` : ""}.</li>}
              {g.status !== "complete" && <li>{g.expectedAchievementMonth ? `At ${rupees(g.monthlyContribution)} a month you reach it in ${formatMonth(g.expectedAchievementMonth)}.` : "At the current plan it is not reached. Add a monthly amount."}{g.expectedAnnualRatePct ? ` Assumes ${g.expectedAnnualRatePct}% a year; not guaranteed.` : ""}</li>}
              {g.planVsActual.behindBy > 0 && <li className="bad">You have saved {rupees(g.planVsActual.behindBy)} less than planned since the start.</li>}
            </ul>
            <div className="row">
              <button className="link" onClick={() => setOpen(open === g.id ? null : g.id)}>{open === g.id ? "Hide details" : "Add savings and details"}</button>
              <button className="link small" onClick={() => archive(g.id)}>Archive</button>
            </div>
            {open === g.id && (
              <div style={{ marginTop: 8 }}>
                <form className="row" onSubmit={contribute(g.id)}>
                  <MoneyInput name="amount" label="Amount" />
                  <label>Month<input name="month" type="month" /></label>
                  <label>Type<select name="kind"><option value="add">Saved</option><option value="withdraw">Withdrew</option></select></label>
                  <button className="primary">Record</button>
                </form>
                {g.expected.byYear.length > 0 && g.status !== "complete" && (
                  <p className="small muted">Expected balance on the current plan: {g.expected.byYear.slice(0, 5).map((y) => `${y.year}: ${rupeesShort(y.balance)}`).join(" · ")}</p>
                )}
                {g.planVsActual.rows.length > 0 && (
                  <table><thead><tr><th>Month</th><th className="num">Planned</th><th className="num">Saved</th><th className="num">Difference</th></tr></thead>
                    <tbody>{g.planVsActual.rows.map((r) => <tr key={r.month}><td>{formatMonth(r.month)}</td><td className="num">{rupees(r.planned)}</td><td className="num">{rupees(r.actual)}</td><td className={`num ${r.difference < 0 ? "bad" : ""}`}>{rupees(r.difference)}</td></tr>)}</tbody></table>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="card">
        <h2>New goal</h2>
        <form className="stack" onSubmit={submit({ money: ["targetAmount", "openingAmount", "monthlyContribution"], numbers: ["expectedAnnualRatePct"], text: ["name", "kind", "targetDate"] }, "/savings/goals")}>
          <div className="fields">
            <label>Name<input name="name" required placeholder="e.g. Emergency fund" /></label>
            <label>Type<select name="kind" defaultValue="custom">{GOAL_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <MoneyInput name="targetAmount" label="Target amount" required />
            <label>Target date<input name="targetDate" type="date" /></label>
            <MoneyInput name="openingAmount" label="Already saved" />
            <MoneyInput name="monthlyContribution" label="Planned per month" />
            <label>Expected return a year, % (optional)<input name="expectedAnnualRatePct" inputMode="decimal" placeholder="0" /></label>
          </div>
          <div><button className="primary">Add goal</button></div>
        </form>
      </div>
    </>
  );
}
