"use client";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import { formatDate, parseRupees, rupees } from "@/lib/format";
import { INVESTMENT_KINDS, KIND_LABEL, type Investment } from "@/lib/savings";
import { useSubmit } from "@/lib/useSubmit";

export function InvestmentsTab({ reload }: { reload: () => Promise<unknown> }) {
  const inv = useApi<Investment[]>("/savings/investments");
  const refresh = async () => { await Promise.all([inv.reload(), reload()]); };
  const { error, setError, submit } = useSubmit(refresh);

  const update = (id: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const v = parseRupees(String(new FormData(form).get("value") ?? ""));
    if (v === null || Number.isNaN(v)) return setError("Enter the value like 1,25,000");
    try {
      await api(`/savings/investments/${id}/value`, { method: "POST", body: { value: v } });
      form.reset();
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const close = async (id: string) => { await api(`/savings/investments/${id}`, { method: "PATCH", body: { closed: true } }); await refresh(); };

  return (
    <>
      <div className="banner info" role="note">Values are entered by you. The app does not look up market prices, so update market-linked holdings now and then.</div>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="card">
        <h2>Holdings</h2>
        {inv.data?.length === 0 && <p className="muted">Nothing added yet.</p>}
        <ul className="list">
          {inv.data?.map((i) => (
            <li key={i.id}>
              <span>
                <strong>{i.name}</strong> <span className="pill">{KIND_LABEL[i.kind]}</span>{i.stale && <> <span className="pill warn">Value is {i.valueAgeDays} days old</span></>}
                <br /><span className="muted small">Put in {rupees(i.investedAmount)} · {i.gain >= 0 ? "up" : "down"} {rupees(Math.abs(i.gain))}{i.gainPct !== null ? ` (${i.gainPct}%)` : ""} · as of {formatDate(i.valueAsOf)}
                  {i.maturityDate ? ` · matures ${formatDate(i.maturityDate)}${i.maturity ? `, about ${rupees(i.maturity.amount)}${i.maturity.estimated ? " (estimate)" : ""}` : ""}` : ""}</span>
              </span>
              <span className="row">
                <strong className="num">{rupees(i.currentValue)}</strong>
                <form className="row" onSubmit={update(i.id)}><input name="value" inputMode="decimal" placeholder="New value ₹" aria-label={`New value of ${i.name}`} style={{ width: 120 }} /><button>Update</button></form>
                <button className="link small" onClick={() => close(i.id)}>Close</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a holding</h2>
        <form className="stack" onSubmit={submit({ money: ["investedAmount", "currentValue", "monthlyAmount"], numbers: ["annualRatePct"], text: ["name", "kind", "institution", "startDate", "maturityDate"] }, "/savings/investments")}>
          <div className="fields">
            <label>Name<input name="name" required /></label>
            <label>Type<select name="kind" defaultValue="savings_account">{INVESTMENT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Bank or fund house<input name="institution" /></label>
            <MoneyInput name="investedAmount" label="Amount put in" required />
            <MoneyInput name="currentValue" label="Value today" required />
            <label>Interest rate a year, %<input name="annualRatePct" inputMode="decimal" /></label>
            <label>Start date<input name="startDate" type="date" /></label>
            <label>Maturity date<input name="maturityDate" type="date" /></label>
            <MoneyInput name="monthlyAmount" label="Monthly deposit (RD or SIP)" />
          </div>
          <p className="muted small" style={{ margin: 0 }}>A maturity date creates a reminder. For a fixed or recurring deposit with a rate and dates, an estimate of the maturity amount is shown.</p>
          <div><button className="primary">Add holding</button></div>
        </form>
      </div>
    </>
  );
}
