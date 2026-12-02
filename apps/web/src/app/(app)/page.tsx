"use client";
import Link from "next/link";
import { CashChart, type ProjMonth } from "@/components/CashChart";
import { BarsMini, Donut, Ring, Sparkline } from "@/components/charts";
import { Icon, type IconName } from "@/components/Icon";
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
  const cash = p.months.map((m) => m.cashEnd);
  const bars = p.months.slice(0, 12).map((m) => ({ label: formatMonth(m.month).slice(0, 3), value: m.surplus }));
  const slices = categories.map(([k, v]) => ({ label: CATEGORY_LABELS[k] ?? k, value: v }));
  const left = f.estimatedMonthlySurplus;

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
        <a className="btn" href="/api/reports/finance.xlsx" download><Icon name="download" size={16} />Excel report</a>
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
        <Hero tone="hot" icon="debt" label="Total debt" value={rupeesShort(f.totalDebt)} sub={f.debtFreeMonth ? `Debt-free ${formatMonth(f.debtFreeMonth)} at current payments` : "No debt-free date yet"} spark={[]} />
        <Hero tone="cool" icon="wallet" label="Debt payments / month" value={rupees(f.monthlyDebtPayments)} sub="Your share only" spark={p.months.slice(0, 12).map((m) => m.commitments)} />
        <Hero tone="teal" icon="trendUp" label="Income / month" value={rupees(f.monthlyIncome)} sub={`Fixed costs ${rupees(f.monthlyFixedExpenses)}`} spark={[]} />
        <Hero tone={left < 0 ? "bad" : "gold"} icon={left < 0 ? "trendDown" : "savings"} label="Left each month" value={rupees(left)} sub="After costs, savings and debt" spark={bars.map((b) => b.value)} />
      </div>

      <div className="cols-main" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic cool"><Icon name="trendUp" size={18} /></span>Cash over the next 24 months</h2></div>
          <CashChart months={p.months} />
          {p.unconfirmedItemsExcluded > 0 && (
            <p className="muted small" style={{ marginBottom: 0 }}>{p.unconfirmedItemsExcluded} unconfirmed item(s), such as an expected bonus, are left out until you confirm them.</p>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic hot"><Icon name="debt" size={18} /></span>Debt by type</h2><Link href="/debts">All debts</Link></div>
          {slices.length === 0 ? <p className="muted">No debts yet. <Link href="/debts">Add one</Link>.</p> : <Donut slices={slices} centre={rupeesShort(f.totalDebt)} caption="Total debt" />}
        </div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic teal"><Icon name="reminders" size={18} /></span>Coming up (30 days)</h2></div>
          {s.pendingPayments.length === 0 && s.upcoming.length === 0 && <p className="muted">Nothing due.</p>}
          <ul className="act">
            {s.pendingPayments.map((x) => (
              <li key={x.id}>
                <span className={`chip-ic ${x.status === "OVERDUE" ? "bad" : "gold"}`}><Icon name={x.status === "OVERDUE" ? "alert" : "debt"} size={18} /></span>
                <div className="grow"><div className="t">{x.debtName}</div><div className="d">{x.status === "OVERDUE" ? "Overdue" : "Pending"} · {formatDate(x.dueDate)}</div></div>
                <span className="amt">{rupees(x.amount)}</span>
              </li>
            ))}
            {s.upcoming.map((u) => (
              <li key={u.occurrenceId}>
                <span className="chip-ic cool"><Icon name="calendar" size={18} /></span>
                <div className="grow"><div className="t">{u.title}</div><div className="d">{formatDate(u.dueDate)}</div></div>
                <button onClick={() => complete(u.occurrenceId)}><Icon name="check" size={15} />Done</button>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic gold"><Icon name="trendUp" size={18} /></span>Monthly surplus</h2><span className="muted small">Next 12 months</span></div>
          <BarsMini items={bars} />
        </div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic cool"><Icon name="insurance" size={18} /></span>Renewals (90 days)</h2><Link href="/insurance">Insurance</Link></div>
          {s.renewals.length === 0 ? <p className="muted">No renewals due.</p> : (
            <ul className="act">
              {s.renewals.map((r) => (
                <li key={r.id}>
                  <span className="chip-ic cool"><Icon name="insurance" size={18} /></span>
                  <div className="grow"><div className="t">{r.name}</div><div className="d">{CATEGORY_LABELS[r.category] ?? r.category} · {formatDate(r.renewalDate)}</div></div>
                  <span className="amt">{rupees(r.premiumAmount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2><span className="chip-ic bad"><Icon name="alert" size={18} /></span>Needs attention</h2></div>
          {f.highInterest.length === 0 && f.missingData.length === 0 && <p className="muted">Nothing flagged.</p>}
          <ul className="act">
            {f.highInterest.map((d) => (
              <li key={d.id}>
                <span className="chip-ic bad"><Icon name="percent" size={18} /></span>
                <div className="grow"><div className="t"><Link href={`/debts/${d.id}`}>{d.name}</Link></div><div className="d">{d.annualRatePct}% a year</div></div>
                <span className="amt">{rupeesShort(d.outstanding)}</span>
              </li>
            ))}
            {f.missingData.map((d) => (
              <li key={d.id}>
                <span className="chip-ic gold"><Icon name="alert" size={18} /></span>
                <div className="grow"><div className="t"><Link href={`/debts/${d.id}`}>{d.name}</Link></div></div>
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
            <h2 className="title-row" style={{ margin: 0 }}><span className="chip-ic gold"><Icon name="construction" size={18} /></span>Home construction</h2>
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
            <h2 className="title-row" style={{ margin: 0 }}><span className="chip-ic cool"><Icon name="tasks" size={18} /></span>Tasks</h2>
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
            <h2 className="title-row" style={{ margin: 0 }}><span className="chip-ic teal"><Icon name="career" size={18} /></span>Career</h2>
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
            <h2 className="title-row" style={{ margin: 0 }}><span className="chip-ic hot"><Icon name="health" size={18} /></span>Health</h2>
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
            <h2 className="title-row" style={{ margin: 0 }}><span className="chip-ic teal"><Icon name="savings" size={18} /></span>Savings and investments</h2>
            <Link href="/savings">{rupeesShort(s.savings.totalValue)} held</Link>
          </div>
          {s.savings.staleCount > 0 && <p className="muted small">{s.savings.staleCount} value{s.savings.staleCount === 1 ? " is" : "s are"} out of date.</p>}
          {s.savings.goals.map((g) => (
            <div key={g.id} className="row" style={{ marginTop: 12, gap: 12, flexWrap: "nowrap" }}>
              <Ring pct={g.progressPct} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ justifyContent: "space-between" }}><span>{g.name}</span>{g.status === "behind" && <span className="pill warn">Behind</span>}</div>
                <div className={`progress ${g.status === "behind" ? "warn" : ""}`} style={{ marginTop: 6 }}><div style={{ width: `${g.progressPct}%` }} /></div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const TONES = { hot: "hot", cool: "cool", teal: "teal", gold: "gold", bad: "bad" } as const;

function Hero({ tone, icon, label, value, sub, spark }: { tone: keyof typeof TONES; icon: IconName; label: string; value: string; sub: string; spark: number[] }) {
  return (
    <div className={`hero ${tone}`}>
      <div className="h-top"><span>{label}</span><span className="h-ic"><Icon name={icon} size={17} /></span></div>
      <div className="h-val">{value}</div>
      <div className="h-sub">{sub}</div>
      {spark.length > 1 ? <Sparkline values={spark} /> : <div className="h-deco" aria-hidden="true" />}
    </div>
  );
}
