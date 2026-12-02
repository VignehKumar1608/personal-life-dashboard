import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { ConstructionProject } from "@prisma/client";
import type { Ctx } from "./app.js";
import { fromDate } from "./lib/dates.js";
import type { computeOverview } from "./routes/construction.js";
import { dashboardSummary } from "./routes/dashboard.js";
import { savingsSummary } from "./routes/savings.js";

const MONEY = '"₹"#,##0.00';
const rs = (paise: number | bigint | null | undefined) => (paise === null || paise === undefined ? null : Number(paise) / 100);
/** Indian digit grouping, e.g. 12,34,567.00 */
export const inr = (paise: number | bigint | null | undefined) =>
  paise === null || paise === undefined ? "—" : `Rs ${(Number(paise) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Overview = Awaited<ReturnType<typeof computeOverview>>;

/** One workbook with the household's money picture: summary, debts, 24-month projection, savings, insurance. No account or policy numbers. */
export async function buildFinanceWorkbook(ctx: Ctx, ownerId: string): Promise<Buffer> {
  const s = await dashboardSummary(ctx, ownerId);
  const sv = await savingsSummary(ctx);
  const [debts, policies] = await Promise.all([
    ctx.prisma.debt.findMany({ where: { deletedAt: null, closedAt: null }, orderBy: { name: "asc" } }),
    ctx.prisma.insurancePolicy.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
  ]);
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const add = (name: string, cols: { header: string; key: string; width: number; money?: boolean }[]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.money ? { numFmt: MONEY } : {} }));
    ws.getRow(1).font = { bold: true };
    return ws;
  };

  const sum = wb.addWorksheet("Summary");
  sum.columns = [{ width: 36 }, { width: 24 }];
  const f = s.finance;
  const lines: [string, string | number | null, boolean?][] = [
    ["As of", s.asOf], ["Total debt", rs(f.totalDebt), true], ["Monthly debt payments", rs(f.monthlyDebtPayments), true], ["Monthly income", rs(f.monthlyIncome), true],
    ["Monthly fixed expenses", rs(f.monthlyFixedExpenses), true], ["Monthly savings", rs(f.monthlySavings), true], ["Estimated monthly surplus", rs(f.estimatedMonthlySurplus), true],
    ["Estimated debt-free month", f.debtFreeMonth ?? "Not estimated"], ["Investments held", rs(sv.totalValue), true], ["Investment gain or loss", rs(sv.gain), true],
  ];
  for (const [k, v, money] of lines) {
    const r = sum.addRow([k, v]);
    r.getCell(1).font = { bold: true };
    if (money) r.getCell(2).numFmt = MONEY;
  }
  if (f.debtFreeNote) { sum.addRow([]); sum.addRow(["Note", f.debtFreeNote]); }
  for (const m of f.missingData) { sum.addRow(["Missing data", typeof m === "string" ? m : JSON.stringify(m)]); }

  const d = add("Debts", [
    { header: "Debt", key: "name", width: 28 }, { header: "Type", key: "category", width: 18 }, { header: "Lender", key: "lender", width: 22 },
    { header: "Outstanding", key: "bal", width: 18, money: true }, { header: "Rate % a year", key: "rate", width: 14 }, { header: "Monthly payment", key: "pay", width: 18, money: true }, { header: "Due day", key: "day", width: 9 },
  ]);
  for (const x of debts) d.addRow({ name: x.name, category: x.category, lender: x.lender ?? "", bal: rs(x.outstandingPrincipal), rate: x.annualRatePct?.toNumber() ?? "", pay: rs(x.emiAmount ?? x.interestOnlyAmount), day: x.emiDueDay ?? "" });

  const p = add("Cash projection", [
    { header: "Month", key: "month", width: 10 }, { header: "Income", key: "income", width: 16, money: true }, { header: "Commitments", key: "commitments", width: 16, money: true },
    { header: "Surplus", key: "surplus", width: 16, money: true }, { header: "One-offs", key: "oneOffs", width: 16, money: true }, { header: "Cash at month end", key: "cashEnd", width: 18, money: true }, { header: "Flags", key: "flags", width: 30 },
  ]);
  for (const m of s.projection.months) p.addRow({ month: m.month, income: rs(m.income), commitments: rs(m.commitments), surplus: rs(m.surplus), oneOffs: rs(m.oneOffs), cashEnd: rs(m.cashEnd), flags: (m.flags as string[]).join(", ") });
  if (s.projection.unconfirmedItemsExcluded) p.addRow({ month: `${s.projection.unconfirmedItemsExcluded} unconfirmed one-off item(s) are not counted.` });

  const g = add("Savings goals", [
    { header: "Goal", key: "name", width: 28 }, { header: "Saved", key: "cur", width: 16, money: true }, { header: "Target", key: "tgt", width: 16, money: true }, { header: "Progress %", key: "pct", width: 12 }, { header: "Status", key: "status", width: 12 },
  ]);
  for (const x of sv.goals) g.addRow({ name: x.name, cur: rs(x.current), tgt: rs(x.target), pct: x.progressPct, status: x.status });

  const i = add("Insurance", [
    { header: "Policy", key: "name", width: 28 }, { header: "Provider", key: "provider", width: 22 }, { header: "Type", key: "cat", width: 18 }, { header: "Cover", key: "cover", width: 16, money: true },
    { header: "Premium", key: "prem", width: 16, money: true }, { header: "Frequency", key: "freq", width: 12 }, { header: "Renewal", key: "ren", width: 12 },
  ]);
  for (const x of policies) i.addRow({ name: x.name, provider: x.provider, cat: x.category, cover: rs(x.coverAmount), prem: rs(x.premiumAmount), freq: x.premiumFrequency ?? "", ren: fromDate(x.renewalDate ?? x.expiryDate) ?? "" });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** A short printable construction report: where the money and the schedule stand. */
export function buildConstructionPdf(p: ConstructionProject, o: Overview): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `${p.name} construction report` } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => { doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const h2 = (t: string) => { doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).fillColor("#111").text(t).moveDown(0.3).font("Helvetica").fontSize(10); };
  const row = (cells: string[], widths: number[], bold = false) => {
    if (doc.y > doc.page.height - doc.page.margins.bottom - 24) doc.addPage();
    const y = doc.y;
    doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).fillColor("#111");
    let x = left;
    cells.forEach((c, i) => { doc.text(c, x, y, { width: widths[i]! - 6, align: i === 0 ? "left" : "right", lineBreak: false, ellipsis: true }); x += widths[i]!; });
    doc.y = y + 15;
    doc.x = left;
  };

  doc.font("Helvetica-Bold").fontSize(18).text(p.name);
  doc.font("Helvetica").fontSize(10).fillColor("#555").text(`${p.location ? `${p.location} · ` : ""}Report as of ${o.today}`).fillColor("#111");

  h2("Money");
  const t = o.rollup.totals;
  const kv: [string, string][] = [
    ["Approved budget", inr(t.approved)], ["Current budget", inr(t.budget)], ["Committed, not yet paid", inr(t.committed)], ["Paid", inr(t.paid)], ["Remaining budget", inr(t.remaining)],
    ["Over budget by", inr(t.overrun)], ["Estimated final cost", inr(o.estimate.estimatedFinalCost)], ["Funds secured", inr(o.estimate.fundsAvailable)], ["Funding gap", inr(o.estimate.fundingGap)],
  ];
  for (const [k, v] of kv) row([k, v], [width * 0.6, width * 0.4]);

  h2("Schedule");
  doc.text(`Planned completion: ${o.schedule.plannedCompletion ?? "not set"}`);
  doc.text(`Projected completion: ${o.schedule.projectedCompletion ?? "not set"}${o.schedule.delayDays ? ` (${o.schedule.delayDays} days behind plan)` : ""}`);

  if (o.alerts.length) {
    h2("Alerts");
    for (const a of o.alerts) doc.text(`${a.severity.toUpperCase()}: ${a.message}`, { width });
  }

  h2("Budget by category");
  const cw = [width * 0.34, width * 0.16, width * 0.16, width * 0.17, width * 0.17];
  row(["Category", "Budget", "Committed", "Paid", "Remaining"], cw, true);
  for (const c of o.rollup.categories) row([c.name, inr(c.budget), inr(c.committed), inr(c.paid), inr(c.remaining)], cw);

  const unpaid = o.milestones.filter((m) => m.status !== "PAID");
  if (unpaid.length) {
    h2("Payments still to make");
    const mw = [width * 0.5, width * 0.25, width * 0.25];
    row(["Payment", "Due", "Amount"], mw, true);
    for (const m of unpaid) row([m.name, fromDate(m.dueDate) ?? "", inr(m.amount)], mw);
  }

  doc.moveDown(1).fontSize(8).fillColor("#777").text("Figures are calculated from the entries in the dashboard. Check them against your contracts and bills.", left, doc.y, { width });
  doc.end();
  return done;
}
