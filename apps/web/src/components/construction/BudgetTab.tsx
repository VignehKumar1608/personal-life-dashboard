"use client";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import type { ExpenseRow, Overview } from "@/lib/construction";
import { formatDate, parseRupees, rupees } from "@/lib/format";
import { useSubmit } from "@/lib/useSubmit";

export function BudgetTab({ o, reload }: { o: Overview; reload: () => Promise<void> }) {
  const { error, setError, submit } = useSubmit(reload);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const expenses = useApi<ExpenseRow[]>(`/construction/projects/${o.project.id}/expenses`);
  const byCat = (id: string) => (expenses.data ?? []).filter((x) => x.categoryId === id);
  const over = o.categories.filter((c) => c.overrun > 0).sort((a, b) => b.overrun - a.overrun);
  const spendList = (id: string) => (
    <ul className="list" style={{ margin: "6px 0 0" }}>
      {byCat(id).map((x) => (
        <li key={x.id}>
          <span><span className="num">{rupees(x.amount)}</span> <span className="muted small">{formatDate(x.date)}{x.status !== "PAID" ? " · billed, not paid" : ""}{x.invoiceNumber ? ` · #${x.invoiceNumber}` : ""}{x.notes ? ` · ${x.notes}` : ""}</span></span>
        </li>
      ))}
      {byCat(id).length === 0 && <li className="muted small">Nothing recorded yet.</li>}
    </ul>
  );

  const save = (id: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const approved = parseRupees(String(f.get("approved") ?? ""));
    const revised = parseRupees(String(f.get("revised") ?? ""));
    if (approved === null || Number.isNaN(approved) || Number.isNaN(revised)) return setError("Enter amounts like 12,500");
    try {
      await api(`/construction/categories/${id}`, { method: "PATCH", body: { approved, revised } });
      setEditing(null);
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const remove = async (id: string) => {
    try {
      await api(`/construction/categories/${id}`, { method: "DELETE" });
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  };

  return (
    <>
      <div className="card">
        <h2>Over budget</h2>
        {over.length === 0 ? <p className="muted">Nothing is over budget so far.</p> : (
          <>
            <p>You are <strong className="bad">{rupees(o.totals.overrun)}</strong> over budget on {over.length} {over.length === 1 ? "item" : "items"}. Here is where the extra money went.</p>
            {over.map((c) => (
              <div key={c.id} style={{ marginTop: 10 }}>
                <strong>{c.name}</strong> <span className="muted small">budget {rupees(c.budget)}, spent {rupees(c.used)}</span> <span className="pill bad">Over by {rupees(c.overrun)}</span>
                {spendList(c.id)}
              </div>
            ))}
          </>
        )}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Budget by category</h2>
        <p className="muted small">Budget is the revised amount if you set one, otherwise the approved amount. Used = paid + billed but unpaid.</p>
        {error && <div className="error" role="alert">{error}</div>}
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>Category</th><th className="num">Approved</th><th className="num">Revised</th><th className="num">Paid</th><th className="num">Billed</th><th className="num">Remaining</th><th /></tr></thead>
            <tbody>
              {o.categories.map((c) => editing === c.id ? (
                <tr key={c.id}>
                  <td colSpan={7}>
                    <form className="row" onSubmit={save(c.id)}>
                      <strong>{c.name}</strong>
                      <MoneyInput name="approved" label="Approved" defaultValue={c.approved} />
                      <MoneyInput name="revised" label="Revised" defaultValue={c.revised} />
                      <button className="primary">Save</button>
                      <button type="button" className="link" onClick={() => setEditing(null)}>Cancel</button>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr key={c.id}>
                  <td>
                    <button className="link" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>{c.name}</button>
                    {c.overrun > 0 && <> <span className="pill bad">Over by {rupees(c.overrun)}</span></>}
                    {open === c.id && spendList(c.id)}
                  </td>
                  <td className="num">{rupees(c.approved)}</td>
                  <td className="num">{c.revised != null ? rupees(c.revised) : "—"}</td>
                  <td className="num">{rupees(c.paid)}</td>
                  <td className="num">{rupees(c.committed)}</td>
                  <td className={`num ${c.remaining < 0 ? "bad" : ""}`}>{rupees(c.remaining)}</td>
                  <td className="row"><button className="link small" onClick={() => setEditing(c.id)}>Edit</button><button className="link small" onClick={() => remove(c.id)}>Delete</button></td>
                </tr>
              ))}
              <tr><th>Total</th><th className="num">{rupees(o.totals.approved)}</th><th /><th className="num">{rupees(o.totals.paid)}</th><th className="num">{rupees(o.totals.committed)}</th><th className="num">{rupees(o.totals.remaining)}</th><th /></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a budget item</h2>
        <p className="muted small">For example Tiles, Septic tank, Lights or Shed. Set an amount now or leave it at 0 for unplanned work, then record what you spend under it.</p>
        <form className="stack" onSubmit={submit({ money: ["approved"], text: ["name"] }, `/construction/projects/${o.project.id}/categories`, { tweak: (b) => { b.approved ??= 0; } })}>
          <div className="fields"><label>Name<input name="name" required /></label><MoneyInput name="approved" label="Approved amount" /></div>
          <div><button className="primary">Add budget item</button></div>
        </form>
      </div>
    </>
  );
}
