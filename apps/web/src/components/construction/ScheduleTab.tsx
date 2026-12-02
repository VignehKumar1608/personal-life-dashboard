"use client";
import { MoneyInput } from "@/components/MoneyInput";
import { api } from "@/lib/api";
import { STAGE_LABELS, type Overview, type StageRow } from "@/lib/construction";
import { formatDate } from "@/lib/format";
import { useSubmit } from "@/lib/useSubmit";

export function ScheduleTab({ o, reload }: { o: Overview; reload: () => Promise<void> }) {
  const { error, setError, submit } = useSubmit(reload);
  const names = new Map(o.stages.map((s) => [s.id, s.name]));

  const update = async (s: StageRow, patch: Record<string, unknown>) => {
    try {
      await api(`/construction/stages/${s.id}`, { method: "PATCH", body: patch });
      setError(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    }
  };
  const remove = async (s: StageRow) => {
    try {
      await api(`/construction/stages/${s.id}`, { method: "DELETE" });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  };

  return (
    <>
      <div className="card">
        <h2>Stages</h2>
        {error && <div className="error" role="alert">{error}</div>}
        {o.stages.length === 0 && <p className="muted">No stages yet. Add the first one below.</p>}
        <ul className="list">
          {o.stages.map((s) => (
            <li key={s.id}>
              <span>
                {s.name} {s.delayed && <span className="pill bad">{s.delayDays} days late</span>}
                <br />
                <span className="muted small">
                  {s.plannedStart || s.plannedEnd ? `Planned ${s.plannedStart ? formatDate(s.plannedStart) : "?"} to ${s.plannedEnd ? formatDate(s.plannedEnd) : "?"}` : "No planned dates"}
                  {s.projectedEnd && s.projectedEnd !== s.plannedEnd ? ` · expected end ${formatDate(s.projectedEnd)}` : ""}
                  {s.waitingOn.length ? ` · waiting on ${s.waitingOn.map((id) => names.get(id) ?? "?").join(", ")}` : ""}
                </span>
              </span>
              <span className="row">
                <select aria-label={`Status of ${s.name}`} value={s.status} onChange={(e) => update(s, { status: e.target.value })}>
                  {Object.entries(STAGE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <input aria-label={`Percent complete of ${s.name}`} type="number" min={0} max={100} defaultValue={s.completionPct} key={`${s.id}-${s.completionPct}`} style={{ width: 70 }}
                  onBlur={(e) => { const v = Number(e.target.value); if (v !== s.completionPct && v >= 0 && v <= 100) update(s, { completionPct: Math.round(v) }); }} />%
                <button className="link small" onClick={() => remove(s)}>Delete</button>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a stage</h2>
        <form className="stack" onSubmit={submit({ money: ["budget"], text: ["name", "plannedStart", "plannedEnd", "contractorId"] }, `/construction/projects/${o.project.id}/stages`, {
          tweak: (b, form) => { b.dependsOn = Array.from(form.querySelectorAll<HTMLInputElement>("input[name=dep]:checked")).map((i) => i.value); },
        })}>
          <div className="fields">
            <label>Name<input name="name" required placeholder="e.g. Foundation" /></label>
            <label>Planned start<input name="plannedStart" type="date" /></label>
            <label>Planned end<input name="plannedEnd" type="date" /></label>
            <MoneyInput name="budget" label="Stage budget" />
            <label>Contractor<select name="contractorId" defaultValue=""><option value="">None</option>{o.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
          {o.stages.length > 0 && (
            <fieldset><legend className="muted small">Can only start after</legend>
              <div className="row">{o.stages.map((s) => <label key={s.id} className="row small"><input type="checkbox" name="dep" value={s.id} />{s.name}</label>)}</div>
            </fieldset>
          )}
          <div><button className="primary">Add stage</button></div>
        </form>
      </div>
    </>
  );
}
