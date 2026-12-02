import { describe, expect, it } from "vitest";
import { setup } from "./helpers.js";

// Test clock: 2027-01-10.
const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};

describe("tasks", () => {
  it("creates, edits, completes and reopens a task", async () => {
    const t = await ready();
    const r = await t.call("POST", "/tasks", { title: "Collect form 16", dueDate: "2027-01-20", priority: 1 });
    expect(r.status).toBe(201);
    const id = r.body.id;
    expect((await t.call("PATCH", `/tasks/${id}`, { notes: "From HR" })).body).toMatchObject({ notes: "From HR", title: "Collect form 16", priority: 1 });
    expect((await t.call("POST", `/tasks/${id}/complete`)).body).toMatchObject({ status: "DONE" });
    expect((await t.call("GET", "/tasks")).body).toEqual([]);
    expect(((await t.call("GET", "/tasks?status=done")).body as unknown[]).length).toBe(1);
    expect((await t.call("POST", `/tasks/${id}/reopen`)).body).toMatchObject({ status: "OPEN", completedAt: null });
  });

  it("lists open tasks by date with undated last and flags overdue ones", async () => {
    const t = await ready();
    await t.call("POST", "/tasks", { title: "Later", dueDate: "2027-03-01" });
    await t.call("POST", "/tasks", { title: "No date" });
    await t.call("POST", "/tasks", { title: "Late", dueDate: "2027-01-05" });
    const rows = (await t.call("GET", "/tasks")).body as { title: string; overdue: boolean }[];
    expect(rows.map((x) => x.title)).toEqual(["Late", "Later", "No date"]);
    expect(rows.map((x) => x.overdue)).toEqual([true, false, false]);
  });

  it("creates a reminder only when asked, and keeps it in step with the task", async () => {
    const t = await ready();
    const none = (await t.call("POST", "/tasks", { title: "No reminder", dueDate: "2027-02-01" })).body;
    expect(await t.prisma.reminder.count({ where: { sourceType: "task", sourceId: none.id } })).toBe(0);

    const task = (await t.call("POST", "/tasks", { title: "Renew passport", dueDate: "2027-02-01", remind: true })).body;
    const rem = () => t.prisma.reminder.findFirst({ where: { sourceType: "task", sourceId: task.id } });
    expect(await rem()).toMatchObject({ title: "Renew passport", active: true });
    await t.call("PATCH", `/tasks/${task.id}`, { dueDate: "2027-03-01", title: "Renew passport and visa" });
    expect(await rem()).toMatchObject({ title: "Renew passport and visa", active: true });
    expect((await rem())!.dueAt.toISOString().slice(0, 10)).toBe("2027-03-01");
    await t.call("POST", `/tasks/${task.id}/complete`);
    expect((await rem())!.active).toBe(false);
    await t.call("POST", `/tasks/${task.id}/reopen`);
    expect((await rem())!.active).toBe(true);
    await t.call("DELETE", `/tasks/${task.id}`);
    expect((await rem())!.active).toBe(false);
    expect((await t.call("GET", `/tasks/${task.id}`)).status).toBe(404);
  });

  it("validates input", async () => {
    const t = await ready();
    expect((await t.call("POST", "/tasks", { title: "x", remind: true })).status).toBe(400); // reminder needs a date
    expect((await t.call("POST", "/tasks", { title: "x", relatedType: "debt" })).status).toBe(400);
    expect((await t.call("POST", "/tasks", { title: "", dueDate: "2027-01-01" })).status).toBe(400);
    expect((await t.call("POST", "/tasks", { title: "x", dueDate: "01/02/2027" })).status).toBe(400);
    expect((await t.call("POST", "/tasks/11111111-1111-4111-8111-111111111111/complete")).status).toBe(404);
  });

  it("requires sign-in", async () => {
    const t = await setup();
    expect((await t.call("GET", "/tasks")).status).toBe(401);
    expect((await t.call("GET", "/calendar?month=2027-01")).status).toBe(401);
  });
});

describe("calendar", () => {
  it("shows reminders and tasks by day, once per due date, with state", async () => {
    const t = await ready();
    // Reminder with two notifications (7 days before and on the day) for one due date.
    await t.call("POST", "/reminders", { title: "Insurance renewal", dueAt: "2027-01-25", category: "insurance_renewal", offsetsDays: [7, 0] });
    await t.call("POST", "/reminders", { title: "Old bill", dueAt: "2027-01-12", category: "personal", offsetsDays: [0] });
    const task = (await t.call("POST", "/tasks", { title: "Call architect", dueDate: "2027-01-25" })).body;
    const taskWithReminder = (await t.call("POST", "/tasks", { title: "File returns", dueDate: "2027-01-31", remind: true })).body;
    await t.call("POST", `/tasks/${task.id}/complete`);

    t.clock.now = new Date("2027-01-15T05:00:00.000Z"); // the bill's date has passed without being marked done
    const cal = (await t.call("GET", "/calendar?month=2027-01")).body;
    expect(cal.today).toBe("2027-01-15");
    const d25 = cal.days["2027-01-25"] as { kind: string; title: string; state: string }[];
    expect(d25.map((i) => `${i.kind}:${i.title}:${i.state}`).sort()).toEqual(["reminder:Insurance renewal:pending", "task:Call architect:done"]);
    expect(cal.days["2027-01-12"][0]).toMatchObject({ title: "Old bill", overdue: true });
    // A task that has its own reminder appears once, as the task.
    expect(cal.days["2027-01-31"].map((i: { kind: string }) => i.kind)).toEqual(["task"]);
    expect(taskWithReminder.id).toBeTruthy();
    expect(cal.next).toBe("2027-02");
    expect(cal.prev).toBe("2026-12");
    expect(cal.overdueTasks).toBe(0);
  });

  it("marks a reminder done through its notification and reflects that", async () => {
    const t = await ready();
    await t.call("POST", "/reminders", { title: "Pay card", dueAt: "2027-01-12", category: "card_payment", offsetsDays: [0] });
    const first = (await t.call("GET", "/calendar?month=2027-01")).body.days["2027-01-12"][0];
    await t.call("POST", `/occurrences/${first.occurrenceId}/complete`);
    expect((await t.call("GET", "/calendar?month=2027-01")).body.days["2027-01-12"][0]).toMatchObject({ state: "done", overdue: false });
  });

  it("counts overdue tasks from any month and rejects a bad month", async () => {
    const t = await ready();
    await t.call("POST", "/tasks", { title: "Ancient", dueDate: "2026-06-01" });
    expect((await t.call("GET", "/calendar?month=2027-02")).body.overdueTasks).toBe(1);
    expect((await t.call("GET", "/calendar?month=2027-13")).status).toBe(400);
  });

  it("puts open tasks on the dashboard", async () => {
    const t = await ready();
    await t.call("POST", "/tasks", { title: "Overdue one", dueDate: "2027-01-02" });
    await t.call("POST", "/tasks", { title: "Fine", dueDate: "2027-02-02" });
    const s = (await t.call("GET", "/dashboard/summary")).body;
    expect(s.tasks).toMatchObject({ open: 2, overdue: 1 });
    expect(s.tasks.next[0]).toMatchObject({ title: "Overdue one", overdue: true });
  });
});
