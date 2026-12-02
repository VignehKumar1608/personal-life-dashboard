import ExcelJS from "exceljs";
import JSZip from "jszip";
import PDFDocument from "pdfkit";
import { describe, expect, it } from "vitest";
import { extractDocumentText, matchSnippet } from "../src/lib/doctext.js";
import { setup } from "./helpers.js";

type T = Awaited<ReturnType<typeof setup>>;

function form(fields: Record<string, string>, file: { name: string; data: Buffer }) {
  const b = "----pldtest";
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="file"; filename="${file.name}"\r\ncontent-type: application/octet-stream\r\n\r\n`), file.data, Buffer.from("\r\n"), Buffer.from(`--${b}--\r\n`));
  return { payload: Buffer.concat(parts), headers: { "content-type": `multipart/form-data; boundary=${b}` } };
}
async function upload(t: T, title: string, file: { name: string; data: Buffer }, category = "other") {
  const { payload, headers } = form({ title, category }, file);
  const res = await t.app.inject({ method: "POST", url: "/documents", payload, headers: { ...headers, cookie: t.cookie() } });
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

const pdf = (text: string) => new Promise<Buffer>((resolve) => {
  const doc = new PDFDocument();
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  doc.on("end", () => resolve(Buffer.concat(chunks)));
  doc.text(text);
  doc.end();
});
const docx = async (text: string) => {
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`);
  return Buffer.from(await z.generateAsync({ type: "nodebuffer" }));
};
const xlsx = async (text: string) => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet("Premiums").addRow([text, 4200]);
  return Buffer.from(await wb.xlsx.writeBuffer());
};

const ready = async () => {
  const t = await setup();
  await t.login();
  return t;
};
const search = async (t: T, q: string) => (await t.call("GET", `/documents?q=${encodeURIComponent(q)}`)).body as { title: string; contentMatch: string | null }[];

describe("reading text from files", () => {
  it("reads PDF, Word, Excel, text and CSV; returns nothing for images", async () => {
    expect(await extractDocumentText("application/pdf", await pdf("Foreclosure letter for the plot loan"))).toContain("Foreclosure letter");
    expect(await extractDocumentText("application/vnd.openxmlformats-officedocument.wordprocessingml.document", await docx("Rent agreement clause"))).toContain("Rent agreement clause");
    const x = await extractDocumentText("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", await xlsx("Term cover premium"));
    expect(x).toContain("Premiums");
    expect(x).toContain("Term cover premium 4200");
    expect(await extractDocumentText("text/csv", Buffer.from("a,b\n1,2"))).toBe("a,b\n1,2");
    expect(await extractDocumentText("image/png", Buffer.from("x"))).toBe("");
  });
  it("makes a snippet around the match", () => {
    expect(matchSnippet("one two three four", "three", 4)).toBe("…two three fou…");
    expect(matchSnippet("nothing here", "zzz")).toBeNull();
  });
});

describe("searching document contents", () => {
  it("finds documents by words inside the file and says where", async () => {
    const t = await ready();
    await upload(t, "Plot papers", { name: "scan1.pdf", data: await pdf("The borrower may request a foreclosure statement after twelve instalments.") });
    await upload(t, "Lease", { name: "lease.docx", data: await docx("Tenant shall pay maintenance charges monthly") });
    await upload(t, "Premium sheet", { name: "premiums.xlsx", data: await xlsx("Critical illness rider") });
    await upload(t, "Notes", { name: "notes.txt", data: Buffer.from("Gold loan renewal needs the original receipt") });

    const a = await search(t, "FORECLOSURE");
    expect(a.map((d) => d.title)).toEqual(["Plot papers"]);
    expect(a[0]!.contentMatch).toContain("foreclosure statement");
    expect((await search(t, "maintenance charges")).map((d) => d.title)).toEqual(["Lease"]);
    expect((await search(t, "illness rider")).map((d) => d.title)).toEqual(["Premium sheet"]);
    expect((await search(t, "original receipt")).map((d) => d.title)).toEqual(["Notes"]);
    expect(await search(t, "not in any file")).toEqual([]);
  });

  it("stores the text encrypted, and only the newest version is searched", async () => {
    const t = await ready();
    const d = (await upload(t, "Agreement", { name: "v1.txt", data: Buffer.from("alpha clause original wording") })).body;
    const raw = await t.prisma.documentVersion.findFirstOrThrow();
    expect(raw.textEnc!.toString("utf8")).not.toContain("alpha");

    const { payload, headers } = form({}, { name: "v2.txt", data: Buffer.from("beta clause revised wording") });
    expect((await t.app.inject({ method: "POST", url: `/documents/${d.id}/versions`, payload, headers: { ...headers, cookie: t.cookie() } })).statusCode).toBe(201);
    expect(await search(t, "alpha")).toEqual([]);
    expect((await search(t, "revised wording")).map((x) => x.title)).toEqual(["Agreement"]);
  });

  it("keeps a file that cannot be read, and still finds it by title; ignores deleted documents", async () => {
    const t = await ready();
    const broken = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    const r = await upload(t, "Unreadable scan", { name: "scan.pdf", data: broken });
    expect(r.status).toBe(201);
    expect((await search(t, "unreadable")).map((x) => x.title)).toEqual(["Unreadable scan"]);

    const g = (await upload(t, "Old", { name: "old.txt", data: Buffer.from("uniqueword here") })).body;
    expect(await search(t, "uniqueword")).toHaveLength(1);
    await t.call("DELETE", `/documents/${g.id}`);
    expect(await search(t, "uniqueword")).toEqual([]);
  });

  it("indexes files stored before search existed", async () => {
    const t = await ready();
    await upload(t, "Legacy", { name: "legacy.txt", data: Buffer.from("legacyterm inside") });
    await t.prisma.documentVersion.updateMany({ data: { textEnc: null, textIndexedAt: null } });
    expect(await search(t, "legacyterm")).toEqual([]);
    expect((await t.call("POST", "/documents/reindex", {})).body).toEqual({ processed: 1, readable: 1, remaining: 0 });
    expect((await search(t, "legacyterm")).map((x) => x.title)).toEqual(["Legacy"]);
  });
});

describe("AI reading of Word and Excel", () => {
  const reading = { summary: "A rent agreement.", items: [{ kind: "amount", label: "Rent", value: "₹25,000", quote: "monthly rent of 25,000" }], missing: [] };
  const model = () => {
    const calls: Record<string, unknown>[] = [];
    return {
      calls,
      messages: { async create(p: Record<string, unknown>) { calls.push(JSON.parse(JSON.stringify(p))); return { id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "tool_use", id: "u", name: "submit_extraction", input: reading }], stop_reason: "tool_use", stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } } as never; } },
    };
  };

  it("sends the text of a Word file, not the file itself", async () => {
    const m = model();
    const t = await setup({ llm: m as never });
    await t.login();
    const d = (await upload(t, "Rent agreement", { name: "rent.docx", data: await docx("The monthly rent of 25,000 is due on the 5th") })).body;
    const r = await t.call("POST", `/documents/${d.id}/extract`, {});
    expect(r.status).toBe(201);
    const content = ((m.calls[0] as { messages: { content: { type: string; text?: string }[] }[] }).messages[0]!.content);
    expect(content.map((c) => c.type)).toEqual(["text", "text"]);
    expect(content[1]!.text).toContain("monthly rent of 25,000");
  });

  it("reads Excel the same way", async () => {
    const m = model();
    const t = await setup({ llm: m as never });
    await t.login();
    const d = (await upload(t, "Premiums", { name: "p.xlsx", data: await xlsx("Critical illness rider") })).body;
    expect((await t.call("POST", `/documents/${d.id}/extract`, {})).status).toBe(201);
    expect(JSON.stringify(m.calls[0])).toContain("Critical illness rider");
  });
});
