"use client";
import Link from "next/link";
import { CashChart, type ProjMonth } from "@/components/CashChart";
import { BarsMini, Donut, HalfGauge, Ring } from "@/components/charts";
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
  const gauge = s.construction && s.construction.totals.budget > 0
    ? { title: "Construction budget paid", pct: (s.construction.totals.paid / s.construction.totals.budget) * 100, caption: "of budget paid", empty: "", href: "/construction" }
    : s.savings.goals.length > 0
      ? { title: "Savings goals", pct: s.savings.goals.reduce((a, g) => a + g.progressPct, 0) / s.savings.goals.length, caption: "average progress", empty: "", href: "/savings" }
      : { title: "Progress", pct: null as number | null, caption: "", empty: "No construction budget or savings goal yet.", href: "/savings" };
  const monthsLeft = f.debtFreeMonth ? (() => {
    const [ay, am] = s.asOf.slice(0, 7).split("-").map(Number);
    const [dy, dm] = f.debtFreeMonth!.split("-").map(Number);
    return Math.max(0, (dy! - ay!) * 12 + (dm! - am!));
  })() : null;

  const inc = f.monthlyIncome || 0;
  const pct = (n: number) => (inc > 0 ? Math.max(0, Math.min(100, (n / inc) * 100)) : 0);
  const initialsOf = (t: string) => t.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
  const feed = [
    ...s.pendingPayments.map((x) => ({ key: x.id, title: x.debtName, when: x.dueDate ? `${x.status === "OVERDUE" ? "Overdue · " : ""}${formatDate(x.dueDate)}` : "Pending", amount: x.amount as number | null, neg: true, tone: x.status === "OVERDUE" ? "r" : "", initials: initialsOf(x.debtName) })),
    ...s.upcoming.map((u) => ({ key: u.occurrenceId, title: u.title, when: formatDate(u.dueDate), amount: null as number | null, neg: false, tone: "g", initials: initialsOf(u.title) })),
  ].slice(0, 5);
  const avgGoal = s.savings.goals.length ? s.savings.goals.reduce((a, g) => a + g.progressPct, 0) / s.savings.goals.length : 0;
  const tiles = [
    { title: "Debt payments", sub: "Every month", icon: "debt" as IconName, tone: "dark", href: "/debts", pct: pct(f.monthlyDebtPayments), value: rupees(f.monthlyDebtPayments), note: "of income" },
    { title: "Left each month", sub: "After all costs", icon: "wallet" as IconName, tone: "", href: "/advisor", pct: left > 0 ? pct(left) : 0, value: rupees(left), note: "to spare" },
    { title: "Savings goals", sub: `${s.savings.goals.length} goal${s.savings.goals.length === 1 ? "" : "s"}`, icon: "savings" as IconName, tone: "navy", href: "/savings", pct: avgGoal, value: rupeesShort(s.savings.totalValue), note: "invested" },
    s.construction && s.construction.totals.budget > 0
      ? { title: "Construction", sub: s.construction.currentStage?.name ?? s.construction.name, icon: "construction" as IconName, tone: "sky", href: "/construction", pct: (s.construction.totals.paid / s.construction.totals.budget) * 100, value: rupeesShort(s.construction.totals.paid), note: "paid so far" }
      : { title: "Tasks", sub: `${s.tasks.open} open`, icon: "tasks" as IconName, tone: "sky", href: "/tasks", pct: s.tasks.open + s.tasks.overdue > 0 ? ((s.tasks.open - s.tasks.overdue) / Math.max(1, s.tasks.open)) * 100 : 100, value: String(s.tasks.open), note: s.tasks.overdue ? `${s.tasks.overdue} overdue` : "on track" },
  ];

  const complete = async (id: string) => {
    await api(`/occurrences/${id}/complete`, { method: "POST" });
    await reload();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="crumbs">Overview › Summary · as of {formatDate(s.asOf)}</div>
        </div>
        <div className="row">
          <a className="btn btn-ghost" href="/api/reports/finance.xlsx" download><Icon name="download" size={15} />Excel report</a>
          <Link className="btn btn-blue" href="/debts"><Icon name="plus" size={15} />Add debt</Link>
        </div>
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

      <div className="top-grid">
        <div className="hero">
          <div className="who2">
            <div className="stack"><i><Icon name="debt" size={15} /></i></div>
            <div><b>Your debts</b><small>{categories.length} type{categories.length === 1 ? "" : "s"} of loan</small></div>
          </div>
          <div className="cap">Total outstanding</div>
          <div className="amount">{rupees(f.totalDebt)}</div>
          <div className="sub2">{f.debtFreeMonth ? `Debt-free by ${formatMonth(f.debtFreeMonth)} at current payments` : "Add rates and payments to see a debt-free date"}</div>
          {f.monthlyIncome > 0 && (
            <>
              <div className="split" role="img" aria-label="How monthly income is used">
                <i className="a" style={{ flex: Math.max(0.02, f.monthlyDebtPayments) }} />
                <i className="c" style={{ flex: Math.max(0.02, f.monthlyFixedExpenses) }} />
                <i className="b" style={{ flex: Math.max(0.02, left) }} />
              </div>
              <div className="split-legend">
                <span><i style={{ background: "#2f5cf6" }} />Debt payments {rupeesShort(f.monthlyDebtPayments)}</span>
                <span><i style={{ background: "#4b4f62" }} />Fixed costs {rupeesShort(f.monthlyFixedExpenses)}</span>
                <span><i style={{ background: "#b4bef0" }} />Left {rupeesShort(left)}</span>
              </div>
            </>
          )}
        </div>
        <div className="card act-card">
          <div className="card-head"><div><h2>Activity</h2><div className="muted small">Due soon</div></div><span className="live">Live</span></div>
          {feed.length === 0 ? <p className="muted">Nothing due in the next 30 days.</p> : (
            <ul className="feed">
              {feed.map((x) => (
                <li key={x.key}>
                  <span className={`av ${x.tone}`}>{x.initials}</span>
                  <div className="tx"><b>{x.title}</b><small>{x.when}</small></div>
                  {x.amount !== null && <span className={`amt ${x.neg ? "neg" : "pos"}`}>{x.neg ? "−" : "+"}{rupees(x.amount)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="goals">
        {tiles.map((t) => (
          <Link key={t.title} href={t.href} className="goal">
            <div className="gh"><span className={`gi ${t.tone}`}><Icon name={t.icon} size={19} /></span><div><div className="gn">{t.title}</div><div className="gs">{t.sub}</div></div></div>
            <div className="gb">
              <div className="ringx" style={{ "--len": `${(Math.max(0, Math.min(100, t.pct)) / 100) * 2 * Math.PI * 30} ${2 * Math.PI * 30}` } as React.CSSProperties}>
                <svg viewBox="0 0 74 74"><circle cx="37" cy="37" r="30" fill="none" stroke="var(--surface-2)" strokeWidth="7" /><circle className="v" cx="37" cy="37" r="30" fill="none" stroke="var(--accent)" strokeWidth="7" strokeLinecap="round" /></svg>
                <b>{Math.round(t.pct)}%</b>
              </div>
              <div className="gv">{t.value}<small>{t.note}</small></div>
            </div>
          </Link>
        ))}
      </div>

      <div className="dash-row dash-3">
        <div className="card">
          <div className="card-head"><h2>Monthly surplus</h2><span className="muted small">Next 12 months</span></div>
          <BarsMini items={bars} />
          <div className="legend-row"><span><i style={{ background: "var(--accent)" }} />Best month</span><span><i style={{ background: "var(--accent-3)" }} />Surplus</span><span><i className="hatch" />Shortfall</span></div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Reminders</h2><Link href="/reminders" className="small">All</Link></div>
          {s.upcoming[0] ? (
            <>
              <div className="remind-title">{s.upcoming[0].title}</div>
              <div className="muted small">Due {formatDate(s.upcoming[0].dueDate)}</div>
              <button className="btn-green btn" onClick={() => complete(s.upcoming[0]!.occurrenceId)}><Icon name="check" size={17} />Mark done</button>
            </>
          ) : <p className="muted">Nothing due in the next 30 days.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h2>Needs attention</h2><Link href="/debts" className="btn new-btn">Debts</Link></div>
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
                <span className="pill warn">{d.missing === "rate" ? "Add rate" : "Add payment"}</span>
              </li>
            ))}
          </ul>
          {f.debtFreeNote && <p className="muted small" style={{ marginBottom: 0 }}>{f.debtFreeNote}</p>}
        </div>
      </div>

      <div className="dash-row dash-3b">
        <div className="card">
          <div className="card-head"><h2>Coming up (30 days)</h2></div>
          {s.pendingPayments.length === 0 && s.upcoming.length === 0 && <p className="muted">Nothing due.</p>}
          <ul className="act">
            {s.pendingPayments.map((x) => (
              <li key={x.id}>
                <span className={`chip-ic ${x.status === "OVERDUE" ? "bad" : "gold"}`}><Icon name={x.status === "OVERDUE" ? "alert" : "debt"} size={18} /></span>
                <div className="grow"><div className="t">{x.debtName}</div><div className="d">{formatDate(x.dueDate)}</div></div>
                <span className={`pill ${x.status === "OVERDUE" ? "bad" : "warn"}`}>{x.status === "OVERDUE" ? "Overdue" : "Pending"}</span>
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
          <div className="card-head"><h2>{gauge.title}</h2></div>
          {gauge.pct === null ? <p className="muted">{gauge.empty} <Link href={gauge.href}>Set it up</Link>.</p> : (
            <>
              <HalfGauge pct={gauge.pct} caption={gauge.caption} />
              <div className="legend-row"><span><i style={{ background: "var(--accent)" }} />Done</span><span><i className="hatch" />Left</span></div>
            </>
          )}
        </div>
        <div className="dark-card">
          <h2>Debt-free date</h2>
          {f.debtFreeMonth ? (
            <>
              <div className="big">{formatMonth(f.debtFreeMonth)}</div>
              <div className="note">{monthsLeft !== null ? `About ${monthsLeft} months from now, ` : ""}at your current payments.</div>
            </>
          ) : (
            <>
              <div className="big" style={{ fontSize: 26 }}>Not enough data</div>
              <div className="note">{f.debtFreeNote ?? "Add rates and monthly payments to see a date."}</div>
            </>
          )}
        </div>
      </div>

      <div className="cols-main" style={{ marginTop: 14 }}>
        <div className="card">
          <div className="card-head"><h2>Cash over the next 24 months</h2></div>
          <CashChart months={p.months} />
          {p.unconfirmedItemsExcluded > 0 && (
            <p className="muted small" style={{ marginBottom: 0 }}>{p.unconfirmedItemsExcluded} unconfirmed item(s), such as an expected bonus, are left out until you confirm them.</p>
          )}
        </div>
        <div className="card">
          <div className="card-head"><h2>Debt by type</h2><Link href="/debts">All debts</Link></div>
          {slices.length === 0 ? <p className="muted">No debts yet. <Link href="/debts">Add one</Link>.</p> : <Donut slices={slices} centre={rupeesShort(f.totalDebt)} caption="Total debt" />}
        </div>
      </div>

      {s.renewals.length > 0 && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="card-head"><h2>Renewals (90 days)</h2><Link href="/insurance">Insurance</Link></div>
          <ul className="act">
            {s.renewals.map((r) => (
              <li key={r.id}>
                <span className="chip-ic cool"><Icon name="insurance" size={18} /></span>
                <div className="grow"><div className="t">{r.name}</div><div className="d">{CATEGORY_LABELS[r.category] ?? r.category} · {formatDate(r.renewalDate)}</div></div>
                <span className="amt">{rupees(r.premiumAmount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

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
