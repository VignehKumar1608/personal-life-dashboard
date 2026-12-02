"use client";
import { useState } from "react";
import { NotificationSetup } from "@/components/NotificationSetup";
import { api, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";

interface Occurrence { id: string; dueDate: string; fireAt: string; status: string; reminder: { id: string; title: string; category: string; priority: number; sourceType: string | null } }

const REPEAT: [string, string][] = [["", "Once"], ["FREQ=DAILY", "Every day"], ["FREQ=WEEKLY", "Every week"], ["FREQ=MONTHLY", "Every month"], ["FREQ=YEARLY", "Every year"]];
const CATEGORY: Record<string, string> = {
  loan_payment: "Loan", card_payment: "Card", insurance_renewal: "Insurance", construction: "Construction", health: "Health",
  career: "Career", personal: "Personal", document_expiry: "Document", custom: "Custom",
};

export default function RemindersPage() {
  const upcoming = useApi<Occurrence[]>("/reminders/upcoming?days=60");
  const history = useApi<Occurrence[]>("/reminders/history");
  const [formError, setFormError] = useState<string | null>(null);

  const act = async (id: string, action: "complete" | "skip" | "snooze") => {
    await api(`/occurrences/${id}/${action}`, { method: "POST", ...(action === "snooze" ? { body: { minutes: 24 * 60 } } : {}) });
    await Promise.all([upcoming.reload(), history.reload()]);
  };

  const create = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const before = Number(f.get("before") || 0);
    try {
      await api("/reminders", {
        method: "POST",
        body: {
          title: f.get("title"), dueAt: f.get("dueAt"), category: f.get("category"), priority: Number(f.get("priority")),
          rrule: f.get("rrule") || null, offsetsDays: before > 0 ? [before, 0] : [0], fireTime: f.get("fireTime") || "09:00",
        },
      });
      form.reset();
      setFormError(null);
      await upcoming.reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  };

  return (
    <>
      <div className="page-head"><div><h1>Reminders</h1><div className="muted small">Loan, card and insurance reminders are created from those records automatically.</div></div></div>
      <NotificationSetup />
      <div className="grid cols-2">
        <div className="card">
          <h2>Next 60 days</h2>
          {upcoming.data?.length === 0 && <p className="muted">Nothing due.</p>}
          <ul className="list">
            {upcoming.data?.map((o) => (
              <li key={o.id}>
                <span>
                  {o.reminder.title}{o.reminder.priority === 1 && <> <span className="pill bad">High</span></>}
                  <br /><span className="muted small">{formatDate(o.dueDate)} · {CATEGORY[o.reminder.category] ?? o.reminder.category}{o.status === "SNOOZED" ? " · snoozed" : ""}</span>
                </span>
                <span className="row">
                  <button onClick={() => act(o.id, "complete")}>Done</button>
                  <button onClick={() => act(o.id, "snooze")} title="Remind me again tomorrow">Snooze</button>
                  <button className="link small" onClick={() => act(o.id, "skip")}>Skip</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>New reminder</h2>
          <form className="stack" onSubmit={create}>
            <div className="fields">
              <label>What<input name="title" required /></label>
              <label>Date<input name="dueAt" type="date" required /></label>
              <label>Repeat<select name="rrule">{REPEAT.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select></label>
              <label>Category<select name="category">{Object.entries(CATEGORY).filter(([k]) => !["loan_payment", "card_payment", "insurance_renewal"].includes(k)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Priority<select name="priority" defaultValue="2"><option value="1">High</option><option value="2">Normal</option><option value="3">Low</option></select></label>
              <label>Also remind days before<input name="before" inputMode="numeric" placeholder="0" /></label>
              <label>Time<input name="fireTime" type="time" defaultValue="09:00" /></label>
            </div>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div><button className="primary">Add reminder</button></div>
          </form>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>History</h2>
        {history.data?.length ? (
          <ul className="list">
            {history.data.slice(0, 30).map((o) => (
              <li key={o.id}><span>{o.reminder.title} <span className="muted small">· {formatDate(o.dueDate)}</span></span><span className="pill">{o.status.toLowerCase()}</span></li>
            ))}
          </ul>
        ) : <p className="muted">No history yet.</p>}
      </div>
    </>
  );
}
