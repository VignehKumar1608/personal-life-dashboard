"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError, upload, useApi } from "@/lib/api";
import { DOC_CATEGORIES, DOC_LABEL, SENSITIVE_CATEGORIES, size, type DocDetail, type Reading } from "@/lib/documents";
import { formatDate } from "@/lib/format";

const KIND: Record<string, string> = { expiry_date: "Expiry date", renewal_date: "Renewal date", due_date: "Due date", date: "Date", amount: "Amount", interest_rate: "Interest rate", tenure: "Tenure", party: "Party", reference: "Reference", other: "Other" };

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: d, error, reload } = useApi<DocDetail>(`/documents/${id}`);
  const [msg, setMsg] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setMsg(null);
      await reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Something went wrong");
    }
  };

  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">Loading…</p>;
  const sensitive = SENSITIVE_CATEGORIES.includes(d.category);
  const latestReview = d.extractions[0];

  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    return run(() => api(`/documents/${id}`, { method: "PATCH", body: {
      title: f.get("title"), category: f.get("category"), description: f.get("description") || null, relatedPerson: f.get("relatedPerson") || null,
      tags: String(f.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean), expiryDate: f.get("expiryDate") || null,
    } }));
  };
  const addDate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    return run(async () => {
      await api(`/documents/${id}`, { method: "PATCH", body: { importantDates: [...d.importantDates, { id: crypto.randomUUID(), label: f.get("label"), date: f.get("date"), remind: f.get("remind") === "on" }] } });
      form.reset();
    });
  };
  const newVersion = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    return run(async () => { await upload(`/documents/${id}/versions`, new FormData(form)); form.reset(); });
  };
  const read = async () => {
    setAiBusy(true);
    try {
      const allow = sensitive ? window.confirm("This is a health or identity document. Send it to the AI to be read this once?") : false;
      if (sensitive && !allow) return;
      const r = await api<Reading>(`/documents/${id}/extract`, { method: "POST", body: { allowSensitive: allow } });
      setReading(r);
      setMsg(null);
      await reload();
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : "Could not read the document");
    } finally {
      setAiBusy(false);
    }
  };
  const openReading = (eid: string) => run(async () => setReading(await api<Reading>(`/documents/${id}/extractions/${eid}`)));
  const decide = (itemId: string, state: "accepted" | "rejected", remind = false) =>
    run(async () => {
      await api(`/documents/${id}/extractions/${reading!.id}/items/${itemId}`, { method: "POST", body: { state, remind } });
      setReading(await api<Reading>(`/documents/${id}/extractions/${reading!.id}`));
    });
  const remove = async () => {
    if (!window.confirm("Delete this document? Its reminders are removed too.")) return;
    await run(async () => { await api(`/documents/${id}`, { method: "DELETE" }); router.replace("/documents"); });
  };

  return (
    <>
      <div className="page-head">
        <div><h1>{d.title}</h1><div className="muted small"><Link href="/documents">All documents</Link> · {DOC_LABEL[d.category] ?? d.category} · added {formatDate(d.uploadedAt)}</div></div>
        {d.current && <a className="btn" href={`/api/documents/${id}/versions/${d.current.version}/file`}>Download</a>}
      </div>
      {msg && <div className="error" role="alert" style={{ marginBottom: 12 }}>{msg}</div>}

      <div className="grid cols-2">
        <div className="card">
          <h2>Details</h2>
          <form className="stack" onSubmit={save} key={d.versions.length + d.title}>
            <div className="fields">
              <label>Title<input name="title" defaultValue={d.title} required /></label>
              <label>Type<select name="category" defaultValue={d.category}>{DOC_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Expiry date<input name="expiryDate" type="date" defaultValue={d.expiryDate?.slice(0, 10) ?? ""} /></label>
              <label>Related person<input name="relatedPerson" defaultValue={d.relatedPerson ?? ""} /></label>
              <label>Tags<input name="tags" defaultValue={d.tags.join(", ")} /></label>
              <label>Description<input name="description" defaultValue={d.description ?? ""} /></label>
            </div>
            <div className="row"><button className="primary">Save</button><button type="button" className="link" onClick={remove}>Delete</button></div>
          </form>
        </div>

        <div className="card">
          <h2>Versions</h2>
          <ul className="list">
            {d.versions.map((v) => (
              <li key={v.version}><span>Version {v.version}<br /><span className="muted small">{v.fileName} · {size(v.sizeBytes)} · {formatDate(v.uploadedAt)}</span></span>
                <span className="row">
                  {(v.mimeType === "application/pdf" || v.mimeType.startsWith("image/")) && <a href={`/api/documents/${id}/versions/${v.version}/file?inline=1`} target="_blank" rel="noreferrer">View</a>}
                  <a href={`/api/documents/${id}/versions/${v.version}/file`}>Download</a>
                </span></li>
            ))}
          </ul>
          <form className="row" onSubmit={newVersion}>
            <input name="file" type="file" required aria-label="New version file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.csv,.md" />
            <button>Upload new version</button>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Important dates</h2>
        {d.expiryDate && <p className="small">Expires {formatDate(d.expiryDate)}. A reminder is set.</p>}
        <ul className="list">
          {d.importantDates.map((x) => (
            <li key={x.id}><span>{x.label}<br /><span className="muted small">{formatDate(x.date)}{x.remind ? " · reminder on" : ""}</span></span>
              <button className="link small" onClick={() => run(() => api(`/documents/${id}`, { method: "PATCH", body: { importantDates: d.importantDates.filter((y) => y.id !== x.id) } }))}>Remove</button></li>
          ))}
        </ul>
        <form className="row" onSubmit={addDate}>
          <input name="label" required placeholder="e.g. Rate review" aria-label="Label" />
          <input name="date" type="date" required aria-label="Date" />
          <label className="row small"><input type="checkbox" name="remind" />Remind me</label>
          <button>Add date</button>
        </form>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>AI reading</h2>
        <p className="muted small">The AI can summarise this file and suggest dates, amounts and rates. Everything it finds is a draft until you accept it. Accepting a date fills this document's own dates only; no loan, policy or other record is changed.</p>
        {sensitive && <div className="banner warn">Health and identity documents are only sent to the AI if you allow it each time.</div>}
        <div className="row">
          <button onClick={read} disabled={aiBusy}>{aiBusy ? "Reading…" : "Read with AI"}</button>
          {latestReview && !reading && <button className="link" onClick={() => openReading(latestReview.id)}>Open last reading ({latestReview.status === "DRAFT" ? "needs review" : "reviewed"})</button>}
        </div>
        {reading && (
          <div style={{ marginTop: 12 }}>
            <div className="banner info">Draft from AI, not verified. Check each item against the document.</div>
            <p>{reading.summary}</p>
            <ul className="list">
              {reading.items.map((i) => (
                <li key={i.id}>
                  <span><span className="pill">{KIND[i.kind] ?? i.kind}</span> <strong>{i.label}</strong>: {i.value}<br /><span className="muted small">“{i.quote}”</span></span>
                  {i.state === "draft" ? (
                    <span className="row">
                      <button className="primary" onClick={() => decide(i.id, "accepted")}>Accept</button>
                      {["renewal_date", "due_date", "date"].includes(i.kind) && <button onClick={() => decide(i.id, "accepted", true)}>Accept and remind me</button>}
                      <button className="link small" onClick={() => decide(i.id, "rejected")}>Reject</button>
                    </span>
                  ) : <span className={`pill ${i.state === "accepted" ? "good" : ""}`}>{i.state}</span>}
                </li>
              ))}
            </ul>
            {reading.missing.length > 0 && <><div className="small"><strong>Not found in the document</strong></div><ul className="small">{reading.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></>}
          </div>
        )}
      </div>
    </>
  );
}
