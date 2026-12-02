import ExcelJS from "exceljs";
import type { ConstructionProject } from "@prisma/client";
import type { computeOverview } from "./routes/construction.js";
import { fromDate } from "./lib/dates.js";

type Overview = Awaited<ReturnType<typeof computeOverview>>;

const MONEY = '"₹"#,##0.00';
const rs = (paise: number | bigint | null | undefined) => (paise === null || paise === undefined ? null : Number(paise) / 100);

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number; money?: boolean }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: MONEY } : {} }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).alignment = { vertical: "middle" };
  return ws;
}

/** Excel report with everything the construction module tracks. Money is in rupees. */
export async function buildWorkbook(p: ConstructionProject, o: Overview): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();

  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ width: 34 }, { width: 22 }];
  const rows: [string, string | number | null, boolean?][] = [
    ["Project", p.name], ["Location", p.location ?? ""], ["As of", o.today],
    ["Approved budget", rs(o.rollup.totals.approved), true], ["Current budget (with revisions)", rs(o.rollup.totals.budget), true],
    ["Committed, not yet paid", rs(o.rollup.totals.committed), true], ["Paid", rs(o.rollup.totals.paid), true],
    ["Remaining budget", rs(o.rollup.totals.remaining), true], ["Over budget by", rs(o.rollup.totals.overrun), true],
    ["Estimated final cost", rs(o.estimate.estimatedFinalCost), true], ["Remaining funds required", rs(o.estimate.remainingFundsRequired), true],
    ["Funds secured", rs(o.estimate.fundsAvailable), true], ["Funding gap", rs(o.estimate.fundingGap), true],
    ["Planned completion", o.schedule.plannedCompletion ?? ""], ["Projected completion", o.schedule.projectedCompletion ?? ""],
    ["Days behind plan", o.schedule.delayDays],
  ];
  for (const [k, v, money] of rows) {
    const r = sum.addRow([k, v]);
    r.getCell(1).font = { bold: true };
    if (money) r.getCell(2).numFmt = MONEY;
  }
  if (o.alerts.length) {
    sum.addRow([]);
    sum.addRow(["Alerts"]).font = { bold: true };
    for (const a of o.alerts) sum.addRow([a.severity.toUpperCase(), a.message]);
  }

  const cat = sheet(wb, "Budget by category", [
    { header: "Category", key: "name", width: 30 }, { header: "Approved", key: "approved", width: 16, money: true }, { header: "Revised", key: "revised", width: 16, money: true },
    { header: "Budget", key: "budget", width: 16, money: true }, { header: "Committed", key: "committed", width: 16, money: true }, { header: "Paid", key: "paid", width: 16, money: true },
    { header: "Remaining", key: "remaining", width: 16, money: true }, { header: "Over budget", key: "overrun", width: 16, money: true },
  ]);
  const revised = new Map(o.categories.map((c) => [c.id, c.revised]));
  for (const c of o.rollup.categories) cat.addRow({ ...c, approved: rs(c.approved), revised: rs(revised.get(c.id)), budget: rs(c.budget), committed: rs(c.committed), paid: rs(c.paid), remaining: rs(c.remaining), overrun: rs(c.overrun) });

  const con = sheet(wb, "Contractors", [
    { header: "Contractor", key: "name", width: 26 }, { header: "Trade", key: "trade", width: 18 }, { header: "Contract amount", key: "contract", width: 18, money: true },
    { header: "Paid", key: "paid", width: 16, money: true }, { header: "Billed, unpaid", key: "unpaid", width: 16, money: true }, { header: "Pending", key: "pending", width: 16, money: true },
    { header: "Warranty until", key: "warranty", width: 16 }, { header: "Work done", key: "done", width: 30 }, { header: "Work pending", key: "todo", width: 30 },
  ]);
  for (const s of o.contractorSummaries) {
    const c = o.contractors.find((x) => x.id === s.id)!;
    con.addRow({ name: s.name, trade: c.trade ?? "", contract: rs(s.contractAmount), paid: rs(s.paid), unpaid: rs(s.committedUnpaid), pending: rs(s.pending), warranty: fromDate(c.warrantyUntil) ?? "", done: c.workDone ?? "", todo: c.workPending ?? "" });
  }

  const tl = sheet(wb, "Timeline", [
    { header: "Stage", key: "name", width: 28 }, { header: "Status", key: "status", width: 14 }, { header: "% done", key: "pct", width: 9 },
    { header: "Planned start", key: "ps", width: 14 }, { header: "Planned end", key: "pe", width: 14 }, { header: "Projected start", key: "xs", width: 15 },
    { header: "Projected end", key: "xe", width: 15 }, { header: "Days behind", key: "delay", width: 12 },
  ]);
  for (const s of o.schedule.stages) tl.addRow({ name: s.name, status: s.status.replace("_", " ").toLowerCase(), pct: s.completionPct, ps: s.plannedStart ?? "", pe: s.plannedEnd ?? "", xs: s.projectedStart ?? "", xe: s.projectedEnd ?? "", delay: s.delayDays });

  const mo = sheet(wb, "Monthly expenses", [
    { header: "Month", key: "month", width: 12 }, { header: "Paid", key: "paid", width: 16, money: true }, { header: "Committed", key: "committed", width: 16, money: true },
  ]);
  for (const m of o.monthly) mo.addRow({ month: m.month, paid: rs(m.paid), committed: rs(m.committed) });

  const catName = new Map(o.categories.map((c) => [c.id, c.name]));
  const conName = new Map(o.contractors.map((c) => [c.id, c.name]));
  const stName = new Map(o.stages.map((s) => [s.id, s.name]));
  const ex = sheet(wb, "Expenses", [
    { header: "Date", key: "date", width: 12 }, { header: "Status", key: "status", width: 11 }, { header: "Amount", key: "amount", width: 16, money: true },
    { header: "Category", key: "cat", width: 26 }, { header: "Contractor", key: "con", width: 22 }, { header: "Stage", key: "stage", width: 22 },
    { header: "Method", key: "method", width: 14 }, { header: "Invoice no.", key: "inv", width: 16 }, { header: "Notes", key: "notes", width: 36 },
  ]);
  for (const e of o.expenses) {
    ex.addRow({
      date: fromDate(e.date), status: e.status === "PAID" ? "Paid" : "Committed", amount: rs(e.amount), cat: catName.get(e.categoryId) ?? "", con: e.contractorId ? conName.get(e.contractorId) ?? "" : "",
      stage: e.stageId ? stName.get(e.stageId) ?? "" : "", method: e.paymentMethod ?? "", inv: e.invoiceNumber ?? "", notes: e.notes ?? "",
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
