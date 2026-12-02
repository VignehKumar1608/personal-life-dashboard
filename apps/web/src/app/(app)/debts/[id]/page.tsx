"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, ApiError, useApi } from "@/lib/api";
import { readForm } from "@/lib/forms";
import { CATEGORY_LABELS, formatDate, formatMonth, rupees } from "@/lib/format";
import type { Debt } from "../page";

interface Payment { id: string; kind: string; paidDate: string | null; dueDate: string | null; amount: number; principal: number; interest: number; charges: number; status: string; supersedesId: string | null }
interface Schedule { emi: number; totalInterest: number; completionMonth: string | null; floatingRateNote: string | null; rows: { month: string; interest: number; principal: number; closingBalance: number }[] }

const KIND_LABELS: Record<string, string> = { EMI: "EMI", INTEREST_ONLY: "Interest only", PREPAYMENT: "Prepayment", MANUAL: "Other payment" };

export default function DebtDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const debt = useApi<Debt>(`/debts/${id}`);
  const payments = useApi<Payment[]>(`/debts/${id}/payments`);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [account, setAccount] = useState<string | null>(null);

  const d = debt.data;
  if (debt.error) return <p className="error">{debt.error}</p>;
  if (!d) return <p className="muted">Loading…</p>;

  const loadSchedule = async () => {
    try {
      setSchedule(await api<Schedule>(`/debts/${id}/schedule`));
      setScheduleError(null);
    } catch (e) {
      setScheduleError(e instanceof Error ? e.message : "Could not build schedule");
    }
  };

  const record = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { body, errors } = readForm(form, { money: ["amount", "charges"], text: ["kind", "paidDate", "externalRef"] });
    if (errors.length) return setFormError(errors.join(". "));
    try {
      await api(`/debts/${id}/payments`, { method: "POST", body });
      form.reset();
      setFormError(null);
      await Promise.all([payments.reload(), debt.reload()]);
      if (schedule) await loadSchedule();
    } catch (err) {
      setFormError(err instanceof ApiError && err.status === 409 ? "This payment is already recorded." : err instanceof Error ? err.message : "Could not save");
    }
  };

  const removePayment = async (pid: string) => {
    await api(`/payments/${pid}`, { method: "DELETE" });
    await Promise.all([payments.reload(), debt.reload()]);
  };

  const close = async () => {
    await api(`/debts/${id}/close`, { method: "POST" });
    router.push("/debts");
  };

  const repaid = d.originalPrincipal ? Math.max(0, d.originalPrincipal - d.outstandingPrincipal) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="small"><Link href="/debts">Debts</Link></div>
          <h1>{d.name}</h1>
          <div className="muted small">{CATEGORY_LABELS[d.category]}{d.lender ? ` · ${d.lender}` : ""}</div>
        </div>
        <button onClick={close}>Mark as closed</button>
      </div>

      <div className="grid cols-4">
        <div className="card stat"><div className="label">Owed now</div><div className="value">{rupees(d.outstandingPrincipal)}</div>
          {repaid !== null && <div className="sub">{rupees(repaid)} repaid of {rupees(d.originalPrincipal)}</div>}</div>
        <div className="card stat"><div className="label">Interest rate</div><div className="value">{d.annualRatePct != null ? `${d.annualRatePct}%` : "—"}</div>
          <div className="sub">{d.rateType === "FLOATING" ? "Floating: can change" : "Fixed"}</div></div>
        <div className="card stat"><div className="label">Monthly payment</div><div className="value">{rupees(d.emiAmount ?? d.interestOnlyAmount)}</div>
          <div className="sub">{d.emiDueDay ? `Due on day ${d.emiDueDay}` : "No due day set"}{d.othersPayMonthly ? ` · family pays ${rupees(d.othersPayMonthly)}` : ""}</div></div>
        <div className="card stat"><div className="label">Account</div><div className="value" style={{ fontSize: 18 }}>{account ?? d.accountNumberMasked ?? "—"}</div>
          {d.accountNumberMasked && !account && <button className="link small" onClick={async () => setAccount((await api<{ accountNumber: string }>(`/debts/${id}/account-number`)).accountNumber)}>Show full number</button>}</div>
      </div>

      {(d.collateral || d.prepaymentTerms || d.notes) && (
        <div className="card" style={{ marginTop: 16 }}>
          {d.collateral && <p style={{ marginTop: 0 }}><span className="muted">Collateral: </span>{d.collateral}</p>}
          {d.prepaymentTerms && <p><span className="muted">Prepayment terms: </span>{d.prepaymentTerms}</p>}
          {d.notes && <p style={{ marginBottom: 0 }}>{d.notes}</p>}
        </div>
      )}

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Record a payment</h2>
          <form className="stack" onSubmit={record}>
            <div className="fields">
              <label>Type<select name="kind">{Object.entries(KIND_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <MoneyInput name="amount" label="Amount" required defaultValue={d.emiAmount ?? d.interestOnlyAmount} />
              <label>Paid on<input name="paidDate" type="date" required /></label>
              <MoneyInput name="charges" label="Charges (if any)" />
              <label>Bank reference (UTR)<input name="externalRef" autoComplete="off" /></label>
            </div>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div><button className="primary">Save payment</button></div>
          </form>
        </div>
        <div className="card table-wrap">
          <h2>Payment history</h2>
          {payments.data?.length ? (
            <table>
              <thead><tr><th>Date</th><th>Type</th><th className="r">Amount</th><th className="r">Principal</th><th className="r">Interest</th><th /></tr></thead>
              <tbody>
                {payments.data.map((p) => (
                  <tr key={p.id}>
                    <td>{formatDate(p.paidDate ?? p.dueDate)}{p.status !== "PAID" && <> <span className="pill warn">{p.status.toLowerCase()}</span></>}</td>
                    <td>{KIND_LABELS[p.kind]}</td>
                    <td className="r">{rupees(p.amount)}</td>
                    <td className="r">{rupees(p.principal)}</td>
                    <td className="r">{rupees(p.interest)}</td>
                    <td><button className="link small" onClick={() => removePayment(p.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted">No payments recorded.</p>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Repayment schedule</h2>
          {!schedule && <button onClick={loadSchedule}>Show schedule</button>}
        </div>
        {scheduleError && <p className="error">{scheduleError}</p>}
        {schedule && (
          <>
            <p>
              Closes in <strong>{formatMonth(schedule.completionMonth)}</strong> with <strong>{rupees(schedule.totalInterest)}</strong> more interest at {rupees(schedule.emi)} a month.
              {schedule.floatingRateNote && <span className="muted"> {schedule.floatingRateNote}</span>}
            </p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Month</th><th className="r">Interest</th><th className="r">Principal</th><th className="r">Balance after</th></tr></thead>
                <tbody>
                  {schedule.rows.slice(0, 24).map((r) => (
                    <tr key={r.month}><td>{formatMonth(r.month)}</td><td className="r">{rupees(r.interest)}</td><td className="r">{rupees(r.principal)}</td><td className="r">{rupees(r.closingBalance)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {schedule.rows.length > 24 && <p className="muted small">Showing the first 24 of {schedule.rows.length} months.</p>}
          </>
        )}
      </div>
    </>
  );
}
