"use client";
import { api, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { Appointment, Medication } from "@/lib/health";
import { useSubmit } from "@/lib/useSubmit";

export function AppointmentsTab({ reload }: { reload: () => Promise<unknown> }) {
  const up = useApi<Appointment[]>("/health/appointments?status=upcoming");
  const past = useApi<Appointment[]>("/health/appointments?status=past");
  const refresh = async () => { await Promise.all([up.reload(), past.reload(), reload()]); };
  const { error, submit } = useSubmit(refresh);
  const set = async (id: string, status: string) => { await api(`/health/appointments/${id}`, { method: "PATCH", body: { status } }); await refresh(); };
  const del = async (id: string) => { await api(`/health/appointments/${id}`, { method: "DELETE" }); await refresh(); };
  return (
    <>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="card">
        <h2>Upcoming</h2>
        {up.data?.length === 0 && <p className="muted">No appointments booked.</p>}
        <ul className="list">
          {up.data?.map((a) => (
            <li key={a.id}>
              <span><strong>{a.title}</strong>{a.overdue && <> <span className="pill warn">Date has passed</span></>}<br /><span className="muted small">{formatDate(a.date)}{a.time ? ` at ${a.time}` : ""}{a.doctor ? ` · ${a.doctor}` : ""}{a.notes ? ` · ${a.notes}` : ""}</span></span>
              <span className="row"><button onClick={() => set(a.id, "DONE")}>Done</button><button className="link small" onClick={() => set(a.id, "CANCELLED")}>Cancel</button><button className="link small" onClick={() => del(a.id)}>Delete</button></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add an appointment</h2>
        <form className="stack" onSubmit={submit({ text: ["title", "doctor", "date", "time", "notes"] }, "/health/appointments", { tweak: (b, f) => { b.remind = (f.elements.namedItem("remind") as HTMLInputElement).checked; } })}>
          <div className="fields">
            <label>What<input name="title" required /></label>
            <label>Doctor or clinic<input name="doctor" /></label>
            <label>Date<input name="date" type="date" required /></label>
            <label>Time<input name="time" type="time" /></label>
            <label>Notes<input name="notes" /></label>
          </div>
          <label className="row"><input name="remind" type="checkbox" defaultChecked /> Remind me the day before and on the day</label>
          <div><button className="primary">Add appointment</button></div>
        </form>
      </div>
      {past.data && past.data.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>Past</h2>
          <ul className="list">{past.data.slice(0, 20).map((a) => <li key={a.id}><span>{a.title}{a.doctor ? ` · ${a.doctor}` : ""}</span><span className="muted small">{formatDate(a.date)} · {a.status === "DONE" ? "Done" : "Cancelled"}</span></li>)}</ul>
        </div>
      )}
    </>
  );
}

export function MedicationsTab({ reload }: { reload: () => Promise<unknown> }) {
  const meds = useApi<Medication[]>("/health/medications");
  const refresh = async () => { await Promise.all([meds.reload(), reload()]); };
  const { error, submit } = useSubmit(refresh);
  const del = async (id: string) => { await api(`/health/medications/${id}`, { method: "DELETE" }); await refresh(); };
  return (
    <>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="card">
        <h2>Medicines</h2>
        {meds.data?.length === 0 && <p className="muted">Nothing added yet.</p>}
        <ul className="list">
          {meds.data?.map((m) => (
            <li key={m.id}>
              <span><strong>{m.name}</strong>{!m.active && <> <span className="pill">Course ended</span></>}{m.refillSoon && <> <span className="pill warn">Refill soon</span></>}
                <br /><span className="muted small">{[m.dosage, m.refillDate ? `refill by ${formatDate(m.refillDate)}` : null, m.endDate ? `until ${formatDate(m.endDate)}` : null].filter(Boolean).join(" · ") || "—"}</span></span>
              <button className="link small" onClick={() => del(m.id)}>Remove</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a medicine</h2>
        <form className="stack" onSubmit={submit({ text: ["name", "dosage", "startDate", "endDate", "refillDate", "notes"] }, "/health/medications")}>
          <div className="fields">
            <label>Name<input name="name" required /></label>
            <label>Dose and timing<input name="dosage" placeholder="e.g. 1 tablet after breakfast" /></label>
            <label>Start date<input name="startDate" type="date" /></label>
            <label>End date<input name="endDate" type="date" /></label>
            <label>Refill by<input name="refillDate" type="date" /></label>
            <label>Notes<input name="notes" /></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>A refill date creates a reminder three days before and on the day. The reminder shows only the medicine name, not the dose.</p>
          <div><button className="primary">Add medicine</button></div>
        </form>
      </div>
    </>
  );
}
