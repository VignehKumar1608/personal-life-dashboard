"use client";
import { MoneyInput } from "@/components/MoneyInput";
import { api } from "@/lib/api";
import type { Overview } from "@/lib/construction";
import { formatDate, rupees } from "@/lib/format";
import { useSubmit } from "@/lib/useSubmit";

export function ContractorsTab({ o, reload }: { o: Overview; reload: () => Promise<void> }) {
  const { error, setError, submit } = useSubmit(reload);
  const remove = async (id: string) => {
    try {
      await api(`/construction/contractors/${id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  };
  return (
    <>
      <div className="card">
        <h2>Contractors</h2>
        {o.contractors.length === 0 && <p className="muted">No contractors yet.</p>}
        <div style={{ overflowX: "auto" }}>
          {o.contractors.length > 0 && (
            <table className="table">
              <thead><tr><th>Name</th><th className="num">Contract</th><th className="num">Paid</th><th className="num">Billed, unpaid</th><th className="num">Pending</th><th>Warranty</th><th /></tr></thead>
              <tbody>
                {o.contractors.map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}{c.trade && <><br /><span className="muted small">{c.trade}{c.phone ? ` · ${c.phone}` : ""}</span></>}{c.overpaid && <> <span className="pill bad">Paid more than contract</span></>}</td>
                    <td className="num">{c.contractAmount != null ? rupees(c.contractAmount) : "—"}</td>
                    <td className="num">{rupees(c.paid)}</td>
                    <td className="num">{rupees(c.committedUnpaid)}</td>
                    <td className="num">{rupees(c.pending)}</td>
                    <td>{c.warrantyUntil ? formatDate(c.warrantyUntil) : "—"}</td>
                    <td><button className="link small" onClick={() => remove(c.id)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a contractor</h2>
        <form className="stack" onSubmit={submit({ money: ["contractAmount"], text: ["name", "trade", "phone", "email", "warrantyUntil", "workDone", "workPending"] }, `/construction/projects/${o.project.id}/contractors`)}>
          <div className="fields">
            <label>Name<input name="name" required /></label>
            <label>Trade<input name="trade" placeholder="e.g. Electrician" /></label>
            <label>Phone<input name="phone" inputMode="tel" /></label>
            <label>Email<input name="email" type="email" /></label>
            <MoneyInput name="contractAmount" label="Contract amount" />
            <label>Warranty until<input name="warrantyUntil" type="date" /></label>
            <label>Work done<input name="workDone" /></label>
            <label>Work pending<input name="workPending" /></label>
          </div>
          {error && <div className="error" role="alert">{error}</div>}
          <div><button className="primary">Add contractor</button></div>
        </form>
      </div>
    </>
  );
}
