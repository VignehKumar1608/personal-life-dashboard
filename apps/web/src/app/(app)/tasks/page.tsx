"use client";
import { useState } from "react";
import { api, ApiError, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";

interface Task { id: string; title: string; notes: string | null; dueDate: string | null; priority: number; status: "OPEN" | "DONE"; category: string; remind: boolean; overdue: boolean; completedAt: string | null }

const CATEGORIES: [string, string][] = [["custom", "General"], ["personal", "Personal"], ["health", "Health"], ["career", "Career"], ["construction", "Construction"], ["loan_payment", "Loan"], ["insurance_renewal", "Insurance"]];

export default function TasksPage() {
  const [show, setShow] = useState<"open" | "done">("open");
  const { data, error, reload } = useApi<Task[]>(`/tasks?status=${show}`);
  const [formError, setFormError] = useState<string | null>(null);

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api("/tasks", { method: "POST", body: {
        title: f.get("title"), dueDate: f.get("dueDate") || null, priority: Number(f.get("priority")), category: f.get("category"),
        notes: f.get("notes") || null, remind: f.get("remind") === "on",
      } });
      form.reset();
      setFormError(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save");
    }
  };
  const act = async (id: string, action: "complete" | "reopen" | "delete") => {
    await api(`/tasks/${id}${action === "delete" ? "" : `/${action}`}`, { method: action === "delete" ? "DELETE" : "POST" });
    await reload();
  };

  return (
    <>
      <div className="page-head"><div><h1>Tasks</h1><div className="muted small">Things to do. Tick “remind me” to get a notification on the due date.</div></div></div>
      <div className="grid cols-2">
        <div className="card">
          <div className="row" role="tablist" style={{ marginBottom: 8 }}>
            <button role="tab" aria-selected={show === "open"} className={show === "open" ? "primary" : ""} onClick={() => setShow("open")}>To do</button>
            <button role="tab" aria-selected={show === "done"} className={show === "done" ? "primary" : ""} onClick={() => setShow("done")}>Done</button>
          </div>
          {error && <p className="error">{error}</p>}
          {data?.length === 0 && <p className="muted">{show === "open" ? "Nothing to do. Nice." : "Nothing completed yet."}</p>}
          <ul className="list">
            {data?.map((t) => (
              <li key={t.id}>
                <span>
                  <label className="row"><input type="checkbox" checked={t.status === "DONE"} onChange={() => act(t.id, t.status === "DONE" ? "reopen" : "complete")} aria-label={`${t.status === "DONE" ? "Reopen" : "Complete"} ${t.title}`} />
                    <span style={t.status === "DONE" ? { textDecoration: "line-through" } : undefined}>{t.title}</span></label>
                  {t.priority === 1 && <> <span className="pill bad">High</span></>}
                  {t.overdue && <> <span className="pill bad">Overdue</span></>}
                  <br /><span className="muted small">{t.dueDate ? formatDate(t.dueDate) : "No date"}{t.remind ? " · reminder on" : ""}{t.notes ? ` · ${t.notes}` : ""}</span>
                </span>
                <button className="link small" onClick={() => act(t.id, "delete")}>Delete</button>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>New task</h2>
          <form className="stack" onSubmit={add}>
            <div className="fields">
              <label>What<input name="title" required /></label>
              <label>Due date<input name="dueDate" type="date" /></label>
              <label>Priority<select name="priority" defaultValue="2"><option value="1">High</option><option value="2">Normal</option><option value="3">Low</option></select></label>
              <label>Type<select name="category" defaultValue="custom">{CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Notes<input name="notes" /></label>
            </div>
            <label className="row small"><input type="checkbox" name="remind" />Remind me on the due date</label>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div><button className="primary">Add task</button></div>
          </form>
        </div>
      </div>
    </>
  );
}
