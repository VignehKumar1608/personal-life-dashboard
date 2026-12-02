import { describe, expect, it } from "vitest";
import { snippet } from "../src/routes/knowledge.js";
import { setup } from "./helpers.js";

const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};

describe("knowledge notes", () => {
  it("creates, reads, edits and deletes a note", async () => {
    const t = await ready();
    const n = (await t.call("POST", "/knowledge", { title: "Home loan checklist", body: "Ask for the foreclosure letter.", tags: ["Loans", "loans", "home"] })).body;
    expect(n).toMatchObject({ title: "Home loan checklist", tags: ["loans", "home"], pinned: false, locked: false });
    expect((await t.call("GET", `/knowledge/${n.id}`)).body.body).toBe("Ask for the foreclosure letter.");
    const e = (await t.call("PATCH", `/knowledge/${n.id}`, { body: "Updated text", pinned: true })).body;
    expect(e).toMatchObject({ body: "Updated text", pinned: true, title: "Home loan checklist" });
    expect((await t.call("DELETE", `/knowledge/${n.id}`)).status).toBe(204);
    expect((await t.call("GET", `/knowledge/${n.id}`)).status).toBe(404);
    expect((await t.call("POST", "/knowledge", { title: " ", body: "x" })).status).toBe(400);
  });

  it("searches title, text and tags and shows where the text matched", async () => {
    const t = await ready();
    await t.call("POST", "/knowledge", { title: "Car service", body: "The insurer wants the invoice within thirty days of the claim.", tags: ["car"] });
    await t.call("POST", "/knowledge", { title: "Passport", body: "Renew nine months before expiry.", tags: ["travel"] });
    const byText = (await t.call("GET", "/knowledge?q=INVOICE")).body;
    expect(byText).toHaveLength(1);
    expect(byText[0].title).toBe("Car service");
    expect(byText[0].snippet).toContain("invoice");
    expect((await t.call("GET", "/knowledge?q=passport")).body).toHaveLength(1);
    expect((await t.call("GET", "/knowledge?q=travel")).body).toHaveLength(1);
    expect((await t.call("GET", "/knowledge?tag=car")).body).toHaveLength(1);
    expect((await t.call("GET", "/knowledge?q=nothing")).body).toHaveLength(0);
  });

  it("lists pinned notes first and counts tags", async () => {
    const t = await ready();
    await t.call("POST", "/knowledge", { title: "A", tags: ["x", "y"] });
    await t.call("POST", "/knowledge", { title: "B", tags: ["x"], pinned: true });
    expect((await t.call("GET", "/knowledge")).body.map((n: { title: string }) => n.title)).toEqual(["B", "A"]);
    expect((await t.call("GET", "/knowledge/tags")).body).toEqual([{ tag: "x", count: 2 }, { tag: "y", count: 1 }]);
  });

  it("keeps a locked note's text encrypted and out of search", async () => {
    const t = await ready();
    const n = (await t.call("POST", "/knowledge", { title: "Router login", body: "hunter2-secret", locked: true, tags: ["home"] })).body;
    expect(n).toMatchObject({ locked: true, body: "hunter2-secret" });
    const raw = await t.prisma.knowledgeNote.findFirstOrThrow();
    expect(raw.body).toBe("");
    expect(raw.bodyEnc?.toString("utf8")).not.toContain("hunter2");
    expect((await t.call("GET", "/knowledge?q=hunter2")).body).toHaveLength(0);
    const list = (await t.call("GET", "/knowledge?q=router")).body;
    expect(list).toHaveLength(1);
    expect(list[0].snippet).toBeNull();
    expect(JSON.stringify(list)).not.toContain("hunter2");

    // Editing the title keeps the text; unlocking moves it to the searchable field.
    await t.call("PATCH", `/knowledge/${n.id}`, { title: "Router admin" });
    expect((await t.call("GET", `/knowledge/${n.id}`)).body.body).toBe("hunter2-secret");
    await t.call("PATCH", `/knowledge/${n.id}`, { locked: false });
    expect((await t.prisma.knowledgeNote.findFirstOrThrow()).bodyEnc).toBeNull();
    expect((await t.call("GET", "/knowledge?q=hunter2")).body).toHaveLength(1);
  });
});

describe("snippet", () => {
  it("centres on the match and trims long text", () => {
    const text = `${"a ".repeat(100)}needle${" b".repeat(100)}`;
    const s = snippet(text, "needle");
    expect(s.startsWith("…")).toBe(true);
    expect(s.endsWith("…")).toBe(true);
    expect(s).toContain("needle");
    expect(s.length).toBeLessThan(160);
    expect(snippet("short note", "")).toBe("short note");
  });
});
