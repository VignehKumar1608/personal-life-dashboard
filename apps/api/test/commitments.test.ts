import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

// Test clock: 2027-01-10.
const ready = async () => { const t = await setup(); await t.login(); return t; };

describe("commitments", () => {
  it("lists a monthly bill every month and totals what is paid and left", async () => {
    const t = await ready();
    const eb = (await t.call("POST", "/commitments", { title: "EB bill", category: "eb_bill", amount: 250000, dueDay: 5 })).body;
    await t.call("POST", "/commitments", { title: "Gas", category: "gas", amount: 110000, dueDay: 20 });
    let r = (await t.call("GET", "/commitments?month=2027-01")).body;
    expect(r.items.map((i: { title: string; status: string }) => [i.title, i.status])).toEqual([["EB bill", "overdue"], ["Gas", "due"]]);
    expect(r.totals).toMatchObject({ planned: 360000, paid: 0, remaining: 360000, overdueCount: 1 });

    // The bill came to a different amount than expected.
    expect((await t.call("POST", `/commitments/${eb.id}/pay`, { month: "2027-01", amount: 262500, paidOn: "2027-01-06" })).status).toBe(200);
    r = (await t.call("GET", "/commitments?month=2027-01")).body;
    expect(r.items[0]).toMatchObject({ status: "paid", paidAmount: 262500, paidOn: "2027-01-06" });
    expect(r.totals).toMatchObject({ planned: 372500, paid: 262500, remaining: 110000, paidCount: 1, overdueCount: 0 });
    // Paying January does not pay February.
    expect((await t.call("GET", "/commitments?month=2027-02")).body.items[0].status).toBe("due");
    await t.call("DELETE", `/commitments/${eb.id}/pay?month=2027-01`);
    expect((await t.call("GET", "/commitments?month=2027-01")).body.totals.paid).toBe(0);
  });

  it("places yearly, quarterly and one-off commitments in the right months", async () => {
    const t = await ready();
    await t.call("POST", "/commitments", { title: "Health insurance", category: "insurance", amount: 2400000, frequency: "yearly", anchorMonth: "2026-03", dueDay: 31 });
    await t.call("POST", "/commitments", { title: "School fee", category: "school_fee", amount: 1500000, frequency: "quarterly", anchorMonth: "2026-12" });
    await t.call("POST", "/commitments", { title: "Uniform", frequency: "once", anchorMonth: "2027-06", amount: 500000 });
    const titles = async (m: string) => ((await t.call("GET", `/commitments?month=${m}`)).body.items as { title: string }[]).map((i) => i.title);
    expect(await titles("2027-03")).toEqual(["School fee", "Health insurance"]);
    expect(await titles("2027-01")).toEqual([]);
    expect(await titles("2027-06")).toEqual(["School fee", "Uniform"]);
    expect(await titles("2027-04")).toEqual([]);
    // Day 31 falls on the last day of a short month.
    await t.call("PATCH", `/commitments/${(await t.call("GET", "/commitments?month=2027-03")).body.items[1].id}`, { anchorMonth: "2026-02" });
    expect((await t.call("GET", "/commitments?month=2027-02")).body.items[0].dueDate).toBe("2027-02-28");
  });

  it("keeps switched-off and not-due commitments under others, and validates input", async () => {
    const t = await ready();
    const c = (await t.call("POST", "/commitments", { title: "Magazine", amount: 10000 })).body;
    await t.call("PATCH", `/commitments/${c.id}`, { active: false });
    const r = (await t.call("GET", "/commitments?month=2027-01")).body;
    expect(r.items).toEqual([]);
    expect(r.others.map((o: { title: string }) => o.title)).toEqual(["Magazine"]);
    expect((await t.call("POST", "/commitments", { title: "x", frequency: "yearly" })).status).toBe(400);
    expect((await t.call("POST", "/commitments", { title: "", amount: 1 })).status).toBe(400);
    expect((await t.call("POST", `/commitments/${c.id}/pay`, { month: "2027-01" })).status).toBe(200);
    const y = (await t.call("POST", "/commitments", { title: "Y", frequency: "yearly", anchorMonth: "2027-05" })).body;
    expect((await t.call("POST", `/commitments/${y.id}/pay`, { month: "2027-01" })).status).toBe(400);
    await t.call("DELETE", `/commitments/${c.id}`);
    expect((await t.call("GET", "/commitments?month=2027-01")).body.others.map((o: { title: string }) => o.title)).toEqual(["Y"]);
  });
});
