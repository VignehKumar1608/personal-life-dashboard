"use client";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { METRIC_KINDS, metricLabel, showValues, type Metric, type Trend } from "@/lib/health";

const today = () => new Date().toISOString().slice(0, 10);

export function ReadingsTab() {
  const trends = useApi<Trend[]>("/health/trends");
  const rows = useApi<Metric[]>("/health/metrics");
  const [kind, setKind] = useState("weight");
  const [error, setError] = useState<string | null>(null);
  const def = METRIC_KINDS.find((m) => m.kind === kind)!;
  const refresh = async () => { await Promise.all([trends.reload(), rows.reload()]); };

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const values = def.fields.map((_, i) => Number(f.get(`v${i}`)));
    if (values.some((v) => !Number.isFinite(v) || v <= 0)) return setError("Enter the reading as a number");
    try {
      await api("/health/metrics", { method: "POST", body: { kind, values, measuredOn: String(f.get("measuredOn")), unit: String(f.get("unit") || "") || undefined, note: String(f.get("note") || "") || undefined } });
      form.reset();
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const remove = async (id: string) => { await api(`/health/metrics/${id}`, { method: "DELETE" }); await refresh(); };

  return (
    <>
      {trends.data && trends.data.length > 0 && (
        <div className="grid cols-4" style={{ marginBottom: 16 }}>
          {trends.data.map((t) => (
            <div key={t.kind} className="card stat">
              <div className="label">{metricLabel(t.kind)}</div>
              <div className="value">{t.latest ? showValues(t.latest.values) : "—"} <span className="small muted">{t.unit}</span></div>
              <div className="sub">
                {t.latest ? formatDate(t.latest.measuredOn) : ""}{t.change ? ` · ${t.change.map((c) => (c > 0 ? "+" : "") + c).join("/")} since the last` : ""}
                {t.avg30 ? ` · 30-day average ${showValues(t.avg30)}` : ""}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="banner info" role="note">Readings are stored encrypted and are never sent to the AI. This is a record for you and your doctor, not medical advice.</div>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="card">
        <h2>Add a reading</h2>
        <form className="stack" onSubmit={add}>
          <div className="fields">
            <label>Type<select value={kind} onChange={(e) => setKind(e.target.value)}>{METRIC_KINDS.map((m) => <option key={m.kind} value={m.kind}>{m.label}</option>)}</select></label>
            {def.fields.map((f, i) => <label key={f}>{f}<input name={`v${i}`} inputMode="decimal" required /></label>)}
            {kind === "other" && <label>Unit<input name="unit" /></label>}
            <label>Date<input name="measuredOn" type="date" defaultValue={today()} required /></label>
            <label>Note<input name="note" /></label>
          </div>
          <div><button className="primary">Save reading</button></div>
        </form>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>History</h2>
        {rows.data?.length === 0 && <p className="muted">No readings yet.</p>}
        <ul className="list">
          {rows.data?.slice(0, 50).map((r) => (
            <li key={r.id}>
              <span><strong>{metricLabel(r.kind)}</strong> <span className="num">{showValues(r.values)} {r.unit}</span>{r.note && <><br /><span className="muted small">{r.note}</span></>}</span>
              <span className="row"><span className="muted small">{formatDate(r.measuredOn)}</span><button className="link small" onClick={() => remove(r.id)}>Delete</button></span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
