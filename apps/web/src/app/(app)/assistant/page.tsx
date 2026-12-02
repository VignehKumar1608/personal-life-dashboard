"use client";
import { useState } from "react";
import { api, ApiError, useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";

interface Exchange { id: string; question: string; answer: string; caveats: string[]; toolTrace: { tool: string; error?: string }[]; createdAt: string }

const EXAMPLES = ["What is due in the next two weeks?", "How much do I owe in total and what is the monthly payment?", "Which insurance policies renew this quarter?", "How is the home construction budget doing?"];

export default function AssistantPage() {
  const status = useApi<{ aiEnabled: boolean }>("/assistant/status");
  const history = useApi<Exchange[]>("/assistant/history");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/assistant/ask", { method: "POST", body: { question } });
      setQuestion("");
      setError(null);
      await history.reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach the assistant");
    } finally {
      setBusy(false);
    }
  };
  const del = async (id: string) => { await api(`/assistant/history/${id}`, { method: "DELETE" }); await history.reload(); };

  return (
    <>
      <div className="page-head"><div><h1>Assistant</h1><div className="muted small">Ask about your debts, payments, savings, insurance, construction and tasks. It only reads; it cannot change anything.</div></div></div>
      <div className="banner info" role="note">Health records, documents and notes are kept out of the assistant on purpose. Account and policy numbers, lender names and nominees are never sent. For repayment plans use the Advisor page, which does the calculations.</div>
      {status.data && !status.data.aiEnabled && <div className="banner warn" role="status">The assistant is off. Set LLM_BASE_URL and LLM_MODEL (an open model server) in the server settings to turn it on.</div>}
      {error && <div className="error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="card">
        <form className="stack" onSubmit={ask}>
          <label>Your question<textarea name="question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} required minLength={3} maxLength={1000} disabled={busy} /></label>
          <div className="row" style={{ flexWrap: "wrap" }}>
            {EXAMPLES.map((x) => <button key={x} type="button" className="small" style={{ whiteSpace: "normal", textAlign: "left" }} onClick={() => setQuestion(x)}>{x}</button>)}
          </div>
          <div><button className="primary" disabled={busy || status.data?.aiEnabled === false}>{busy ? "Looking it up…" : "Ask"}</button></div>
        </form>
      </div>
      {history.data?.map((x) => (
        <div key={x.id} className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}><strong>{x.question}</strong><span className="muted small">{formatDate(x.createdAt)}</span></div>
          <p style={{ whiteSpace: "pre-wrap" }}>{x.answer}</p>
          {x.caveats.length > 0 && <ul className="muted small">{x.caveats.map((c) => <li key={c}>{c}</li>)}</ul>}
          <details><summary className="muted small">What it looked up</summary><p className="small">{x.toolTrace.map((t) => t.tool + (t.error ? " (failed)" : "")).join(", ") || "Nothing"}</p></details>
          <button className="link small" onClick={() => del(x.id)}>Delete</button>
        </div>
      ))}
    </>
  );
}
