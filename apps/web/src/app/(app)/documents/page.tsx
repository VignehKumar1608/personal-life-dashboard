"use client";
import Link from "next/link";
import { useState } from "react";
import { ApiError, upload, useApi } from "@/lib/api";
import { DOC_CATEGORIES, DOC_LABEL, size, type Doc } from "@/lib/documents";
import { formatDate } from "@/lib/format";

export default function DocumentsPage() {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [expiring, setExpiring] = useState(false);
  const qs = new URLSearchParams();
  if (q.trim()) qs.set("q", q.trim());
  if (category) qs.set("category", category);
  if (expiring) qs.set("expiringInDays", "90");
  const { data, error, reload } = useApi<Doc[]>(`/documents?${qs}`);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try {
      await upload("/documents", new FormData(form));
      form.reset();
      setFormError(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not upload");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head"><div><h1>Documents</h1><div className="muted small">Files are encrypted on your server. Search covers titles, descriptions, tags, file names and the text inside PDFs, Word, Excel and text files. Photos and scanned images are not read.</div></div></div>

      <div className="card">
        <div className="fields">
          <label>Search<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, tag, file name or words inside the file" /></label>
          <label>Type<select value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All</option>{DOC_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="row small"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} />Expiring within 90 days</label>
        </div>
        {error && <p className="error">{error}</p>}
        {data?.length === 0 && <p className="muted">No documents found.</p>}
        <ul className="list">
          {data?.map((d) => (
            <li key={d.id}>
              <span>
                <Link href={`/documents/${d.id}`}>{d.title}</Link> <span className="pill">{DOC_LABEL[d.category] ?? d.category}</span>
                {d.versions.length > 1 && <> <span className="pill">v{d.current?.version}</span></>}
                <br /><span className="muted small">{d.current?.fileName} · {d.current ? size(d.current.sizeBytes) : ""} · added {formatDate(d.uploadedAt)}{d.expiryDate ? ` · expires ${formatDate(d.expiryDate)}` : ""}{d.tags.length ? ` · ${d.tags.join(", ")}` : ""}</span>
                {d.contentMatch && <><br /><span className="small">Found in the file: {d.contentMatch}</span></>}
              </span>
              {d.current && <a className="btn" href={`/api/documents/${d.id}/versions/${d.current.version}/file`}>Download</a>}
            </li>
          ))}
        </ul>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Add a document</h2>
        <form className="stack" onSubmit={add}>
          <div className="fields">
            <label>Title<input name="title" required /></label>
            <label>Type<select name="category" defaultValue="other">{DOC_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label>File<input name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.txt,.csv,.md" /></label>
            <label>Expiry date<input name="expiryDate" type="date" /></label>
            <label>Related person<input name="relatedPerson" /></label>
            <label>Tags (comma separated)<input name="tags" placeholder="bank, plot" /></label>
            <label>Description<input name="description" /></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>PDF, images, Word, Excel, text and CSV up to 25 MB. An expiry date creates a reminder.</p>
          {formError && <div className="error" role="alert">{formError}</div>}
          <div><button className="primary" disabled={busy}>{busy ? "Uploading…" : "Add document"}</button></div>
        </form>
      </div>
    </>
  );
}
