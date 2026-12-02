"use client";
import { useState } from "react";
import { MoneyInput } from "@/components/MoneyInput";
import { api, useApi } from "@/lib/api";
import { readForm } from "@/lib/forms";
import { CATEGORY_LABELS, formatDate, rupees, rupeesShort } from "@/lib/format";

interface Policy {
  id: string; name: string; provider: string; category: string; policyNumberMasked: string | null; hasNominee: boolean;
  insuredMembers: string[]; coverAmount: number | null; premiumAmount: number | null; premiumFrequency: string | null;
  renewalDate: string | null; reminderOffsets: number[]; coverageNote: string | null; customerCare: string | null;
}

const CATS = ["HEALTH", "TERM_LIFE", "VEHICLE", "HOME", "PERSONAL_ACCIDENT", "OTHER"];

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const today = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T00:00:00Z");
  return Math.round((new Date(iso.slice(0, 10) + "T00:00:00Z").getTime() - today.getTime()) / 86_400_000);
}

function offsetsText(o: number[]) {
  return o.map((d) => (d > 0 ? `${d}d before` : d === 0 ? "on the day" : `${-d}d after`)).join(", ");
}

export default function InsurancePage() {
  const { data, error, reload } = useApi<Policy[]>("/policies");
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, { policyNumber: string | null; nominee: string | null }>>({});

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { body, errors } = readForm(form, {
      money: ["coverAmount", "premiumAmount"],
      text: ["name", "provider", "category", "policyNumber", "policyholder", "premiumFrequency", "renewalDate", "nominee", "customerCare"],
    });
    const members = String(new FormData(form).get("insuredMembers") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (members.length) body.insuredMembers = members;
    const offsets = String(new FormData(form).get("reminderOffsets") ?? "").trim();
    if (offsets) {
      const list = offsets.split(",").map((s) => Number(s.trim()));
      if (list.some(Number.isNaN)) errors.push("Reminder days: numbers separated by commas, e.g. 90, 30, 7, 1, 0, -3");
      else body.reminderOffsets = list;
    }
    if (errors.length) return setFormError(errors.join(". "));
    try {
      await api("/policies", { method: "POST", body });
      form.reset();
      setAdding(false);
      setFormError(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  };

  const [paying, setPaying] = useState<string | null>(null);
  const markPaid = async (p: Policy, nextRenewalDate: string) => {
    if (!p.renewalDate) return;
    await api(`/policies/${p.id}/premiums`, {
      method: "POST",
      body: {
        dueDate: p.renewalDate.slice(0, 10), paidDate: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
        amount: p.premiumAmount ?? 0, status: "PAID", ...(nextRenewalDate ? { nextRenewalDate } : {}),
      },
    });
    setPaying(null);
    await reload();
  };
  const nextYear = (iso: string) => `${Number(iso.slice(0, 4)) + 1}${iso.slice(4, 10)}`;

  return (
    <>
      <div className="page-head">
        <div><h1>Insurance</h1><div className="muted small">Policy numbers and nominee details are stored encrypted.</div></div>
        <button className="primary" onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add policy"}</button>
      </div>

      {adding && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>New policy</h2>
          <form className="stack" onSubmit={submit}>
            <div className="fields">
              <label>Policy name<input name="name" required /></label>
              <label>Insurer<input name="provider" required /></label>
              <label>Type<select name="category">{CATS.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select></label>
              <label>Policy number<input name="policyNumber" autoComplete="off" /></label>
              <label>Policyholder<input name="policyholder" /></label>
              <label>Insured members (comma separated)<input name="insuredMembers" /></label>
              <MoneyInput name="coverAmount" label="Cover / sum insured" />
              <MoneyInput name="premiumAmount" label="Premium" />
              <label>Premium frequency<select name="premiumFrequency"><option value="yearly">Yearly</option><option value="half_yearly">Half-yearly</option><option value="quarterly">Quarterly</option><option value="monthly">Monthly</option><option value="single">Single</option></select></label>
              <label>Renewal date<input name="renewalDate" type="date" /></label>
              <label>Nominee<input name="nominee" autoComplete="off" /></label>
              <label>Customer care<input name="customerCare" /></label>
              <label>Remind me (days before; negative = after)<input name="reminderOffsets" placeholder="90, 30, 7, 1, 0, -3" /></label>
            </div>
            {formError && <div className="error" role="alert">{formError}</div>}
            <div><button className="primary">Save policy</button></div>
          </form>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {data && data.length === 0 && !adding && <div className="card"><p className="muted" style={{ margin: 0 }}>No policies recorded yet.</p></div>}
      <div className="grid cols-2">
        {data?.map((p) => {
          const days = daysUntil(p.renewalDate);
          const secret = revealed[p.id];
          return (
            <div className="card" key={p.id}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <h2 style={{ marginBottom: 2 }}>{p.name}</h2>
                  <div className="muted small">{p.provider} · {CATEGORY_LABELS[p.category]}</div>
                </div>
                {days !== null && (
                  <span className={`pill ${days < 0 ? "bad" : days <= 30 ? "warn" : ""}`}>
                    {days < 0 ? `Renewal ${-days}d overdue` : days === 0 ? "Renews today" : `Renews in ${days}d`}
                  </span>
                )}
              </div>
              <ul className="list" style={{ marginTop: 8 }}>
                <li><span className="muted">Cover</span><span className="num">{rupeesShort(p.coverAmount)}</span></li>
                <li><span className="muted">Premium</span><span className="num">{rupees(p.premiumAmount)}{p.premiumFrequency ? ` ${p.premiumFrequency.replace("_", "-")}` : ""}</span></li>
                <li><span className="muted">Renewal</span><span>{formatDate(p.renewalDate)}</span></li>
                {p.insuredMembers.length > 0 && <li><span className="muted">Covers</span><span>{p.insuredMembers.join(", ")}</span></li>}
                <li><span className="muted">Policy no.</span><span>{secret?.policyNumber ?? p.policyNumberMasked ?? "—"}</span></li>
                {p.hasNominee && <li><span className="muted">Nominee</span><span>{secret ? secret.nominee : "Hidden"}</span></li>}
                {p.customerCare && <li><span className="muted">Customer care</span><span>{p.customerCare}</span></li>}
                <li><span className="muted">Reminders</span><span className="small">{offsetsText(p.reminderOffsets)}</span></li>
              </ul>
              <div className="row" style={{ marginTop: 10 }}>
                {(p.policyNumberMasked || p.hasNominee) && !secret && (
                  <button onClick={async () => setRevealed({ ...revealed, [p.id]: await api(`/policies/${p.id}/sensitive`) })}>Show details</button>
                )}
                {p.renewalDate && paying !== p.id && <button onClick={() => setPaying(p.id)}>Mark renewal paid</button>}
              </div>
              {p.renewalDate && paying === p.id && (
                <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); void markPaid(p, String(new FormData(e.currentTarget).get("next") ?? "")); }}>
                  <label style={{ flex: 1 }}>Next renewal date<input name="next" type="date" defaultValue={nextYear(p.renewalDate)} /></label>
                  <button className="primary" style={{ alignSelf: "flex-end" }}>Save</button>
                  <button type="button" style={{ alignSelf: "flex-end" }} onClick={() => setPaying(null)}>Cancel</button>
                </form>
              )}
              {p.coverageNote && <p className="muted small" style={{ marginBottom: 0 }}>{p.coverageNote}</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}
