"use client";
import { useState } from "react";
import { api, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { parseTags, type Note, type NoteRow } from "@/lib/knowledge";

export default function KnowledgePage() {
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (tag) params.set("tag", tag);
  const notes = useApi<NoteRow[]>(`/knowledge${params.size ? `?${params}` : ""}`);
  const tags = useApi<{ tag: string; count: number }[]>("/knowledge/tags");
  const refresh = async () => { await Promise.all([notes.reload(), tags.reload()]); };

  const open = async (id: string) => { setError(null); try { setEditing(await api<Note>(`/knowledge/${id}`)); } catch (e) { setError(e instanceof Error ? e.message : "Could not open"); } };
  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { title: String(f.get("title")), body: String(f.get("body")), tags: parseTags(String(f.get("tags"))), pinned: f.get("pinned") === "on", locked: f.get("locked") === "on" };
    try {
      if (editing === "new") await api("/knowledge", { method: "POST", body });
      else if (editing) await api(`/knowledge/${editing.id}`, { method: "PATCH", body });
      setEditing(null);
      setError(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };
  const del = async (id: string) => { await api(`/knowledge/${id}`, { method: "DELETE" }); setEditing(null); await refresh(); };
  const cur = editing && editing !== "new" ? editing : null;

  return (
    <>
      <div className="page-head">
        <div><h1>Knowledge</h1><div className="muted small">Notes you want to find again. Mark a note private to keep its text encrypted.</div></div>
        <button className="primary" onClick={() => { setError(null); setEditing("new"); }}>New note</button>
      </div>
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      {editing && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>{cur ? "Edit note" : "New note"}</h2>
          <form className="stack" onSubmit={save} key={cur?.id ?? "new"}>
            <label>Title<input name="title" defaultValue={cur?.title} required /></label>
            <label>Text<textarea name="body" rows={8} defaultValue={cur?.body} /></label>
            <label>Tags, separated by commas<input name="tags" defaultValue={cur?.tags.join(", ")} /></label>
            <div className="row">
              <label className="row"><input name="pinned" type="checkbox" defaultChecked={cur?.pinned} /> Pin to top</label>
              <label className="row"><input name="locked" type="checkbox" defaultChecked={cur?.locked} /> Private: encrypt the text and leave it out of search</label>
            </div>
            <div className="row">
              <button className="primary">Save</button>
              <button type="button" onClick={() => setEditing(null)}>Cancel</button>
              {cur && <button type="button" className="link small" onClick={() => del(cur.id)}>Delete</button>}
            </div>
          </form>
        </div>
      )}
      <div className="row" style={{ marginBottom: 12 }}>
        <input type="search" aria-label="Search notes" placeholder="Search titles, text and tags" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
        {tag && <button onClick={() => setTag("")}>Tag: {tag} ✕</button>}
      </div>
      {tags.data && tags.data.length > 0 && (
        <div className="row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
          {tags.data.map((t) => <button key={t.tag} className={tag === t.tag ? "primary small" : "small"} onClick={() => setTag(tag === t.tag ? "" : t.tag)}>{t.tag} ({t.count})</button>)}
        </div>
      )}
      <div className="card">
        {notes.data?.length === 0 && <p className="muted">{q || tag ? "No notes match." : "No notes yet."}</p>}
        <ul className="list">
          {notes.data?.map((n) => (
            <li key={n.id}>
              <span>
                <button className="link" onClick={() => open(n.id)}><strong>{n.title}</strong></button>
                {n.pinned && <> <span className="pill">Pinned</span></>}{n.locked && <> <span className="pill">Private</span></>}
                {n.snippet && <><br /><span className="muted small">{n.snippet}</span></>}
                {n.tags.length > 0 && <><br /><span className="muted small">{n.tags.map((t) => `#${t}`).join(" ")}</span></>}
              </span>
              <span className="muted small">{formatDate(n.updatedAt)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
