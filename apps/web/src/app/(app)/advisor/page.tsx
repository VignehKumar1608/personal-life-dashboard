"use client";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, ApiError, useApi } from "@/lib/api";
import { formatDate, formatMonth, parseRupees, rupees } from "@/lib/format";

interface Row { strategy: string; debtFreeMonth: string | null; months: number; totalInterest: number; interestSaved: number; monthsSaved: number | null; payoffOrder: { debt: string; payoffMonth: string }[]; notPaidOff: string[]; warnings: string[] }
interface Compare { data: { surplus: number; leftOut: { name: string; reason: string }[] }; result: { currentSchedule: Row; strategies: Row[]; notes: string[] } }
interface Rec {
  id: string; question: string | null; title: string; summary: string; status: "DRAFT" | "CONFIRMED" | "DISMISSED"; createdAt: string;
  body: { steps: { action: string; detail: string }[]; assumptions: string[]; risks: string[] };
  toolTrace: { tool: string; input: unknown; output: unknown; error?: string }[];
}

const NAMES: Record<string, string> = { avalanche: "Highest interest first", snowball: "Smallest balance first", cashflow: "Free up monthly payments first", hybrid: "Quick wins, then highest interest" };
const r = (x: number) => rupees(Math.round(x * 100));

export default function AdvisorPage() {
  const status = useApi<{ aiEnabled: boolean; disclaimer: string }>("/advisor/status");
  const recs = useApi<Rec[]>("/advisor/recommendations");
  const [cmp, setCmp] = useState<Compare | null>(null);
  const [cmpError, setCmpError] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const compare = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const extra = parseRupees(String(f.get("extra") ?? "")) ?? 0;
    const lump = parseRupees(String(f.get("lump") ?? ""));
    const lumpMonth = String(f.get("lumpMonth") ?? "");
    if (Number.isNaN(extra) || Number.isNaN(lump)) return setCmpError("Enter amounts like 5,000");
    if (lump && !lumpMonth) return setCmpError("Pick the month the lump sum arrives");
    try {
      setCmp(await api<Compare>("/advisor/compare", { method: "POST", body: { extraMonthly: extra / 100, lumpSums: lump ? [{ month: lumpMonth, amount: lump / 100 }] : [] } }));
      setCmpError(null);
    } catch (err) {
      setCmp(null);
      setCmpError(err instanceof ApiError ? err.message : "Could not compare");
    }
  };

  const ask = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const question = String(new FormData(form).get("question") ?? "");
    setBusy(true);
    try {
      await api("/advisor/ask", { method: "POST", body: { question } });
      form.reset();
      setAskError(null);
      await recs.reload();
    } catch (err) {
      setAskError(err instanceof ApiError ? err.message : "Could not reach the advisor");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (id: string, action: "confirm" | "dismiss") => {
    await api(`/advisor/recommendations/${id}/${action}`, { method: "POST", body: {} });
    await recs.reload();
  };

  const best = cmp ? [...cmp.result.strategies].sort((a, b) => a.totalInterest - b.totalInterest)[0] : null;

  return (
    <>
      <div className="page-head"><div><h1>Debt advisor</h1><div className="muted small">Compare ways to become debt-free. Every figure is calculated by the app, not guessed.</div></div></div>
      <div className="banner info" role="note">{status.data?.disclaimer ?? "AI recommendations are decision-support tools, not professional financial advice."}</div>

      <div className="card">
        <h2>Compare strategies</h2>
        <form className="stack" onSubmit={compare}>
          <div className="fields">
            <MoneyInput name="extra" label="Extra you can pay every month" />
            <MoneyInput name="lump" label="One-time payment (only if confirmed)" />
            <label>Month it arrives<input name="lumpMonth" type="month" /></label>
          </div>
          {cmpError && <div className="error" role="alert">{cmpError}</div>}
          <div><button className="primary">Compare</button></div>
        </form>
        {cmp && best && (
          <div style={{ marginTop: 16 }}>
            <p className="muted small">
              Monthly surplus after costs and payments: <strong>{r(cmp.data.surplus)}</strong>.
            </p>
            {cmp.data.leftOut.length > 0 && <div className="banner warn">Not included in this comparison because data is missing: {cmp.data.leftOut.map((l) => `${l.name} (${l.reason})`).join(", ")}. Dates below are for the included debts only.</div>}
            {cmp.result.notes.map((n, i) => <div key={i} className="banner warn">{n}</div>)}
            <div className="table-wrap">
              <table>
                <thead><tr><th>Plan</th><th>Included debts clear</th><th className="num">Interest</th><th className="num">Saved</th><th>Order cleared</th></tr></thead>
                <tbody>
                  <tr><td>Current schedule only</td><td>{cmp.result.currentSchedule.debtFreeMonth ? formatMonth(cmp.result.currentSchedule.debtFreeMonth) : "—"}</td><td className="num">{r(cmp.result.currentSchedule.totalInterest)}</td><td className="num">—</td><td className="muted small">{cmp.result.currentSchedule.payoffOrder.map((p) => p.debt).join(" → ")}</td></tr>
                  {cmp.result.strategies.map((s) => (
                    <tr key={s.strategy}>
                      <td>{NAMES[s.strategy] ?? s.strategy}{s.strategy === best.strategy && <> <span className="pill good">Least interest</span></>}</td>
                      <td>{s.debtFreeMonth ? formatMonth(s.debtFreeMonth) : "Not within 40 years"}{s.monthsSaved ? <span className="muted small"> ({s.monthsSaved} months sooner)</span> : null}</td>
                      <td className="num">{r(s.totalInterest)}</td>
                      <td className="num">{r(s.interestSaved)}</td>
                      <td className="muted small">{s.payoffOrder.map((p) => p.debt).join(" → ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Fastest to be debt-free is not always cheapest. Prepayment charges are included; floating rates are assumed to stay as entered.</p>
          </div>
        )}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Ask the advisor</h2>
        {status.data && !status.data.aiEnabled ? (
          <p className="muted">The AI advisor needs a model: set <code>LLM_BASE_URL</code> and <code>LLM_MODEL</code> in the server settings. The comparison above works without it.</p>
        ) : (
          <form className="stack" onSubmit={ask}>
            <label>Your question<textarea name="question" rows={3} required minLength={3} placeholder="Which debt should I close first? What if I put my bonus toward a loan?" /></label>
            <p className="muted small" style={{ margin: 0 }}>Your debts and monthly figures are sent to the AI. Account numbers, lender names, notes and documents are not. Health data is never sent.</p>
            {askError && <div className="error" role="alert">{askError}</div>}
            <div><button className="primary" disabled={busy}>{busy ? "Working it out…" : "Ask"}</button></div>
          </form>
        )}
      </div>

      <div style={{ marginTop: 16 }}>
        {recs.data?.map((x) => (
          <div className="card" key={x.id} style={{ marginBottom: 16 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>{x.title}</h2>
              <span className={`pill ${x.status === "CONFIRMED" ? "good" : x.status === "DRAFT" ? "warn" : ""}`}>{x.status === "DRAFT" ? "Draft: needs your decision" : x.status.toLowerCase()}</span>
            </div>
            <div className="muted small">{x.question} · {formatDate(x.createdAt.slice(0, 10))}</div>
            <p>{x.summary}</p>
            <ol>{x.body.steps.map((s, i) => <li key={i}><strong>{s.action}</strong><br /><span className="muted">{s.detail}</span></li>)}</ol>
            {x.body.assumptions.length > 0 && <><div className="small"><strong>Assumptions</strong></div><ul className="small">{x.body.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
            {x.body.risks.length > 0 && <><div className="small"><strong>Risks</strong></div><ul className="small">{x.body.risks.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
            <details className="small"><summary>Where the numbers came from</summary>
              {x.toolTrace.map((t, i) => <div key={i} style={{ marginTop: 8 }}><strong>{t.tool}</strong>{t.error ? <span className="error"> {t.error}</span> : null}<pre style={{ whiteSpace: "pre-wrap", overflowX: "auto", margin: "4px 0" }}>{JSON.stringify(t.output, null, 1)}</pre></div>)}
            </details>
            {x.status === "DRAFT" && (
              <div className="row" style={{ marginTop: 12 }}>
                <button className="primary" onClick={() => decide(x.id, "confirm")}>I will follow this</button>
                <button onClick={() => decide(x.id, "dismiss")}>Dismiss</button>
                <span className="muted small">Confirming only records your decision. Nothing in your debts changes by itself.</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
