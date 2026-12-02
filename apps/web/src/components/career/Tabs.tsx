"use client";
import { api, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { LEVELS, STAGES, stageLabel, type Cert, type Goal, type JobApp, type Skill } from "@/lib/career";
import { useSubmit } from "@/lib/useSubmit";

const Err = ({ error }: { error: string | null }) => (error ? <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div> : null);

export function ApplicationsTab({ reload }: { reload: () => Promise<unknown> }) {
  const open = useApi<JobApp[]>("/career/applications?status=open");
  const closed = useApi<JobApp[]>("/career/applications?status=closed");
  const refresh = async () => { await Promise.all([open.reload(), closed.reload(), reload()]); };
  const { error, submit } = useSubmit(refresh);
  const stage = async (id: string, s: string) => { await api(`/career/applications/${id}`, { method: "PATCH", body: { stage: s } }); await refresh(); };
  const del = async (id: string) => { await api(`/career/applications/${id}`, { method: "DELETE" }); await refresh(); };
  return (
    <>
      <Err error={error} />
      <div className="card">
        <h2>In progress</h2>
        {open.data?.length === 0 && <p className="muted">Nothing in progress.</p>}
        <ul className="list">
          {open.data?.map((a) => (
            <li key={a.id}>
              <span><strong>{a.company}</strong> · {a.role} <span className="pill">{stageLabel(a.stage)}</span>
                <br /><span className="muted small">{a.nextStepOn ? `${a.nextStep || "Next step"} on ${formatDate(a.nextStepOn)}` : "No next step set"}{a.overdue ? " (date has passed)" : ""}{a.notes ? ` · ${a.notes}` : ""}</span></span>
              <span className="row">
                <select aria-label={`Stage of ${a.company}`} value={a.stage} onChange={(e) => stage(a.id, e.target.value)}>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <button className="link small" onClick={() => del(a.id)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add an application</h2>
        <form className="stack" onSubmit={submit({ text: ["company", "role", "stage", "appliedOn", "nextStep", "nextStepOn", "notes"] }, "/career/applications")}>
          <div className="fields">
            <label>Company<input name="company" required /></label>
            <label>Role<input name="role" required /></label>
            <label>Stage<select name="stage" defaultValue="APPLIED">{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>Applied on<input name="appliedOn" type="date" /></label>
            <label>Next step<input name="nextStep" placeholder="e.g. Phone screen" /></label>
            <label>Next step date<input name="nextStepOn" type="date" /></label>
            <label>Notes<input name="notes" /></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>A next step date creates a reminder for the day before and the day. Notes are stored encrypted.</p>
          <div><button className="primary">Add application</button></div>
        </form>
      </div>
      {closed.data && closed.data.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h2>Closed</h2>
          <ul className="list">{closed.data.map((a) => <li key={a.id}><span>{a.company} · {a.role}</span><span className="muted small">{stageLabel(a.stage)}</span></li>)}</ul>
        </div>
      )}
    </>
  );
}

export function CertsTab({ reload }: { reload: () => Promise<unknown> }) {
  const certs = useApi<Cert[]>("/career/certifications");
  const refresh = async () => { await Promise.all([certs.reload(), reload()]); };
  const { error, submit } = useSubmit(refresh);
  const del = async (id: string) => { await api(`/career/certifications/${id}`, { method: "DELETE" }); await refresh(); };
  return (
    <>
      <Err error={error} />
      <div className="card">
        <h2>Certifications</h2>
        {certs.data?.length === 0 && <p className="muted">Nothing added yet.</p>}
        <ul className="list">
          {certs.data?.map((c) => (
            <li key={c.id}>
              <span><strong>{c.name}</strong>{c.expired && <> <span className="pill bad">Expired</span></>}{c.expiringSoon && <> <span className="pill warn">Expires soon</span></>}
                <br /><span className="muted small">{[c.issuer, c.issuedOn ? `issued ${formatDate(c.issuedOn)}` : null, c.expiresOn ? `expires ${formatDate(c.expiresOn)}` : "does not expire"].filter(Boolean).join(" · ")}</span></span>
              <button className="link small" onClick={() => del(c.id)}>Delete</button>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a certification</h2>
        <form className="stack" onSubmit={submit({ text: ["name", "issuer", "issuedOn", "expiresOn"] }, "/career/certifications")}>
          <div className="fields">
            <label>Name<input name="name" required /></label>
            <label>Issued by<input name="issuer" /></label>
            <label>Issued on<input name="issuedOn" type="date" /></label>
            <label>Expires on<input name="expiresOn" type="date" /></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>An expiry date creates reminders 60 and 14 days before and on the day. Keep the certificate itself in Documents.</p>
          <div><button className="primary">Add certification</button></div>
        </form>
      </div>
    </>
  );
}

export function SkillsTab() {
  const skills = useApi<Skill[]>("/career/skills");
  const { error, submit } = useSubmit(skills.reload);
  const set = async (id: string, level: number) => { await api(`/career/skills/${id}`, { method: "PATCH", body: { level } }); await skills.reload(); };
  const del = async (id: string) => { await api(`/career/skills/${id}`, { method: "DELETE" }); await skills.reload(); };
  const num = (b: Record<string, unknown>) => { if (b.level !== undefined) b.level = Number(b.level); if (b.targetLevel !== undefined) b.targetLevel = Number(b.targetLevel); };
  return (
    <>
      <Err error={error} />
      <div className="card">
        <h2>Skills</h2>
        {skills.data?.length === 0 && <p className="muted">Nothing added yet.</p>}
        <ul className="list">
          {skills.data?.map((s) => (
            <li key={s.id}>
              <span><strong>{s.name}</strong>{s.gap > 0 && <> <span className="pill warn">{s.gap} level{s.gap === 1 ? "" : "s"} to go</span></>}<br /><span className="muted small">Target: {s.targetLevel ? LEVELS[s.targetLevel - 1] : "not set"}</span></span>
              <span className="row">
                <select aria-label={`Level of ${s.name}`} value={s.level} onChange={(e) => set(s.id, Number(e.target.value))}>{LEVELS.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select>
                <button className="link small" onClick={() => del(s.id)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a skill</h2>
        <form className="stack" onSubmit={submit({ text: ["name", "level", "targetLevel"] }, "/career/skills", { tweak: num })}>
          <div className="fields">
            <label>Skill<input name="name" required /></label>
            <label>Level now<select name="level" defaultValue="1">{LEVELS.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></label>
            <label>Target level<select name="targetLevel" defaultValue=""><option value="">None</option>{LEVELS.map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></label>
          </div>
          <div><button className="primary">Add skill</button></div>
        </form>
      </div>
    </>
  );
}

export function GoalsTab({ reload }: { reload: () => Promise<unknown> }) {
  const goals = useApi<Goal[]>("/career/goals");
  const refresh = async () => { await Promise.all([goals.reload(), reload()]); };
  const { error, submit } = useSubmit(refresh);
  const status = async (id: string, s: string) => { await api(`/career/goals/${id}`, { method: "PATCH", body: { status: s } }); await refresh(); };
  const del = async (id: string) => { await api(`/career/goals/${id}`, { method: "DELETE" }); await refresh(); };
  return (
    <>
      <Err error={error} />
      <div className="card">
        <h2>Goals</h2>
        {goals.data?.length === 0 && <p className="muted">Nothing added yet.</p>}
        <ul className="list">
          {goals.data?.map((g) => (
            <li key={g.id}>
              <span><strong>{g.title}</strong>{g.status !== "ACTIVE" && <> <span className="pill">{g.status === "ACHIEVED" ? "Achieved" : "Dropped"}</span></>}<br /><span className="muted small">{g.targetDate ? `By ${formatDate(g.targetDate)}` : "No date"}{g.notes ? ` · ${g.notes}` : ""}</span></span>
              <span className="row">
                {g.status === "ACTIVE" ? <><button onClick={() => status(g.id, "ACHIEVED")}>Achieved</button><button className="link small" onClick={() => status(g.id, "DROPPED")}>Drop</button></> : <button className="link small" onClick={() => status(g.id, "ACTIVE")}>Reopen</button>}
                <button className="link small" onClick={() => del(g.id)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a goal</h2>
        <form className="stack" onSubmit={submit({ text: ["title", "targetDate", "notes"] }, "/career/goals")}>
          <div className="fields">
            <label>Goal<input name="title" required /></label>
            <label>Target date<input name="targetDate" type="date" /></label>
            <label>Notes<input name="notes" /></label>
          </div>
          <div><button className="primary">Add goal</button></div>
        </form>
      </div>
    </>
  );
}
