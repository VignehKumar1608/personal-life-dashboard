"use client";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import type { ExpenseRow, Overview } from "@/lib/construction";
import { formatDate, parseRupees, rupees } from "@/lib/format";
import { useSubmit } from "@/lib/useSubmit";

export function PaymentsTab({ o, reload }: { o: Overview; reload: () => Promise<void> }) {
  const expenses = useApi<ExpenseRow[]>(`/construction/projects/${o.project.id}/expenses`);
  const refresh = async () => { await Promise.all([reload(), expenses.reload()]); };
  const { error, setError, submit } = useSubmit(refresh);
  const cat = new Map(o.categories.map((c) => [c.id, c.name]));
  const con = new Map(o.contractors.map((c) => [c.id, c.name]));
  const today = o.today;

  const pay = async (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = parseRupees(String(f.get("amount") ?? ""));
    if (Number.isNaN(amount)) return setError("Enter an amount like 12,500");
    try {
      await api(`/construction/milestones/${id}/pay`, {
        method: "POST",
        body: { paidDate: f.get("paidDate"), ...(amount !== null ? { amount } : {}), ...(f.get("invoiceNumber") ? { invoiceNumber: f.get("invoiceNumber") } : {}) },
      });
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const del = async (id: string) => {
    try {
      await api(`/construction/expenses/${id}`, { method: "DELETE" });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  };

  const catSelect = <label>Category<select name="categoryId" required defaultValue="">{<option value="" disabled>Choose…</option>}{o.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;
  const conSelect = <label>Contractor<select name="contractorId" defaultValue=""><option value="">None</option>{o.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>;

  return (
    <>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="card">
        <h2>Upcoming payments</h2>
        {o.milestones.length === 0 && <p className="muted">No payments scheduled.</p>}
        <ul className="list">
          {o.milestones.map((m) => (
            <li key={m.id}>
              <span>
                {m.name} <strong className="num">{rupees(m.amount)}</strong>
                {m.dueDate < today && <> <span className="pill bad">Overdue</span></>}
                <br /><span className="muted small">Due {formatDate(m.dueDate)} · {cat.get(m.categoryId)}{m.contractorId ? ` · ${con.get(m.contractorId)}` : ""}</span>
              </span>
              <form className="row" onSubmit={(e) => pay(m.id, e)}>
                <input name="paidDate" type="date" defaultValue={today} required aria-label="Date paid" />
                <input name="invoiceNumber" placeholder="Invoice no." aria-label="Invoice number" style={{ width: 110 }} />
                <button className="primary">Mark paid</button>
              </form>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Schedule a payment</h2>
          <form className="stack" onSubmit={submit({ money: ["amount"], text: ["name", "dueDate", "categoryId", "contractorId"] }, `/construction/projects/${o.project.id}/milestones`)}>
            <div className="fields">
              <label>What<input name="name" required placeholder="e.g. Slab casting" /></label>
              <MoneyInput name="amount" label="Amount" required />
              <label>Due date<input name="dueDate" type="date" required /></label>
              {catSelect}{conSelect}
            </div>
            <div><button className="primary">Schedule</button></div>
          </form>
        </div>
        <div className="card">
          <h2>Record an expense</h2>
          <form className="stack" onSubmit={submit({ money: ["amount"], text: ["date", "categoryId", "contractorId", "invoiceNumber", "paymentMethod", "notes", "status"] }, `/construction/projects/${o.project.id}/expenses`)}>
            <div className="fields">
              <label>Date<input name="date" type="date" defaultValue={today} required /></label>
              <MoneyInput name="amount" label="Amount" required />
              <label>Status<select name="status" defaultValue="PAID"><option value="PAID">Paid</option><option value="COMMITTED">Billed, not paid yet</option></select></label>
              {catSelect}{conSelect}
              <label>Invoice no.<input name="invoiceNumber" /></label>
              <label>Paid by<input name="paymentMethod" placeholder="UPI, cheque, cash…" /></label>
              <label>Notes<input name="notes" /></label>
            </div>
            <div><button className="primary">Add expense</button></div>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Recent expenses</h2>
        {expenses.data?.length ? (
          <ul className="list">
            {expenses.data.slice(0, 30).map((x) => (
              <li key={x.id}>
                <span>{cat.get(x.categoryId)} <strong className="num">{rupees(x.amount)}</strong> <span className={`pill ${x.status === "PAID" ? "good" : ""}`}>{x.status === "PAID" ? "paid" : "billed"}</span>
                  <br /><span className="muted small">{formatDate(x.date)}{x.contractorId ? ` · ${con.get(x.contractorId)}` : ""}{x.invoiceNumber ? ` · #${x.invoiceNumber}` : ""}{x.notes ? ` · ${x.notes}` : ""}</span></span>
                <button className="link small" onClick={() => del(x.id)}>Delete</button>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No expenses yet.</p>}
      </div>
    </>
  );
}
