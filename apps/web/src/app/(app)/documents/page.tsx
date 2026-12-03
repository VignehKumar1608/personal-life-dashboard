"use client";
import Link from "next/link";
import { useState } from "react";
import { ApiError, upload, useApi } from "@/lib/api";
import { DOC_CATEGORIES, DOC_LABEL, size, type Doc } from "@/lib/documents";
import { Icon } from "@/components/Icon";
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

      <div className="doc-filters">
        <input className="doc-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, tag, file name or words inside the file" aria-label="Search" />
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Type"><option value="">All types</option>{DOC_CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} />Expiring within 90 days</label>
      </div>
      {error && <p className="error">{error}</p>}
      {data?.length === 0 && <div className="card"><p className="muted" style={{ margin: 0 }}>No documents found.</p></div>}
      <div className="debt-grid doc-grid">
        {data?.map((d) => (
          <div key={d.id} className="debt-card doc-card">
            <div className="row-between">
              <span className="chip-ic cool"><Icon name="documents" size={18} /></span>
              <span className="pill">{DOC_LABEL[d.category] ?? d.category}{d.versions.length > 1 ? ` · v${d.current?.version}` : ""}</span>
            </div>
            <h3><Link href={`/documents/${d.id}`}>{d.title}</Link></h3>
            <div className="small dc-sub">{d.current?.fileName} · {d.current ? size(d.current.sizeBytes) : ""}</div>
            <div className="small dc-sub">Added {formatDate(d.uploadedAt)}{d.expiryDate ? ` · expires ${formatDate(d.expiryDate)}` : ""}</div>
            {d.tags.length > 0 && <div className="doc-tags">{d.tags.map((t) => <span key={t} className="pill">{t}</span>)}</div>}
            {d.contentMatch && <div className="small">Found in the file: {d.contentMatch}</div>}
            {d.current && <a className="btn btn-ghost doc-dl" href={`/api/documents/${d.id}/versions/${d.current.version}/file`}>Download</a>}
          </div>
        ))}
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
