import { Stack } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FormSheet, confirmDelete } from "@/components/form";
import { Banner, Body, Card, CardTitle, ErrorText, Hero, LinkButton, Loading, Muted, PageHead, Pill, Ring, Row, Screen } from "@/components/ui";
import { useActions } from "@/lib/actions";
import { todayYmd } from "@/lib/forms";
import { formatDate, rupees } from "@/lib/format";
import { BUDGET_ITEM_FIELDS, expenseFields, MILESTONE_PAY_FIELDS, PROJECT_FIELDS, STAGE_FIELDS, STAGE_STATUS } from "@/lib/modules";
import { useApi, useSession } from "@/lib/session";

interface Stage { id: string; name: string; status: string; completionPct: number; plannedStart: string | null; plannedEnd: string | null; delayed: boolean; delayDays: number | null; budget: number | null; notes?: string | null }
interface Category { id: string; name: string; approved: number; revised: number | null; budget: number; paid: number; committed: number; remaining: number; overrun: number }
interface Milestone { id: string; name: string; amount: number; dueDate: string; status: string }
interface Alert { kind: string; severity: "high" | "medium" | "info"; message: string }
interface Overview {
  project: { id: string; name: string; location: string | null; floors: number | null; fundsAvailable: number | null; targetCompletion: string | null };
  today: string;
  totals: { budget: number; committed: number; paid: number; remaining: number; overrun: number };
  estimate: { estimatedFinalCost: number; fundingGap: number | null };
  schedule: { projectedCompletion: string | null; delayDays: number | null };
  categories: Category[]; stages: Stage[]; milestones: Milestone[]; alerts: Alert[];
}
interface Expense { id: string; date: string; amount: number; status: "COMMITTED" | "PAID"; categoryId: string; invoiceNumber: string | null; paymentMethod: string | null; notes: string | null }

type Sheet = { kind: "item"; rec: Category | null } | { kind: "stage"; rec: Stage | null } | { kind: "expense"; rec: Expense | null } | { kind: "pay"; rec: Milestone } | null;
const STATUS_LABEL = Object.fromEntries(STAGE_STATUS);

export default function Construction() {
  const { api } = useSession();
  const projects = useApi<{ id: string; name: string }[]>("/construction/projects");
  const pid = projects.data?.[0]?.id ?? null;
  // The overview and expense paths only resolve once a project exists; until then they are never shown.
  const o = useApi<Overview>(`/construction/projects/${pid ?? "none"}/overview`);
  const ex = useApi<Expense[]>(`/construction/projects/${pid ?? "none"}/expenses`);
  const refresh = async () => { await projects.reload(); if (pid) await Promise.all([o.reload(), ex.reload()]); };
  const { error: actionError, run } = useActions(refresh);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  if (!projects.data) return projects.error ? <Screen onRefresh={projects.reload}><ErrorText>{projects.error}</ErrorText></Screen> : <Loading />;

  if (!pid) {
    return (
      <Screen onRefresh={projects.reload}>
        <Stack.Screen options={{ title: "Construction" }} />
        <PageHead title="Home construction" subtitle="Track the budget, stages and payments of your build." />
        <Card>
          <Body>No project yet. The usual budget lines (foundation, walls, electrical and so on) are added for you.</Body>
          <LinkButton title="Start your project" onPress={() => setCreating(true)} />
        </Card>
        <FormSheet visible={creating} title="New project" fields={PROJECT_FIELDS} onClose={() => setCreating(false)}
          onSubmit={async (body) => { await api("/construction/projects", { method: "POST", body }); await projects.reload(); }} />
      </Screen>
    );
  }
  if (!o.data || !ex.data) return o.error ? <Screen onRefresh={refresh}><ErrorText>{o.error}</ErrorText></Screen> : <Loading />;

  const d = o.data;
  const cats = new Map(d.categories.map((c) => [c.id, c.name]));
  const used = d.totals.paid + d.totals.committed;
  const pct = d.totals.budget > 0 ? Math.min(100, Math.round((used / d.totals.budget) * 100)) : 0;
  const expenses = ex.data;
  const spent = (id: string) => expenses.filter((e) => e.categoryId === id);
  const over = d.categories.filter((c) => c.overrun > 0).sort((a, b) => b.overrun - a.overrun);
  const spendList = (id: string) => (
    <View style={{ marginTop: 4, gap: 2 }}>
      {spent(id).map((e) => <Muted key={e.id}>{rupees(e.amount)} · {formatDate(e.date)}{e.status === "COMMITTED" ? " · billed, not paid" : ""}{e.notes ? ` · ${e.notes}` : ""}</Muted>)}
      {spent(id).length === 0 && <Muted>Nothing recorded yet.</Muted>}
    </View>
  );
  const record = sheet && sheet.kind !== "pay" && sheet.rec ? (sheet.rec as unknown as Record<string, unknown>) : null;

  const submit = async (body: Record<string, unknown>) => {
    if (!sheet) return;
    if (sheet.kind === "item") await api(sheet.rec ? `/construction/categories/${sheet.rec.id}` : `/construction/projects/${pid}/categories`, { method: sheet.rec ? "PATCH" : "POST", body: sheet.rec ? body : { approved: 0, ...body } });
    else if (sheet.kind === "stage") await api(sheet.rec ? `/construction/stages/${sheet.rec.id}` : `/construction/projects/${pid}/stages`, { method: sheet.rec ? "PATCH" : "POST", body });
    else if (sheet.kind === "expense") await api(sheet.rec ? `/construction/expenses/${sheet.rec.id}` : `/construction/projects/${pid}/expenses`, { method: sheet.rec ? "PATCH" : "POST", body });
    else await api(`/construction/milestones/${sheet.rec.id}/pay`, { method: "POST", body });
    await refresh();
  };
  const fields = !sheet ? [] : sheet.kind === "item" ? BUDGET_ITEM_FIELDS : sheet.kind === "stage" ? STAGE_FIELDS : sheet.kind === "expense" ? expenseFields(d.categories) : MILESTONE_PAY_FIELDS;
  const title = !sheet ? "" : sheet.kind === "item" ? (sheet.rec ? "Edit budget item" : "New budget item") : sheet.kind === "stage" ? (sheet.rec ? "Edit stage" : "New stage") : sheet.kind === "expense" ? (sheet.rec ? "Edit expense" : "New expense") : `Pay: ${sheet.rec.name}`;
  // Paying a milestone starts from today and its full amount, so a one-tap save is the common case.
  const payRecord = sheet?.kind === "pay" ? ({ paidDate: todayYmd() } as Record<string, unknown>) : null;

  return (
    <Screen onRefresh={refresh} refreshing={o.loading}>
      <Stack.Screen options={{ title: "Construction" }} />
      <PageHead title={d.project.name} subtitle={[d.project.location, d.project.floors ? `${d.project.floors} floors` : null].filter(Boolean).join(" · ")} />
      {(actionError || o.error) && <ErrorText>{actionError ?? o.error}</ErrorText>}
      {d.alerts.slice(0, 4).map((a, i) => <Banner key={i} tone={a.severity === "high" ? "bad" : "warn"}>{a.message}</Banner>)}

      <Hero tone="teal" icon="home" label="Spent or committed" value={rupees(used)} sub={`${pct}% of ${rupees(d.totals.budget)} budget · ${rupees(d.totals.remaining)} left`} />
      <Card>
        <Row>
          <View style={{ flex: 1, gap: 2 }}>
            <Muted>Estimated final cost</Muted><Body style={{ fontWeight: "700" }}>{rupees(d.estimate.estimatedFinalCost)}</Body>
            {d.estimate.fundingGap ? <Muted>Funding gap {rupees(d.estimate.fundingGap)}</Muted> : null}
            <Muted>{d.schedule.projectedCompletion ? `Done around ${formatDate(d.schedule.projectedCompletion)}` : "No end date yet"}{d.schedule.delayDays ? ` · ${d.schedule.delayDays} days late` : ""}</Muted>
          </View>
          <Ring pct={pct} size={56} />
        </Row>
      </Card>

      <Card>
        <Row><CardTitle icon="layers" tone="gold">Stages</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "stage", rec: null })} /></Row>
        {d.stages.length === 0 && <Muted>No stages yet.</Muted>}
        {d.stages.map((s) => (
          <View key={s.id} style={{ marginTop: 8, gap: 2 }}>
            <Row style={{ justifyContent: "flex-start", gap: 8 }}>
              <Body style={{ fontWeight: "600", flexShrink: 1 }}>{s.name}</Body>
              <Pill tone={s.status === "BLOCKED" || s.delayed ? "bad" : s.status === "DONE" ? "good" : undefined}>{STATUS_LABEL[s.status] ?? s.status}</Pill>
            </Row>
            <Muted>{s.completionPct}% done{s.plannedEnd ? ` · planned end ${formatDate(s.plannedEnd)}` : ""}{s.delayed && s.delayDays ? ` · ${s.delayDays} days late` : ""}</Muted>
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              {s.status !== "DONE" && <LinkButton title="Mark done" onPress={() => run(() => api(`/construction/stages/${s.id}`, { method: "PATCH", body: { status: "DONE", completionPct: 100 } }))} />}
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "stage", rec: s })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(s.name, () => run(() => api(`/construction/stages/${s.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
      </Card>

      {d.milestones.length > 0 && (
        <Card>
          <CardTitle icon="flag" tone="hot">Payments due</CardTitle>
          {d.milestones.map((m) => (
            <Row key={m.id} style={{ marginTop: 8, alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <Body style={{ fontWeight: "600" }}>{m.name}</Body>
                <Muted>{rupees(m.amount)} · due {formatDate(m.dueDate)}{m.dueDate < d.today ? " (late)" : ""}</Muted>
              </View>
              <LinkButton title="Mark paid" onPress={() => setSheet({ kind: "pay", rec: m })} />
            </Row>
          ))}
        </Card>
      )}

      <Card>
        <Row><CardTitle icon="receipt" tone="cool">Expenses</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "expense", rec: null })} /></Row>
        {ex.data.length === 0 && <Muted>No expenses recorded.</Muted>}
        {ex.data.slice(0, 20).map((e) => (
          <View key={e.id} style={{ marginTop: 8, gap: 2 }}>
            <Row>
              <Body style={{ fontWeight: "600", flexShrink: 1 }}>{rupees(e.amount)} · {cats.get(e.categoryId) ?? "Uncategorised"}</Body>
              {e.status === "COMMITTED" ? <Pill tone="warn">Committed</Pill> : null}
            </Row>
            <Muted>{formatDate(e.date)}{e.paymentMethod ? ` · ${e.paymentMethod}` : ""}{e.invoiceNumber ? ` · #${e.invoiceNumber}` : ""}</Muted>
            <Row style={{ justifyContent: "flex-end", gap: 12 }}>
              <LinkButton title="Edit" onPress={() => setSheet({ kind: "expense", rec: e })} />
              <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete("this expense", () => run(() => api(`/construction/expenses/${e.id}`, { method: "DELETE" })))} />
            </Row>
          </View>
        ))}
        {ex.data.length > 20 && <Muted>Showing the latest 20 of {ex.data.length}.</Muted>}
      </Card>

      {over.length > 0 && (
        <Card>
          <CardTitle icon="alert-circle" tone="bad">Over budget</CardTitle>
          <Body>You are <Body style={{ fontWeight: "700" }}>{rupees(d.totals.overrun)}</Body> over on {over.length} {over.length === 1 ? "item" : "items"}. Where the extra went:</Body>
          {over.map((c) => (
            <View key={c.id} style={{ marginTop: 8 }}>
              <Row><Body style={{ fontWeight: "600", flexShrink: 1 }}>{c.name}</Body><Pill tone="bad">Over {rupees(c.overrun)}</Pill></Row>
              <Muted>Budget {rupees(c.budget)} · spent {rupees(c.paid + c.committed)}</Muted>
              {spendList(c.id)}
            </View>
          ))}
        </Card>
      )}

      <Card>
        <Row><CardTitle icon="pie-chart" tone="teal">Budget by item</CardTitle><LinkButton title="+ Add" onPress={() => setSheet({ kind: "item", rec: null })} /></Row>
        <Muted>Tap an item to see what you spent on it.</Muted>
        {d.categories.map((c) => (
          <View key={c.id} style={{ marginTop: 8 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={c.name} onPress={() => setOpen(open === c.id ? null : c.id)}>
              <Row><Body style={{ flexShrink: 1 }}>{c.name}</Body><Body style={{ fontWeight: "600" }}>{rupees(c.paid + c.committed)} / {rupees(c.budget)}</Body></Row>
              {c.overrun > 0 ? <Muted>Over by {rupees(c.overrun)}</Muted> : null}
            </Pressable>
            {open === c.id && (
              <>
                {spendList(c.id)}
                <Row style={{ justifyContent: "flex-end", gap: 12 }}>
                  <LinkButton title="Edit budget" onPress={() => setSheet({ kind: "item", rec: c })} />
                  <LinkButton tone="bad" title="Delete" onPress={() => confirmDelete(c.name, () => run(() => api(`/construction/categories/${c.id}`, { method: "DELETE" })), "Only possible when nothing is recorded under it.")} />
                </Row>
              </>
            )}
          </View>
        ))}
        <Muted>Contractors are managed on the web.</Muted>
      </Card>

      <FormSheet visible={sheet !== null} title={title} fields={fields} record={sheet?.kind === "pay" ? payRecord : record}
        submitLabel={sheet?.kind === "pay" ? "Mark paid" : "Save"} onClose={() => setSheet(null)} onSubmit={submit} />
    </Screen>
  );
}
