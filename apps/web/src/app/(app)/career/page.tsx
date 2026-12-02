"use client";
import { useState } from "react";
import { ApplicationsTab, CertsTab, GoalsTab, SkillsTab } from "@/components/career/Tabs";
import { useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { CareerSummary } from "@/lib/career";

const TABS = ["Applications", "Certifications", "Skills", "Goals"] as const;

export default function CareerPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Applications");
  const s = useApi<CareerSummary>("/career/summary");
  return (
    <>
      <div className="page-head"><div><h1>Career</h1><div className="muted small">Applications, certifications, skills and goals in one place.</div></div></div>
      {s.data?.certificationsExpiring.map((c) => <div key={c.id} className={`banner ${c.expired ? "bad" : "warn"}`} role="status">{c.name} {c.expired ? "expired" : "expires"} {formatDate(c.expiresOn)}.</div>)}
      <div className="row" role="tablist" style={{ marginBottom: 16 }}>
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "primary" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Applications" ? <ApplicationsTab reload={s.reload} /> : tab === "Certifications" ? <CertsTab reload={s.reload} /> : tab === "Skills" ? <SkillsTab /> : <GoalsTab reload={s.reload} />}
    </>
  );
}
