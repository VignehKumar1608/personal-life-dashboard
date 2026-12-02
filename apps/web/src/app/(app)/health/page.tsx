"use client";
import { useState } from "react";
import { AppointmentsTab, MedicationsTab } from "@/components/health/CareTab";
import { ReadingsTab } from "@/components/health/ReadingsTab";
import { useApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { HealthSummary } from "@/lib/health";

const TABS = ["Readings", "Appointments", "Medicines"] as const;

export default function HealthPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Readings");
  const s = useApi<HealthSummary>("/health/summary");
  return (
    <>
      <div className="page-head"><div><h1>Health</h1><div className="muted small">Private record of readings, appointments and medicines. Kept encrypted and never sent to the AI.</div></div></div>
      {s.data?.refillsSoon.map((m) => <div key={m.id} className="banner warn" role="status">{m.name}: refill by {formatDate(m.refillDate)}.</div>)}
      <div className="row" role="tablist" style={{ marginBottom: 16 }}>
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "primary" : ""} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === "Readings" ? <ReadingsTab /> : tab === "Appointments" ? <AppointmentsTab reload={s.reload} /> : <MedicationsTab reload={s.reload} />}
    </>
  );
}
