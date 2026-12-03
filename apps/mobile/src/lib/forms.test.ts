import { describe, expect, it } from "vitest";
import { buildBody, initialValues, type Field } from "./forms";
import { paiseToInput, parseRupees } from "./format";

const fields: Field[] = [
  { key: "name", label: "Name", type: "text", required: true },
  { key: "amount", label: "Amount", type: "money", required: true },
  { key: "rate", label: "Rate", type: "number" },
  { key: "day", label: "Due day", type: "int" },
  { key: "on", label: "Date", type: "date" },
  { key: "priority", label: "Priority", type: "select", options: [["1", "High"], ["2", "Normal"]], asNumber: true },
  { key: "offsets", label: "Reminders", type: "numlist" },
  { key: "acct", label: "Account", type: "text", keepWhenBlank: true },
  { key: "remind", label: "Remind", type: "switch" },
];

describe("buildBody", () => {
  it("turns typed values into API data", () => {
    const r = buildBody(fields, { name: " Land loan ", amount: "12,500.50", rate: "11.8", day: "5", on: "2027-03-15", priority: "1", offsets: "30, 7, 0", acct: "", remind: true }, "create");
    expect(r).toEqual({ ok: true, body: { name: "Land loan", amount: 1250050, rate: 11.8, day: 5, on: "2027-03-15", priority: 1, offsets: [30, 7, 0], remind: true } });
  });
  it("requires required fields", () => {
    expect(buildBody(fields, { name: "", amount: "1" }, "create")).toEqual({ ok: false, error: "Name is required" });
  });
  it("rejects bad numbers, dates and amounts", () => {
    const base = { name: "x", amount: "10" };
    expect(buildBody(fields, { ...base, amount: "abc" }, "create").ok).toBe(false);
    expect(buildBody(fields, { ...base, day: "1.5" }, "create").ok).toBe(false);
    expect(buildBody(fields, { ...base, on: "2027-02-30" }, "create").ok).toBe(false);
    expect(buildBody(fields, { ...base, offsets: "1, x" }, "create").ok).toBe(false);
  });
  it("when editing, blank optional fields clear but secret ones are kept", () => {
    const r = buildBody(fields, { name: "x", amount: "10", rate: "", acct: "", offsets: "" }, "edit");
    expect(r).toEqual({ ok: true, body: { name: "x", amount: 1000, rate: null, day: null, on: null, priority: null, offsets: [], remind: false } });
  });
});

describe("initialValues", () => {
  it("fills a form from a record and from defaults", () => {
    const v = initialValues(fields, { name: "A", amount: 1250050, on: "2027-03-15T00:00:00.000Z", offsets: [30, 7], remind: true, priority: 2 });
    expect(v).toMatchObject({ name: "A", amount: "12500.5", on: "2027-03-15", offsets: "30, 7", remind: true, priority: "2", rate: "" });
    expect(initialValues(fields).priority).toBe("1");
  });
});

describe("rupee text", () => {
  it("round-trips", () => {
    expect(parseRupees("₹1,25,000")).toBe(12500000);
    expect(paiseToInput(12500000)).toBe("125000");
    expect(paiseToInput(1250050)).toBe("12500.5");
  });
});

import { contributionBody, nextYear, reminderBody } from "./modules";
describe("module helpers", () => {
  it("reminder body always includes the day itself and maps a blank repeat to null", () => {
    expect(reminderBody({ title: "x", offsetsDays: [7, 1], rrule: "" })).toEqual({ title: "x", offsetsDays: [7, 1, 0], rrule: null });
    expect(reminderBody({ title: "x", rrule: "FREQ=YEARLY" })).toMatchObject({ offsetsDays: [0], rrule: "FREQ=YEARLY" });
  });
  it("withdrawals are negative contributions", () => {
    expect(contributionBody({ amount: 500000, direction: "withdraw", month: "2027-03" })).toEqual({ amount: -500000, month: "2027-03" });
    expect(contributionBody({ amount: 500000, direction: "add" })).toEqual({ amount: 500000 });
  });
  it("next renewal is a year on", () => expect(nextYear("2027-03-15")).toBe("2028-03-15"));
});
