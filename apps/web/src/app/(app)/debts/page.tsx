"use client";
import Link from "next/link";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import { readForm } from "@/lib/forms";
import { CATEGORY_LABELS, rupees, rupeesShort } from "@/lib/format";

export interface Debt {
  id: string; name: string; category: string; lender: string | null; outstandingPrincipal: number; originalPrincipal: number | null;
  annualRatePct: number | null; rateType: string; emiAmount: number | null; emiDueDay: number | null; interestOnlyAmount: number | null;
  othersPayMonthly: number | null; repaymentKind: string; tenureMonths: number | null; maturityDate: string | null;
  accountNumberMasked: string | null; collateral: string | null; prepaymentTerms: string | null; notes: string | null; closedAt: string | null;
}

const DEBT_CATEGORIES = ["HOME_LOAN", "LAND_LOAN", "PERSONAL_LOAN", "PRIVATE_FINANCE", "GOLD_LOAN", "VEHICLE_LOAN", "CREDIT_CARD", "FAMILY_BORROWING", "INTEREST_ONLY", "OTHER"];
const KINDS: [string, string][] = [
  ["emi", "Regular EMI"], ["instalment", "Fixed instalments, no rate"], ["interest_only", "Interest only"],
  ["bullet", "Pay all at the end (gold loan)"], ["staged", "Released in stages (construction)"],
];

export default function DebtsPage() {
  const { data, error, reload } = useApi<Debt[]>("/debts");
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { body, errors } = readForm(form, {
      money: ["outstandingPrincipal", "originalPrincipal", "emiAmount", "interestOnlyAmount", "othersPayMonthly"],
      numbers: ["annualRatePct", "emiDueDay", "tenureMonths"],
      text: ["name", "category", "lender", "rateType", "repaymentKind", "maturityDate", "accountNumber", "collateral", "notes"],
    });
    if (errors.length) return setFormError(errors.join(". "));
    try {
      await api("/debts", { method: "POST", body });
      form.reset();
      setAdding(false);
      setFormError(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  };

  const total = (data ?? []).reduce((s, d) => s + d.outstandingPrincipal, 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Debts</h1>
          <div className="muted small">{data ? `${data.length} open · ${rupeesShort(total)} outstanding` : " "}</div>
        </div>
        <button className="primary" onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add debt"}</button>
      </div>

      {adding && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>New debt</h2>
          <p className="muted small" style={{ marginTop: -6 }}>Only name, type and amount owed are required. Add the rest when you have it.</p>
          <form className="stack" onSubmit={submit}>
            <div className="fields">
              <label>Name<input name="name" required placeholder="e.g. Land loan" /></label>
              <label>Type<select name="category" required>{DEBT_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select></label>
              <label>How it is repaid<select name="repaymentKind">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label>Lender<input name="lender" /></label>
              <MoneyInput name="outstandingPrincipal" label="Amount owed now" required />
              <MoneyInput name="originalPrincipal" label="Original amount" />
              <label>Interest rate (% a year)<input name="annualRatePct" inputMode="decimal" /></label>
              <label>Rate type<select name="rateType"><option value="FIXED">Fixed</option><option value="FLOATING">Floating</option></select></label>
              <MoneyInput name="emiAmount" label="EMI / instalment" />
              <label>Due day of month<input name="emiDueDay" inputMode="numeric" placeholder="1–31" /></label>
              <MoneyInput name="interestOnlyAmount" label="Interest-only payment" />
              <MoneyInput name="othersPayMonthly" label="Paid by family each month" />
              <label>Tenure (months)<input name="tenureMonths" inputMode="numeric" /></label>
              <label>Ends on<input name="maturityDate" type="date" /></label>
              <label>Loan account number<input name="accountNumber" autoComplete="off" /></label>
              <label>Collateral<input name="collateral" /></label>
            </div>
            <label>Notes<textarea name="notes" rows={2} /></label>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div><button className="primary">Save debt</button></div>
          </form>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {data && data.length === 0 && !adding && <div className="card"><p className="muted" style={{ margin: 0 }}>No debts recorded yet.</p></div>}
      {data && data.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr><th>Debt</th><th>Type</th><th className="r">Owed</th><th className="r">Rate</th><th className="r">Monthly</th><th>Due</th></tr>
            </thead>
            <tbody>
              {data.map((d) => {
                const monthly = d.emiAmount ?? d.interestOnlyAmount;
                return (
                  <tr key={d.id}>
                    <td><Link href={`/debts/${d.id}`}>{d.name}</Link>{d.lender && <div className="muted small">{d.lender}</div>}</td>
                    <td>{CATEGORY_LABELS[d.category]}</td>
                    <td className="r">{rupees(d.outstandingPrincipal)}</td>
                    <td className="r">
                      {d.annualRatePct != null ? <span className={d.annualRatePct >= 18 ? "pill bad" : ""}>{d.annualRatePct}%</span> : <span className="pill warn">Missing</span>}
                      {d.rateType === "FLOATING" && <div className="muted small">floating</div>}
                    </td>
                    <td className="r">
                      {rupees(monthly)}
                      {d.othersPayMonthly ? <div className="muted small">family pays {rupees(d.othersPayMonthly)}</div> : null}
                    </td>
                    <td>{d.emiDueDay ? `Day ${d.emiDueDay}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
