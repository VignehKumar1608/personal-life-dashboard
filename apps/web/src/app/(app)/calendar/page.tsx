"use client";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { formatDate, formatMonth } from "@/lib/format";

interface Item { kind: "reminder" | "task"; id: string; occurrenceId?: string; title: string; category: string; priority: number; state: "pending" | "done" | "skipped"; overdue: boolean }
interface Cal { month: string; today: string; days: Record<string, Item[]>; overdueTasks: number; prev: string; next: string }

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function CalendarPage() {
  const [month, setMonth] = useState<string | null>(null);
  const { data: cal, error, reload } = useApi<Cal>(`/calendar?month=${month ?? new Date().toISOString().slice(0, 7)}`);
  const [selected, setSelected] = useState<string | null>(null);
  if (error) return <p className="error">{error}</p>;
  if (!cal) return <p className="muted">Loading…</p>;

  const [y, m] = cal.month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${cal.month}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  const sel = selected && selected.startsWith(cal.month) ? selected : cal.today.startsWith(cal.month) ? cal.today : `${cal.month}-01`;

  const finish = async (i: Item) => {
    await api(i.kind === "task" ? `/tasks/${i.id}/complete` : `/occurrences/${i.occurrenceId}/complete`, { method: "POST" });
    await reload();
  };
  const go = (to: string) => { setMonth(to); setSelected(null); };

  return (
    <>
      <div className="page-head">
        <div><h1>Calendar</h1><div className="muted small">Payments, renewals, milestones, document dates and tasks in one place.</div></div>
        <div className="row"><button onClick={() => go(cal.prev)} aria-label="Previous month">‹</button><strong style={{ minWidth: 100, textAlign: "center" }}>{formatMonth(cal.month)}</strong><button onClick={() => go(cal.next)} aria-label="Next month">›</button></div>
      </div>
      {cal.overdueTasks > 0 && <div className="banner warn" role="status">{cal.overdueTasks} overdue {cal.overdueTasks === 1 ? "task" : "tasks"}. See Tasks.</div>}
      <div className="card">
        <div className="cal" role="grid" aria-label={`Calendar for ${formatMonth(cal.month)}`}>
          {DOW.map((d) => <div key={d} className="dow">{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={i} className="day out" />;
            const items = cal.days[d] ?? [];
            return (
              <button key={d} className={`day${d === cal.today ? " today" : ""}${d === sel ? " sel" : ""}`} onClick={() => setSelected(d)} aria-label={`${formatDate(d)}, ${items.length} items`}>
                <span className="n">{Number(d.slice(8))}</span>
                {items.slice(0, 3).map((it) => <span key={it.kind + it.id} className={`chip ${it.kind === "task" ? "task" : ""} ${it.overdue ? "bad" : ""} ${it.state !== "pending" ? "done" : ""}`}>{it.title}</span>)}
                {items.length > 3 && <span className="more">+{items.length - 3} more</span>}
                {items.length > 0 && <span className="dots">{items.slice(0, 6).map((it) => <i key={it.kind + it.id} className={it.overdue ? "bad" : ""} />)}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>{formatDate(sel)}</h2>
        {(cal.days[sel] ?? []).length === 0 && <p className="muted">Nothing on this day.</p>}
        <ul className="list">
          {(cal.days[sel] ?? []).map((it) => (
            <li key={it.kind + it.id}>
              <span>{it.title} <span className="pill">{it.kind === "task" ? "Task" : "Reminder"}</span>{it.priority === 1 && <> <span className="pill bad">High</span></>}{it.overdue && <> <span className="pill bad">Overdue</span></>}
                {it.state !== "pending" && <> <span className="pill good">{it.state}</span></>}</span>
              {it.state === "pending" && <button onClick={() => finish(it)}>Done</button>}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
