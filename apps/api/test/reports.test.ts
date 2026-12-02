import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { inr } from "../src/reports.js";
import { setup } from "./helpers.js";

const R = (r: number) => r * 100;

describe("inr", () => {
  it("groups digits the Indian way", () => {
    expect(inr(R(1_234_567.5))).toBe("Rs 12,34,567.50");
    expect(inr(0)).toBe("Rs 0.00");
    expect(inr(null)).toBe("—");
  });
});

describe("finance report", () => {
  it("is an Excel workbook with the money picture and no private numbers", async () => {
    const t = await setup();
    await t.login();
    await t.call("POST", "/recurring", { name: "Salary", kind: "INCOME", amount: R(90000), rrule: "FREQ=MONTHLY", startDate: "2026-01-01" });
    await t.call("POST", "/debts", { name: "Card A", category: "PERSONAL_LOAN", lender: "Sample Bank", outstandingPrincipal: R(100000), annualRatePct: 24, emiAmount: R(6000), emiDueDay: 15, accountNumber: "ACC-99998888", notes: "private-note" });
    await t.call("POST", "/policies", { name: "Term cover", provider: "Sample Life", category: "TERM_LIFE", renewalDate: "2027-02-20", premiumAmount: R(27_600), policyNumber: "PN-7766", nominee: "Nominee Person" });
    await t.call("POST", "/savings/goals", { name: "Emergency fund", kind: "emergency_fund", targetAmount: R(600_000), openingAmount: R(100_000) });

    const res = await t.app.inject({ method: "GET", url: "/reports/finance.xlsx", headers: { cookie: t.cookie() } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/finance-report-2027-01-10\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Summary", "Debts", "Cash projection", "Savings goals", "Insurance"]);
    expect(wb.getWorksheet("Summary")!.getRow(2).getCell(2).value).toBe(100000);
    const debt = wb.getWorksheet("Debts")!.getRow(2);
    expect([debt.getCell(1).value, debt.getCell(4).value, debt.getCell(5).value, debt.getCell(6).value]).toEqual(["Card A", 100000, 24, 6000]);
    expect(wb.getWorksheet("Cash projection")!.rowCount).toBeGreaterThan(12);
    expect(wb.getWorksheet("Insurance")!.getRow(2).getCell(5).value).toBe(27600);
    expect(wb.getWorksheet("Savings goals")!.getRow(2).getCell(2).value).toBe(100000);

    const text = wb.worksheets.flatMap((w) => { const out: string[] = []; w.eachRow((r) => r.eachCell((c) => out.push(String(c.value)))); return out; }).join("|");
    for (const secret of ["ACC-99998888", "PN-7766", "Nominee Person", "private-note"]) expect(text).not.toContain(secret);
    expect((await t.prisma.auditLog.findMany({ where: { entity: "financeReport" } })).length).toBe(1);
  });

  it("needs a signed-in owner", async () => {
    const t = await setup();
    expect((await t.call("GET", "/reports/finance.xlsx")).status).toBe(401);
  });
});

describe("construction PDF report", () => {
  it("downloads a PDF", async () => {
    const t = await setup();
    await t.login();
    const pid = (await t.call("POST", "/construction/projects", { name: "Our house", location: "Plot 12", fundsAvailable: R(2_600_000), seedCategories: true })).body.id;
    const categoryId = (await t.call("GET", `/construction/projects/${pid}/categories`)).body[0].id;
    expect((await t.call("POST", `/construction/projects/${pid}/milestones`, { name: "Slab payment", amount: R(250_000), dueDate: "2027-02-01", categoryId })).status).toBe(201);
    const res = await t.app.inject({ method: "GET", url: `/construction/projects/${pid}/report.pdf`, headers: { cookie: t.cookie() } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/pdf");
    expect(res.headers["content-disposition"]).toMatch(/construction-report-2027-01-10\.pdf/);
    const head = res.rawPayload.subarray(0, 5).toString("latin1");
    expect(head).toBe("%PDF-");
    expect(res.rawPayload.subarray(-8).toString("latin1")).toContain("%%EOF");
    expect(res.rawPayload.length).toBeGreaterThan(1500);
    expect((await t.call("GET", `/construction/projects/00000000-0000-4000-8000-000000000000/report.pdf`)).status).toBe(404);
  });
});
