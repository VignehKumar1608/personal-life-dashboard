"use client";
import Link from "next/link";
import { CashChart, type ProjMonth } from "@/components/CashChart";
import { api, useApi } from "@/lib/api";
import { CATEGORY_LABELS, formatDate, formatMonth, rupees, rupeesShort } from "@/lib/format";

interface Summary {
  asOf: string;
  finance: {
    totalDebt: number; byCategory: Record<string, number>; monthlyDebtPayments: number; monthlyIncome: number;
    monthlyFixedExpenses: number; monthlySavings: number; estimatedMonthlySurplus: number;
    highInterest: { id: string; name: string; annualRatePct: number; outstanding: number }[];
    missingData: { id: string; name: string; missing: "rate" | "payment" }[]; debtFreeMonth: string | null; debtFreeNote: string | null;
  };
  projection: { firstDeficitMonth: string | null; firstNegativeCashMonth: string | null; lowestCash: { month: string; cash: number } | null; unconfirmedItemsExcluded: number; months: ProjMonth[] };
  upcoming: { occurrenceId: string; title: string; category: string; dueDate: string; priority: number }[];
  pendingPayments: { id: string; debtName: string; amount: number; dueDate: string | null; status: string }[];
  construction: null | {
    id: string; name: string; totals: { budget: number; paid: number; committed: number; used: number; remaining: number };
    estimate: { estimatedFinalCost: number; fundingGap: number | null }; currentStage: { name: string; completionPct: number } | null;
    projectedCompletion: string | null; delayDays: number | null; alerts: { severity: string; message: string }[]; alertCount: number;
    nextPayments: { id: string; name: string; amount: number; dueDate: string }[];
  };
  career: { activeApplications: number; nextSteps: { id: string; company: string; nextStep: string | null; date: string }[]; certificationsExpiring: { id: string; name: string; expiresOn: string; expired: boolean }[] };
  health: { upcomingAppointments: { id: string; title: string; date: string; time: string | null }[]; refillsSoon: { id: string; name: string; refillDate: string }[] };
  savings: { totalValue: number; gain: number; staleCount: number; goals: { id: string; name: string; progressPct: number; status: string }[] };
  tasks: { open: number; overdue: number; next: { id: string; title: string; dueDate: string | null; overdue: boolean }[] };
  renewals: { id: string; name: string; category: string; renewalDate: string; premiumAmount: number | null }[];
}

export default function HomePage() {
  const { data: s, error, loading, reload } = useApi<Summary>("/dashboard/summary");
  if (loading && !s) return <p className="muted">Loading…</p>;
  if (error || !s) return <p className="error">{error ?? "Could not load the dashboard"}</p>;
  const f = s.finance;
  const p = s.projection;
  const categories = Object.entries(f.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...categories.map(([, v]) => v));

  const complete = async (id: string) => {
    await api(`/occurrences/${id}/complete`, { method: "POST" });
    await reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <div className="muted small">As of {formatDate(s.asOf)}</div>
        </div>
        <a className="btn" href="/api/reports/finance.xlsx" download>Download Excel report</a>
      </div>

      {p.firstNegativeCashMonth ? (
        <div className="banner bad" role="status">
          <strong>Cash runs out in {formatMonth(p.firstNegativeCashMonth)}.</strong> Lowest point {rupees(p.lowestCash!.cash)} in {formatMonth(p.lowestCash!.month)}.
        </div>
      ) : p.firstDeficitMonth ? (
        <div className="banner warn" role="status">
          <strong>Spending exceeds income from {formatMonth(p.firstDeficitMonth)}.</strong> Savings cover it for now; lowest cash {rupees(p.lowestCash?.cash)} in {formatMonth(p.lowestCash?.month)}.
        </div>
      ) : null}

      <div className="grid cols-4">
        <div className="card stat">
          <div className="label">Total debt</div>
          <div className="value">{rupeesShort(f.totalDebt)}</div>
          <div className="sub">{f.debtFreeMonth ? `Debt-free ${formatMonth(f.debtFreeMonth)} at current payments` : "No debt-free date yet"}</div>
        </div>
        <div className="card stat">
          <div className="label">Debt payments / month</div>
          <div className="value">{rupees(f.monthlyDebtPayments)}</div>
          <div className="sub">Your share only</div>
        </div>
        <div className="card stat">
          <div className="label">Income / month</div>
          <div className="value">{rupees(f.monthlyIncome)}</div>
          <div className="sub">Fixed costs {rupees(f.monthlyFixedExpenses)}</div>
        </div>
        <div className="card stat">
          <div className="label">Left each month</div>
          <div className={`value ${f.estimatedMonthlySurplus < 0 ? "bad" : "good"}`}>{rupees(f.estimatedMonthlySurplus)}</div>
          <div className="sub">After costs, savings and debt</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Cash over the next 24 months</h2>
        <CashChart months={p.months} />
        {p.unconfirmedItemsExcluded > 0 && (
          <p className="muted small" style={{ marginBottom: 0 }}>{p.unconfirmedItemsExcluded} unconfirmed item(s), such as an expected bonus, are left out until you confirm them.</p>
        )}
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Coming up (30 days)</h2>
          {s.pendingPayments.length === 0 && s.upcoming.length === 0 && <p className="muted">Nothing due.</p>}
          <ul className="list">
            {s.pendingPayments.map((x) => (
              <li key={x.id}>
                <span>{x.debtName} <span className={`pill ${x.status === "OVERDUE" ? "bad" : "warn"}`}>{x.status === "OVERDUE" ? "Overdue" : "Pending"}</span></span>
                <span className="num">{rupees(x.amount)} · {formatDate(x.dueDate)}</span>
              </li>
            ))}
            {s.upcoming.map((u) => (
              <li key={u.occurrenceId}>
                <span>{u.title}<br /><span className="muted small">{formatDate(u.dueDate)}</span></span>
                <button onClick={() => complete(u.occurrenceId)}>Done</button>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <h2>Renewals (90 days)</h2>
          {s.renewals.length === 0 ? <p className="muted">No renewals due.</p> : (
            <ul className="list">
              {s.renewals.map((r) => (
                <li key={r.id}>
                  <span><Link href="/insurance">{r.name}</Link> <span className="pill">{CATEGORY_LABELS[r.category] ?? r.category}</span></span>
                  <span className="num">{rupees(r.premiumAmount)} · {formatDate(r.renewalDate)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Debt by type</h2>
          {categories.length === 0 ? <p className="muted">No debts yet. <Link href="/debts">Add one</Link>.</p> : categories.map(([k, v]) => (
            <div key={k} style={{ marginBottom: 10 }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span>{CATEGORY_LABELS[k] ?? k}</span><span className="num">{rupeesShort(v)}</span>
              </div>
              <div style={{ height: 8, background: "var(--surface-2)", borderRadius: 4 }}>
                <div style={{ width: `${(v / maxCat) * 100}%`, height: "100%", background: "var(--accent)", borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <h2>Needs attention</h2>
          {f.highInterest.length === 0 && f.missingData.length === 0 && <p className="muted">Nothing flagged.</p>}
          <ul className="list">
            {f.highInterest.map((d) => (
              <li key={d.id}>
                <span><Link href={`/debts/${d.id}`}>{d.name}</Link> <span className="pill bad">{d.annualRatePct}% p.a.</span></span>
                <span className="num">{rupeesShort(d.outstanding)}</span>
              </li>
            ))}
            {f.missingData.map((d) => (
              <li key={d.id}>
                <span><Link href={`/debts/${d.id}`}>{d.name}</Link></span>
                <span className="pill warn">{d.missing === "rate" ? "Add interest rate" : "Add monthly payment"}</span>
              </li>
            ))}
          </ul>
          {f.debtFreeNote && <p className="muted small" style={{ marginBottom: 0 }}>{f.debtFreeNote}</p>}
        </div>
      </div>

      <p className="disclaimer">Figures are calculated from what you have entered. Projections are estimates, not financial advice.</p>
      {s.construction && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Home construction</h2>
            <Link href="/construction">Open</Link>
          </div>
          <p className="muted small">
            {s.construction.name} · paid {rupeesShort(s.construction.totals.paid)} of {rupeesShort(s.construction.totals.budget)} budget
            {s.construction.currentStage ? ` · ${s.construction.currentStage.name} ${s.construction.currentStage.completionPct}%` : ""}
            {s.construction.projectedCompletion ? ` · finish ${formatDate(s.construction.projectedCompletion)}${s.construction.delayDays && s.construction.delayDays > 0 ? ` (${s.construction.delayDays} days late)` : ""}` : ""}
          </p>
          {s.construction.alerts.map((a, i) => <div key={i} className={`banner ${a.severity === "high" ? "bad" : "warn"}`}>{a.message}</div>)}
          {s.construction.nextPayments.length > 0 && (
            <ul className="list">
              {s.construction.nextPayments.map((m) => <li key={m.id}><span>{m.name}<br /><span className="muted small">Due {formatDate(m.dueDate)}</span></span><span className="num">{rupees(m.amount)}</span></li>)}
            </ul>
          )}
        </div>
      )}
      {s.tasks.open > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Tasks</h2>
            <Link href="/tasks">{s.tasks.open} open{s.tasks.overdue > 0 ? `, ${s.tasks.overdue} overdue` : ""}</Link>
          </div>
          <ul className="list">
            {s.tasks.next.map((t) => <li key={t.id}><span>{t.title}</span><span className={`small ${t.overdue ? "bad" : "muted"}`}>{t.dueDate ? formatDate(t.dueDate) : "No date"}</span></li>)}
          </ul>
        </div>
      )}
      {(s.career.nextSteps.length > 0 || s.career.certificationsExpiring.length > 0) && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Career</h2>
            <Link href="/career">{s.career.activeApplications} application{s.career.activeApplications === 1 ? "" : "s"} open</Link>
          </div>
          <ul className="list">
            {s.career.nextSteps.map((a) => <li key={a.id}><span>{a.nextStep || "Next step"}: {a.company}</span><span className="muted small">{formatDate(a.date)}</span></li>)}
            {s.career.certificationsExpiring.map((c) => <li key={c.id}><span>{c.name} {c.expired ? "expired" : "expires"}</span><span className={`small ${c.expired ? "bad" : "muted"}`}>{formatDate(c.expiresOn)}</span></li>)}
          </ul>
        </div>
      )}
      {(s.health.upcomingAppointments.length > 0 || s.health.refillsSoon.length > 0) && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Health</h2>
            <Link href="/health">Open</Link>
          </div>
          <ul className="list">
            {s.health.upcomingAppointments.map((a) => <li key={a.id}><span>{a.title}</span><span className="muted small">{formatDate(a.date)}{a.time ? ` ${a.time}` : ""}</span></li>)}
            {s.health.refillsSoon.map((m) => <li key={m.id}><span>Refill {m.name}</span><span className="muted small">{formatDate(m.refillDate)}</span></li>)}
          </ul>
        </div>
      )}
      {(s.savings.totalValue > 0 || s.savings.goals.length > 0) && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>Savings and investments</h2>
            <Link href="/savings">{rupeesShort(s.savings.totalValue)} held</Link>
          </div>
          {s.savings.staleCount > 0 && <p className="muted small">{s.savings.staleCount} value{s.savings.staleCount === 1 ? " is" : "s are"} out of date.</p>}
          {s.savings.goals.map((g) => (
            <div key={g.id} style={{ marginTop: 8 }}>
              <div className="row" style={{ justifyContent: "space-between" }}><span>{g.name}</span><span className="muted small">{g.progressPct}%</span></div>
              <div style={{ height: 8, background: "var(--surface-2)", borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${g.progressPct}%`, height: "100%", background: g.status === "behind" ? "var(--warn)" : "var(--accent)" }} /></div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
