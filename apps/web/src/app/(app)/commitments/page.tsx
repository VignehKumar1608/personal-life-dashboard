"use client";
import { useState } from "react";
import { api, ApiError, useApi } from "@/lib/api";
import { categoryLabel, COMMITMENT_CATEGORIES, FREQUENCIES, frequencyLabel, shiftMonth, type Commitment, type CommitmentMonth } from "@/lib/commitments";
import { formatDate, formatMonth, parseRupees, rupees } from "@/lib/format";

const thisMonth = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7);
const inputRupees = (paise: number) => (paise ? String(paise / 100) : "");

export default function CommitmentsPage() {
  const [month, setMonth] = useState(thisMonth);
  const { data, error, reload } = useApi<CommitmentMonth>(`/commitments?month=${month}`);
  const [editing, setEditing] = useState<Commitment | "new" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = parseRupees(String(f.get("amount") ?? "")) ?? 0;
    if (Number.isNaN(amount)) return setFormError("Enter the amount in rupees, for example 2500");
    const body = {
      title: f.get("title"), category: f.get("category"), amount, frequency: f.get("frequency"), dueDay: Number(f.get("dueDay")),
      anchorMonth: f.get("anchorMonth") || null, notes: f.get("notes") || null, active: f.get("active") === "on",
    };
    try {
      if (editing === "new") await api("/commitments", { method: "POST", body });
      else if (editing) await api(`/commitments/${editing.id}`, { method: "PATCH", body });
      setEditing(null); setFormError(null); await reload();
    } catch (err) { setFormError(err instanceof ApiError ? err.message : "Could not save"); }
  };
  const pay = async (id: string, e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const raw = String(new FormData(e.currentTarget).get("amount") ?? "");
    const amount = parseRupees(raw);
    if (Number.isNaN(amount)) return setFormError("Enter the amount in rupees");
    try {
      await api(`/commitments/${id}/pay`, { method: "POST", body: { month, ...(amount !== null ? { amount } : {}) } });
      setPaying(null); setFormError(null); await reload();
    } catch (err) { setFormError(err instanceof ApiError ? err.message : "Could not save"); }
  };
  const unpay = async (id: string) => { await api(`/commitments/${id}/pay?month=${month}`, { method: "DELETE" }); await reload(); };
  const remove = async (c: Commitment) => { if (confirm(`Delete “${c.title}”? Its payment history goes too.`)) { await api(`/commitments/${c.id}`, { method: "DELETE" }); await reload(); } };

  const t = data?.totals;
  const pct = t && t.planned ? Math.round((t.paid / t.planned) * 100) : 0;
  const rec = editing && editing !== "new" ? editing : null;

  return (
    <>
      <div className="page-head">
        <div><h1>Monthly commitments</h1><div className="muted small">EB bill, gas, school fees, renewals. Mark each one paid as you go.</div></div>
        <button className="primary" onClick={() => { setEditing("new"); setFormError(null); }}>Add commitment</button>
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <button aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <b style={{ minWidth: 110, textAlign: "center" }}>{formatMonth(month)}</b>
        <button aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        {month !== thisMonth() && <button className="link small" onClick={() => setMonth(thisMonth())}>This month</button>}
      </div>
      {error && <p className="error">{error}</p>}
      {t && (
        <div className="debt-top">
          <div className="hero debt-hero">
            <div className="who2"><b>To pay in {formatMonth(month)}</b></div>
            <div className="amount">{rupees(t.remaining)}</div>
            <div className="sub2">{t.paidCount} of {t.count} paid · {rupees(t.paid)} of {rupees(t.planned)}</div>
            <div className="cap">{t.overdueCount ? `${t.overdueCount} overdue` : t.count ? "Nothing overdue" : "Nothing due this month"}</div>
          </div>
          <div className="card debt-share">
            <div className="card-head"><h2>Progress</h2></div>
            <div className="share-row"><span>Paid so far</span><b>{pct}%</b><div className="share-bar"><i style={{ width: `${pct}%` }} /></div></div>
          </div>
        </div>
      )}
      {formError && !editing && <p className="error" role="alert">{formError}</p>}
      {editing && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>{rec ? "Edit commitment" : "New commitment"}</h2>
          <form className="stack" onSubmit={save} key={rec?.id ?? "new"}>
            <div className="fields">
              <label>What<input name="title" required defaultValue={rec?.title} placeholder="e.g. EB bill" /></label>
              <label>Type<select name="category" defaultValue={rec?.category ?? "other"}>{COMMITMENT_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Usual amount (₹)<input name="amount" inputMode="decimal" defaultValue={rec ? inputRupees(rec.amount) : ""} placeholder="2500" /></label>
              <label>Repeats<select name="frequency" defaultValue={rec?.frequency ?? "monthly"}>{FREQUENCIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Due on day<input name="dueDay" type="number" min={1} max={31} defaultValue={rec?.dueDay ?? 1} required /></label>
              <label>First due month<input name="anchorMonth" type="month" defaultValue={rec?.anchorMonth ?? ""} /></label>
              <label>Notes<input name="notes" defaultValue={rec?.notes ?? ""} /></label>
            </div>
            <div className="muted small">First due month is needed for yearly, quarterly, half-yearly and one-time items. Leave it blank for a monthly bill.</div>
            <label className="row small"><input type="checkbox" name="active" defaultChecked={rec?.active ?? true} />Active</label>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div className="row"><button className="primary">Save</button><button type="button" onClick={() => setEditing(null)}>Cancel</button>{rec && <button type="button" className="link" onClick={() => { remove(rec); setEditing(null); }}>Delete</button>}</div>
          </form>
        </div>
      )}
      {data && (
        <div className="card">
          {data.items.length === 0 && <p className="muted">Nothing due this month. Add a commitment to start tracking.</p>}
          <ul className="list">
            {data.items.map((c) => (
              <li key={c.id}>
                <span>
                  <b style={c.status === "paid" ? { textDecoration: "line-through" } : undefined}>{c.title}</b>{" "}
                  <span className={`pill ${c.status === "paid" ? "good" : c.status === "overdue" ? "bad" : ""}`}>{c.status === "paid" ? "Paid" : c.status === "overdue" ? "Overdue" : "Due"}</span>
                  <br /><span className="muted small">{categoryLabel(c.category)} · due {formatDate(c.dueDate)} · {frequencyLabel(c.frequency)}{c.status === "paid" ? ` · paid ${formatDate(c.paidOn)}` : ""}</span>
                </span>
                <span className="row" style={{ gap: 10, alignItems: "center" }}>
                  <b>{rupees(c.paidAmount ?? c.amount)}</b>
                  {c.status === "paid" ? <button className="link small" onClick={() => unpay(c.id)}>Undo</button>
                    : paying === c.id ? (
                      <form className="row" onSubmit={(e) => pay(c.id, e)}>
                        <input name="amount" inputMode="decimal" defaultValue={inputRupees(c.amount)} aria-label="Amount paid" style={{ width: 90 }} autoFocus />
                        <button className="primary small">Save</button><button type="button" className="link small" onClick={() => setPaying(null)}>Cancel</button>
                      </form>
                    ) : <button className="primary small" onClick={() => setPaying(c.id)}>Mark paid</button>}
                  <button className="link small" onClick={() => { setEditing(c); setFormError(null); }}>Edit</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data && data.others.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>Not due this month</h2>
          <ul className="list">
            {data.others.map((c) => (
              <li key={c.id}>
                <span><b>{c.title}</b>{!c.active && <> <span className="pill">Off</span></>}<br /><span className="muted small">{categoryLabel(c.category)} · {frequencyLabel(c.frequency)}{c.anchorMonth ? ` from ${formatMonth(c.anchorMonth)}` : ""} · {rupees(c.amount)}</span></span>
                <span className="row"><button className="link small" onClick={() => { setEditing(c); setFormError(null); }}>Edit</button><button className="link small" onClick={() => remove(c)}>Delete</button></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
