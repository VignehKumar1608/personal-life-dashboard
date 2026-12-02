// Synthetic project, not real data.
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;
let t: T;
let pid: string;
const R = (r: number) => Math.round(r * 100);

beforeEach(async () => {
  t = await setup();
  await t.login();
  const r = await t.call("POST", "/construction/projects", { name: "Our house", location: "Plot 12", floors: 2, fundsAvailable: R(2_600_000), startDate: "2027-01-01", targetCompletion: "2027-12-31" });
  pid = r.body.id;
});

const cat = async (name: string) => (await t.prisma.budgetCategory.findFirstOrThrow({ where: { projectId: pid, name } })).id;
const setBudget = async (name: string, approved: number, revised?: number) =>
  t.call("PATCH", `/construction/categories/${await cat(name)}`, { approved: R(approved), ...(revised ? { revised: R(revised) } : {}) });
const overview = async () => (await t.call("GET", `/construction/projects/${pid}/overview`)).body;

describe("projects and budget", () => {
  it("creates the standard budget categories with zero budget", async () => {
    const cats = (await t.call("GET", `/construction/projects/${pid}/categories`)).body;
    expect(cats).toHaveLength(23);
    expect(cats.map((c: { name: string }) => c.name)).toEqual(expect.arrayContaining(["Foundation and basement", "Contingency", "Electrical work"]));
    expect(cats.every((c: { approved: number }) => c.approved === 0)).toBe(true);
  });

  it("rolls up approved, revised, committed, paid and remaining", async () => {
    await setBudget("Foundation and basement", 400_000);
    await setBudget("Electrical work", 150_000, 180_000);
    const found = await cat("Foundation and basement");
    const post = (b: object) => t.call("POST", `/construction/projects/${pid}/expenses`, b);
    expect((await post({ date: "2027-02-01", amount: R(300_000), categoryId: found, status: "PAID", invoiceNumber: "F-1" })).status).toBe(201);
    await post({ date: "2027-03-20", amount: R(150_000), categoryId: found, status: "COMMITTED" });
    const o = await overview();
    expect(o.totals).toMatchObject({ approved: R(550_000), budget: R(580_000), paid: R(300_000), committed: R(150_000), remaining: R(130_000), overrun: R(50_000) });
    expect(o.categories.find((c: { name: string }) => c.name === "Foundation and basement")).toMatchObject({ used: R(450_000), overrun: R(50_000) });
    expect(o.estimate.estimatedFinalCost).toBe(R(450_000 + 180_000));
    expect(o.estimate.fundingGap).toBe(0);
    expect(o.alerts.some((a: { kind: string }) => a.kind === "category_overrun")).toBe(true);
  });

  it("will not delete a category that has expenses", async () => {
    const id = await cat("Plumbing");
    await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-02-01", amount: R(100), categoryId: id });
    expect((await t.call("DELETE", `/construction/categories/${id}`)).status).toBe(409);
  });

  it("rejects an expense for a category from another project", async () => {
    const other = (await t.call("POST", "/construction/projects", { name: "Other", seedCategories: true })).body.id;
    const foreign = (await t.prisma.budgetCategory.findFirstOrThrow({ where: { projectId: other } })).id;
    expect((await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-02-01", amount: 100, categoryId: foreign })).status).toBe(400);
  });
});

describe("expenses", () => {
  it("refuses the same invoice number twice for one contractor", async () => {
    const c = (await t.call("POST", `/construction/projects/${pid}/contractors`, { name: "Mason" })).body.id;
    const e = { date: "2027-02-01", amount: R(10_000), categoryId: await cat("Brickwork and walls"), contractorId: c, invoiceNumber: "INV-7" };
    expect((await t.call("POST", `/construction/projects/${pid}/expenses`, e)).status).toBe(201);
    expect((await t.call("POST", `/construction/projects/${pid}/expenses`, { ...e, invoiceNumber: "inv-7" })).status).toBe(409);
  });

  it("editing and deleting an expense changes the totals", async () => {
    const id = await cat("Flooring");
    await setBudget("Flooring", 100_000);
    const e = (await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-02-01", amount: R(40_000), categoryId: id, invoiceNumber: "X" })).body;
    await t.call("PATCH", `/construction/expenses/${e.id}`, { amount: R(60_000) });
    expect((await overview()).totals.paid).toBe(R(60_000));
    await t.call("DELETE", `/construction/expenses/${e.id}`);
    expect((await overview()).totals.paid).toBe(0);
  });

  it("lists by month", async () => {
    const id = await cat("Flooring");
    await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-02-01", amount: 100, categoryId: id });
    await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-03-01", amount: 200, categoryId: id });
    expect((await t.call("GET", `/construction/projects/${pid}/expenses?month=2027-03`)).body).toHaveLength(1);
    expect((await overview()).monthly.map((m: { month: string }) => m.month)).toEqual(["2027-02", "2027-03"]);
  });
});

describe("contractors and milestones", () => {
  it("a milestone commits money, reminds, and paying it moves it to paid", async () => {
    const c = (await t.call("POST", `/construction/projects/${pid}/contractors`, { name: "Mason", contractAmount: R(500_000) })).body.id;
    const m = (await t.call("POST", `/construction/projects/${pid}/milestones`, { name: "Slab cast", amount: R(100_000), dueDate: "2027-01-20", categoryId: await cat("Roofing and slab work"), contractorId: c })).body;
    let o = await overview();
    expect(o.totals).toMatchObject({ committed: R(100_000), paid: 0 });
    expect(o.contractors[0]).toMatchObject({ paid: 0, committedUnpaid: R(100_000), pending: R(500_000) });
    const rem = await t.prisma.reminder.findFirstOrThrow({ where: { sourceType: "milestone", sourceId: m.id } });
    expect(rem).toMatchObject({ category: "construction", active: true });
    expect((await t.prisma.reminderOccurrence.findMany({ where: { reminderId: rem.id } })).map((x) => x.dueDate.toISOString().slice(0, 10))).toEqual(["2027-01-20", "2027-01-20", "2027-01-20"]);

    const paid = await t.call("POST", `/construction/milestones/${m.id}/pay`, { paidDate: "2027-01-18", invoiceNumber: "M-1", paymentMethod: "bank" });
    expect(paid.body.status).toBe("PAID");
    o = await overview();
    expect(o.totals).toMatchObject({ committed: 0, paid: R(100_000) });
    expect(o.contractors[0]).toMatchObject({ paid: R(100_000), pending: R(400_000) });
    expect(o.milestones).toHaveLength(0);
    expect((await t.prisma.reminder.findFirstOrThrow({ where: { id: rem.id } })).active).toBe(false);
    expect((await t.call("POST", `/construction/milestones/${m.id}/pay`, { paidDate: "2027-01-19" })).status).toBe(409);
  });

  it("an overdue milestone raises an alert; deleting it removes the commitment", async () => {
    const m = (await t.call("POST", `/construction/projects/${pid}/milestones`, { name: "Advance", amount: R(5_000), dueDate: "2027-01-05", categoryId: await cat("Materials") })).body;
    expect((await overview()).alerts.some((a: { kind: string }) => a.kind === "milestone_overdue")).toBe(true);
    await t.call("DELETE", `/construction/milestones/${m.id}`);
    const o = await overview();
    expect(o.totals.committed).toBe(0);
    expect(o.alerts.some((a: { kind: string }) => a.kind === "milestone_overdue")).toBe(false);
  });

  it("schedules a warranty reminder", async () => {
    const c = (await t.call("POST", `/construction/projects/${pid}/contractors`, { name: "Electrician", warrantyUntil: "2027-02-20" })).body;
    expect(await t.prisma.reminder.count({ where: { sourceType: "warranty", sourceId: c.id, active: true } })).toBe(1);
    expect((await overview()).alerts.some((a: { kind: string }) => a.kind === "warranty_expiring")).toBe(true);
    await t.call("DELETE", `/construction/contractors/${c.id}`);
    expect(await t.prisma.reminder.count({ where: { sourceType: "warranty", sourceId: c.id, active: true } })).toBe(0);
  });
});

describe("stages", () => {
  it("projects delays through dependencies and reports the current stage", async () => {
    const mk = (b: object) => t.call("POST", `/construction/projects/${pid}/stages`, b);
    const a = (await mk({ name: "Foundation", plannedStart: "2026-12-01", plannedEnd: "2027-01-05", status: "IN_PROGRESS", completionPct: 20 })).body;
    const b = (await mk({ name: "Walls", plannedStart: "2027-01-06", plannedEnd: "2027-02-05", dependsOn: [a.id] })).body;
    const o = await overview();
    expect(o.currentStage.name).toBe("Foundation");
    const walls = o.stages.find((s: { id: string }) => s.id === b.id);
    expect(walls.waitingOn).toEqual([a.id]);
    expect(walls.delayed).toBe(true);
    expect(o.schedule.delayDays).toBeGreaterThan(0);
    expect(o.alerts.filter((x: { kind: string }) => x.kind === "stage_delayed")).toHaveLength(2);
  });

  it("rejects dependency loops and unknown dependencies", async () => {
    const mk = async (name: string, dependsOn: string[] = []) => (await t.call("POST", `/construction/projects/${pid}/stages`, { name, dependsOn })).body.id as string;
    const a = await mk("A");
    const b = await mk("B", [a]);
    const loop = await t.call("PATCH", `/construction/stages/${a}`, { dependsOn: [b] });
    expect(loop.status).toBe(400);
    expect(loop.body.error).toMatch(/loop/);
    expect((await t.call("PATCH", `/construction/stages/${a}`, { dependsOn: [a] })).status).toBe(400);
    expect((await t.call("POST", `/construction/projects/${pid}/stages`, { name: "C", dependsOn: ["11111111-1111-4111-8111-111111111111"] })).status).toBe(400);
  });

  it("finishing a stage records the finish date and 100%", async () => {
    const s = (await t.call("POST", `/construction/projects/${pid}/stages`, { name: "Plinth", status: "IN_PROGRESS" })).body;
    const done = await t.call("PATCH", `/construction/stages/${s.id}`, { status: "DONE" });
    expect(done.body).toMatchObject({ completionPct: 100, actualEnd: "2027-01-10T00:00:00.000Z" });
    expect((await overview()).currentStage).toBeNull();
  });

  it("deleting a stage unlinks dependents instead of leaving dangling ids", async () => {
    const a = (await t.call("POST", `/construction/projects/${pid}/stages`, { name: "A" })).body.id;
    const b = (await t.call("POST", `/construction/projects/${pid}/stages`, { name: "B", dependsOn: [a] })).body.id;
    await t.call("DELETE", `/construction/stages/${a}`);
    expect((await t.prisma.constructionStage.findUniqueOrThrow({ where: { id: b } })).dependsOn).toEqual([]);
  });
});

describe("funding, dashboard and report", () => {
  it("flags a funding gap against the funds secured", async () => {
    await setBudget("Foundation and basement", 3_000_000);
    const o = await overview();
    expect(o.estimate.fundingGap).toBe(R(400_000));
    expect(o.alerts.find((a: { kind: string }) => a.kind === "funding_gap").message).toContain("short");
  });

  it("appears on the dashboard summary", async () => {
    await setBudget("Foundation and basement", 100_000);
    await t.call("POST", `/construction/projects/${pid}/stages`, { name: "Excavation", status: "IN_PROGRESS", completionPct: 40, plannedStart: "2027-01-01", plannedEnd: "2027-02-01" });
    const s = (await t.call("GET", "/dashboard/summary")).body.construction;
    expect(s).toMatchObject({ name: "Our house", currentStage: { name: "Excavation", completionPct: 40 } });
    expect(s.totals.budget).toBe(R(100_000));
  });

  it("downloads an Excel report with every sheet", async () => {
    await setBudget("Painting", 80_000);
    await t.call("POST", `/construction/projects/${pid}/expenses`, { date: "2027-01-05", amount: R(12_345.67), categoryId: await cat("Painting"), invoiceNumber: "P-1" });
    const res = await t.app.inject({ method: "GET", url: `/construction/projects/${pid}/report.xlsx`, headers: { cookie: (await (async () => { const l = await t.app.inject({ method: "POST", url: "/auth/login", payload: { email: "owner@example.com", password: "correct horse battery staple" } }); return String(l.headers["set-cookie"]).split(";")[0]; })()) } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/construction-report-2027-01-10\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Budget by category", "Contractors", "Timeline", "Monthly expenses", "Expenses"]);
    const ex = wb.getWorksheet("Expenses")!;
    expect(ex.getRow(2).getCell(3).value).toBe(12345.67);
    expect(ex.getRow(2).getCell(4).value).toBe("Painting");
    expect(wb.getWorksheet("Summary")!.getRow(4).getCell(2).value).toBe(80000);
  });

  it("needs a signed-in owner", async () => {
    const anon = await setup();
    expect((await anon.call("GET", "/construction/projects")).status).toBe(401);
  });
});
