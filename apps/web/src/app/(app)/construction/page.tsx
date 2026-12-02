"use client";
import { useState } from "react";
import { BudgetTab } from "@/components/construction/BudgetTab";
import { ContractorsTab } from "@/components/construction/ContractorsTab";
import { OverviewTab } from "@/components/construction/OverviewTab";
import { PaymentsTab } from "@/components/construction/PaymentsTab";
import { ScheduleTab } from "@/components/construction/ScheduleTab";
import { MoneyInput } from "@/components/MoneyInput";
import { useApi } from "@/lib/api";
import type { Overview } from "@/lib/construction";
import { useSubmit } from "@/lib/useSubmit";

const TABS = ["Overview", "Budget", "Schedule", "Contractors", "Payments"] as const;
type Tab = (typeof TABS)[number];

interface ProjectRef { id: string; name: string }

export default function ConstructionPage() {
  const projects = useApi<ProjectRef[]>("/construction/projects");
  const [tab, setTab] = useState<Tab>("Overview");
  const pid = projects.data?.[0]?.id ?? null;
  const overview = useApi<Overview>(pid ? `/construction/projects/${pid}/overview` : null);
  const { error, submit } = useSubmit(projects.reload);

  if (projects.loading && !projects.data) return <p className="muted">Loading…</p>;
  if (projects.error) return <p className="error">{projects.error}</p>;

  if (!pid) {
    return (
      <>
        <div className="page-head"><div><h1>Home construction</h1><div className="muted small">Track the budget, stages, contractors and payments of your build.</div></div></div>
        <div className="card">
          <h2>Start your project</h2>
          <form className="stack" onSubmit={submit({ money: ["fundsAvailable"], numbers: ["floors"], text: ["name", "location", "plotDimensions", "startDate", "targetCompletion"] }, "/construction/projects")}>
            <div className="fields">
              <label>Project name<input name="name" required placeholder="e.g. Our house" /></label>
              <label>Location<input name="location" /></label>
              <label>Plot size<input name="plotDimensions" placeholder="e.g. 30 x 40 ft" /></label>
              <label>Floors<input name="floors" inputMode="numeric" /></label>
              <label>Start date<input name="startDate" type="date" /></label>
              <label>Target completion<input name="targetCompletion" type="date" /></label>
              <MoneyInput name="fundsAvailable" label="Money secured (loan + own)" />
            </div>
            <p className="muted small" style={{ margin: 0 }}>The usual budget lines (foundation, walls, electrical and so on) are added for you; you only fill in amounts.</p>
            {error && <div className="error" role="alert">{error}</div>}
            <div><button className="primary">Create project</button></div>
          </form>
        </div>
      </>
    );
  }

  const o = overview.data;
  const reload = async () => { await overview.reload(); };
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{o?.project.name ?? "Home construction"}</h1>
          <div className="muted small">{o ? [o.project.location, o.project.floors ? `${o.project.floors} floors` : null].filter(Boolean).join(" · ") : " "}</div>
        </div>
        <div className="row">
          <a className="btn" href={`/api/construction/projects/${pid}/report.pdf`} download>Download PDF report</a>
          <a className="btn" href={`/api/construction/projects/${pid}/report.xlsx`} download>Download Excel report</a>
        </div>
      </div>
      <div className="row" role="tablist" style={{ marginBottom: 16 }}>
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "primary" : ""} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {overview.error && <p className="error">{overview.error}</p>}
      {!o ? <p className="muted">Loading…</p> : (
        <>
          {tab === "Overview" && <OverviewTab o={o} />}
          {tab === "Budget" && <BudgetTab o={o} reload={reload} />}
          {tab === "Schedule" && <ScheduleTab o={o} reload={reload} />}
          {tab === "Contractors" && <ContractorsTab o={o} reload={reload} />}
          {tab === "Payments" && <PaymentsTab o={o} reload={reload} />}
        </>
      )}
    </>
  );
}
