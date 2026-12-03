import { createHash, randomUUID } from "node:crypto";
import multipart from "@fastify/multipart";
import type { Document, DocumentVersion, Prisma } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import { AI_NOT_SET_UP, isLlmServiceError, llmFailureText, makeLlm, type LlmClient } from "../advisor/advisor.js";
import { modelName } from "../env.js";
import { AI_READABLE, extractFromFile, ExtractionFailed, type ExtractionBody } from "../advisor/extract.js";
import { checkFileContent, cleanFileName, extensionOf, FILE_TYPES } from "../lib/files.js";
import { fromDate, toDate } from "../lib/dates.js";
import { extractDocumentText, matchSnippet } from "../lib/doctext.js";
import { toJson } from "../lib/serialize.js";
import { upsertSourced } from "../reminders.js";

export const CATEGORIES = [
  "loan_agreement", "loan_statement", "property", "construction_plan", "insurance_policy", "insurance_receipt", "medical_report",
  "prescription", "employment", "salary_slip", "tax", "identity", "warranty", "note", "other",
] as const;
/** Never sent to the AI unless the owner says so for that request. */
const SENSITIVE = new Set<string>(["medical_report", "prescription", "identity"]);

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const tags = z.array(z.string().trim().min(1).max(40)).max(20);
const ImportantDate = z.object({ id: z.string().min(1).max(64).default(() => randomUUID()), label: z.string().trim().min(1).max(120), date: ymd, remind: z.boolean().default(false) });
type ImportantDate = z.infer<typeof ImportantDate>;

const Meta = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(4000).nullish(),
  relatedPerson: z.string().trim().max(120).nullish(),
  tags: tags.default([]),
  expiryDate: ymd.nullish(),
});
const Patch = Meta.partial().extend({ importantDates: z.array(ImportantDate).max(50).optional() });
const LinkInput = z.object({ entityType: z.enum(["debt", "policy", "construction_project"]), entityId: z.string().uuid() });

type Full = Document & { versions: DocumentVersion[] };

const OFFICE_TYPES = new Set([FILE_TYPES.docx!, FILE_TYPES.xlsx!]);

function view(d: Full) {
  const versions = [...d.versions].sort((a, b) => b.version - a.version);
  const { versions: _v, ...doc } = d;
  return {
    ...(toJson(doc) as object),
    current: versions[0] ? { version: versions[0].version, fileName: versions[0].fileName, mimeType: versions[0].mimeType, sizeBytes: versions[0].sizeBytes, uploadedAt: versions[0].uploadedAt.toISOString() } : null,
    versions: versions.map((v) => ({ version: v.version, fileName: v.fileName, mimeType: v.mimeType, sizeBytes: v.sizeBytes, sha256: v.sha256, uploadedAt: v.uploadedAt.toISOString() })),
  };
}

export async function syncDocumentReminders(ctx: Ctx, d: { id: string; title: string; expiryDate: Date | null; importantDates: unknown; deletedAt: Date | null }) {
  const live = !d.deletedAt;
  await upsertSourced(ctx, "document", d.id, live && d.expiryDate ? {
    title: `${d.title} expires`, category: "document_expiry", dueAt: fromDate(d.expiryDate)!, rrule: null, offsetsDays: [30, 0], priority: 2,
  } : null);
  const dates = (Array.isArray(d.importantDates) ? d.importantDates : []) as ImportantDate[];
  for (const x of dates) {
    await upsertSourced(ctx, "document_date", `${d.id}:${x.id}`, live && x.remind ? {
      title: `${d.title}: ${x.label}`, category: "document_expiry", dueAt: x.date, rrule: null, offsetsDays: [7, 0], priority: 2,
    } : null);
  }
  // Dates that were removed lose their reminder.
  const old = await ctx.prisma.reminder.findMany({ where: { sourceType: "document_date", sourceId: { startsWith: `${d.id}:` }, active: true } });
  const keep = new Set(dates.filter((x) => x.remind).map((x) => `${d.id}:${x.id}`));
  for (const r of old) if (!keep.has(r.sourceId!) || !live) await upsertSourced(ctx, "document_date", r.sourceId!, null);
}

async function load(ctx: Ctx, id: string): Promise<Full> {
  const d = await ctx.prisma.document.findFirst({ where: { id, deletedAt: null }, include: { versions: true } });
  if (!d) throw new HttpError(404, "Document not found");
  return d;
}

interface Upload { fields: Record<string, string>; file: { name: string; ext: string; data: Buffer } }

export async function documentRoutes(app: FastifyInstance, ctx: Ctx, opts: { client?: LlmClient } = {}) {
  const client = opts.client ?? makeLlm(ctx.env);
  const maxBytes = ctx.env.MAX_UPLOAD_MB * 1024 * 1024;
  await app.register(multipart, { limits: { fileSize: maxBytes, files: 1, fields: 20, parts: 25 } });

  async function readUpload(req: import("fastify").FastifyRequest, needFile = true): Promise<Upload | { fields: Record<string, string>; file: null }> {
    if (!req.isMultipart()) throw new HttpError(415, "Send the file as a form upload");
    const fields: Record<string, string> = {};
    let file: Upload["file"] | null = null;
    try {
      for await (const part of req.parts()) {
        if (part.type === "field") fields[part.fieldname] = String(part.value);
        else {
          const data = await part.toBuffer();
          const name = cleanFileName(part.filename);
          file = { name, ext: extensionOf(name), data };
        }
      }
    } catch (e) {
      if ((e as { code?: string }).code === "FST_REQ_FILE_TOO_LARGE") throw new HttpError(413, `Files can be at most ${ctx.env.MAX_UPLOAD_MB} MB`);
      throw e;
    }
    if (!file) {
      if (needFile) throw new HttpError(400, "Choose a file to upload");
      return { fields, file: null };
    }
    if (!FILE_TYPES[file.ext]) throw new HttpError(415, "Allowed files: PDF, images (png, jpg, webp), Word (docx), Excel (xlsx), text, csv");
    const bad = checkFileContent(file.ext, file.data);
    if (bad) throw new HttpError(415, bad);
    return { fields, file };
  }

  /** Reads the file's text for search. A file that cannot be read stays uploaded and is simply not searchable by content. */
  async function indexVersion(id: string, mime: string, data: Buffer) {
    let text = "";
    try {
      text = await extractDocumentText(mime, data);
    } catch {
      text = "";
    }
    await ctx.prisma.documentVersion.update({ where: { id }, data: { textEnc: ctx.cipher.encrypt(text), textIndexedAt: ctx.now() } });
  }

  /** Content matches for a search: the newest version of each document, decrypted one at a time so memory stays flat. */
  async function contentMatches(q: string): Promise<Map<string, string>> {
    const rows = await ctx.prisma.documentVersion.findMany({
      where: { textEnc: { not: null }, document: { deletedAt: null } },
      select: { documentId: true, version: true, textEnc: true },
      orderBy: [{ documentId: "asc" }, { version: "desc" }],
      take: 3000,
    });
    const hits = new Map<string, string>();
    const seen = new Set<string>();
    for (const r of rows) {
      if (seen.has(r.documentId)) continue; // newest version only
      seen.add(r.documentId);
      const text = ctx.cipher.decrypt(Buffer.from(r.textEnc!));
      const snip = text ? matchSnippet(text, q) : null;
      if (snip) hits.set(r.documentId, snip);
    }
    return hits;
  }

  async function addVersion(doc: Full, file: Upload["file"]) {
    const sha = createHash("sha256").update(file.data).digest("hex");
    if (doc.versions.some((v) => v.sha256 === sha)) throw new HttpError(409, "This exact file is already stored for this document");
    const key = await ctx.files.put(file.data);
    const next = Math.max(0, ...doc.versions.map((v) => v.version)) + 1;
    try {
      const v = await ctx.prisma.documentVersion.create({
        data: { documentId: doc.id, version: next, storageKey: key, fileName: file.name, mimeType: FILE_TYPES[file.ext]!, sizeBytes: file.data.length, sha256: sha },
      });
      await indexVersion(v.id, v.mimeType, file.data);
      return v;
    } catch (e) {
      await ctx.files.remove(key);
      throw e;
    }
  }

  const parseTags = (s: string | undefined) => (s ?? "").split(",").map((t) => t.trim()).filter(Boolean);

  // ---------- list and search ----------
  app.get("/documents", async (req) => {
    const q = z.object({ q: z.string().max(200).optional(), category: z.enum(CATEGORIES).optional(), tag: z.string().max(40).optional(), expiringInDays: z.coerce.number().int().min(0).max(3650).optional() }).parse(req.query);
    const where: Prisma.DocumentWhereInput = { deletedAt: null };
    if (q.category) where.category = q.category;
    if (q.tag) where.tags = { has: q.tag };
    let hits = new Map<string, string>();
    if (q.q) {
      const t = q.q.trim();
      hits = t.length >= 2 ? await contentMatches(t) : hits;
      where.OR = [
        { title: { contains: t, mode: "insensitive" } }, { description: { contains: t, mode: "insensitive" } },
        { relatedPerson: { contains: t, mode: "insensitive" } }, { tags: { has: t.toLowerCase() } },
        { versions: { some: { fileName: { contains: t, mode: "insensitive" } } } },
        ...(hits.size ? [{ id: { in: [...hits.keys()] } }] : []),
      ];
    }
    if (q.expiringInDays !== undefined) {
      const today = ctx.now().toISOString().slice(0, 10);
      const end = new Date(toDate(today).getTime() + q.expiringInDays * 86_400_000);
      where.expiryDate = { not: null, lte: end };
    }
    const rows = await ctx.prisma.document.findMany({ where, include: { versions: true }, orderBy: { uploadedAt: "desc" }, take: 200 });
    return rows.map((d) => ({ ...view(d), contentMatch: hits.get(d.id) ?? null }));
  });

  /** Reads the text of files stored before search existed, or whose reading failed earlier. */
  app.post("/documents/reindex", async () => {
    const todo = await ctx.prisma.documentVersion.findMany({ where: { textIndexedAt: null, document: { deletedAt: null } }, take: 200, orderBy: { uploadedAt: "desc" } });
    let readable = 0;
    for (const v of todo) {
      await indexVersion(v.id, v.mimeType, await ctx.files.get(v.storageKey));
      const row = await ctx.prisma.documentVersion.findUniqueOrThrow({ where: { id: v.id }, select: { textEnc: true } });
      if (row.textEnc) readable++;
    }
    const remaining = await ctx.prisma.documentVersion.count({ where: { textIndexedAt: null, document: { deletedAt: null } } });
    return { processed: todo.length, readable, remaining };
  });

  // ---------- create ----------
  app.post("/documents", async (req, reply) => {
    const { fields, file } = (await readUpload(req)) as Upload;
    const m = Meta.parse({ ...fields, tags: parseTags(fields.tags), description: fields.description || null, relatedPerson: fields.relatedPerson || null, expiryDate: fields.expiryDate || null });
    const doc = await ctx.prisma.document.create({
      data: { title: m.title, category: m.category, description: m.description, relatedPerson: m.relatedPerson, tags: m.tags.map((t) => t.toLowerCase()), expiryDate: m.expiryDate ? toDate(m.expiryDate) : null },
      include: { versions: true },
    });
    try {
      await addVersion(doc, file);
    } catch (e) {
      await ctx.prisma.document.delete({ where: { id: doc.id } });
      throw e;
    }
    await syncDocumentReminders(ctx, doc);
    await audit(ctx, "create", "document", doc.id);
    return reply.code(201).send(view(await load(ctx, doc.id)));
  });

  app.get("/documents/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    const d = await load(ctx, id);
    const [links, ex] = await Promise.all([
      ctx.prisma.documentLink.findMany({ where: { documentId: id } }),
      ctx.prisma.documentExtraction.findMany({ where: { documentId: id }, orderBy: { createdAt: "desc" }, select: { id: true, status: true, createdAt: true, versionId: true } }),
    ]);
    return { ...view(d), links: toJson(links), extractions: toJson(ex) };
  });

  app.patch("/documents/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    await load(ctx, id);
    const b = Patch.parse(req.body);
    const d = await ctx.prisma.document.update({
      where: { id },
      data: {
        title: b.title, category: b.category, description: b.description, relatedPerson: b.relatedPerson,
        tags: b.tags?.map((t) => t.toLowerCase()),
        expiryDate: b.expiryDate === undefined ? undefined : b.expiryDate ? toDate(b.expiryDate) : null,
        importantDates: b.importantDates as unknown as Prisma.InputJsonValue | undefined,
      },
      include: { versions: true },
    });
    await syncDocumentReminders(ctx, d);
    await audit(ctx, "update", "document", id, { fields: Object.keys(b) });
    return view(d);
  });

  app.delete("/documents/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await load(ctx, id);
    const d = await ctx.prisma.document.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await syncDocumentReminders(ctx, d);
    await audit(ctx, "delete", "document", id);
    return reply.code(204).send();
  });

  // ---------- versions and files ----------
  app.post("/documents/:id/versions", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const doc = await load(ctx, id);
    const { file } = (await readUpload(req)) as Upload;
    const v = await addVersion(doc, file);
    await audit(ctx, "new-version", "document", id, { version: v.version });
    return reply.code(201).send(view(await load(ctx, id)));
  });

  app.get("/documents/:id/versions/:n/file", async (req, reply) => {
    const { id, n } = req.params as { id: string; n: string };
    const { inline } = z.object({ inline: z.enum(["1"]).optional() }).parse(req.query);
    await load(ctx, id);
    const v = await ctx.prisma.documentVersion.findUnique({ where: { documentId_version: { documentId: id, version: Number(n) } } });
    if (!v) throw new HttpError(404, "Version not found");
    let data: Buffer;
    try {
      data = await ctx.files.get(v.storageKey);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new HttpError(410, "This file is no longer on the server (the free host clears its disk on restart). Upload it again.");
      throw e;
    }
    await audit(ctx, "download", "document", id, { version: v.version });
    const safeInline = inline === "1" && (v.mimeType === "application/pdf" || v.mimeType.startsWith("image/"));
    return reply
      .header("content-type", v.mimeType)
      .header("content-disposition", `${safeInline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(v.fileName)}`)
      .header("x-content-type-options", "nosniff")
      .header("cache-control", "private, no-store")
      .header("content-security-policy", "sandbox; default-src 'none'")
      .send(data);
  });

  // ---------- links to other records ----------
  app.post("/documents/:id/links", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await load(ctx, id);
    const b = LinkInput.parse(req.body);
    const exists =
      b.entityType === "debt" ? await ctx.prisma.debt.findFirst({ where: { id: b.entityId, deletedAt: null } })
      : b.entityType === "policy" ? await ctx.prisma.insurancePolicy.findFirst({ where: { id: b.entityId, deletedAt: null } })
      : await ctx.prisma.constructionProject.findFirst({ where: { id: b.entityId, deletedAt: null } });
    if (!exists) throw new HttpError(404, "That record does not exist");
    if (await ctx.prisma.documentLink.findFirst({ where: { documentId: id, entityType: b.entityType, entityId: b.entityId } })) throw new HttpError(409, "Already linked");
    const l = await ctx.prisma.documentLink.create({ data: { documentId: id, entityType: b.entityType, entityId: b.entityId, debtId: b.entityType === "debt" ? b.entityId : null } });
    return reply.code(201).send(toJson(l));
  });

  app.delete("/documents/:id/links/:linkId", async (req, reply) => {
    const { id, linkId } = req.params as { id: string; linkId: string };
    await ctx.prisma.documentLink.deleteMany({ where: { id: linkId, documentId: id } });
    return reply.code(204).send();
  });

  /** Documents attached to one record (debt, policy, construction project). */
  app.get("/documents-for/:entityType/:entityId", async (req) => {
    const { entityType, entityId } = req.params as { entityType: string; entityId: string };
    const rows = await ctx.prisma.document.findMany({ where: { deletedAt: null, links: { some: { entityType, entityId } } }, include: { versions: true }, orderBy: { uploadedAt: "desc" } });
    return rows.map(view);
  });

  // ---------- AI reading (drafts only) ----------
  app.post("/documents/:id/extract", async (req, reply) => {
    if (!client) throw new HttpError(503, `The AI reader is not set up. ${AI_NOT_SET_UP}`);
    const id = (req.params as { id: string }).id;
    const b = z.object({ allowSensitive: z.boolean().default(false) }).parse(req.body ?? {});
    const doc = await load(ctx, id);
    if (SENSITIVE.has(doc.category) && !b.allowSensitive) {
      throw new HttpError(403, "This is a health or identity document. It is only sent to the AI if you explicitly allow it for this request.");
    }
    const v = [...doc.versions].sort((a, c) => c.version - a.version)[0]!;
    const office = OFFICE_TYPES.has(v.mimeType);
    if (!AI_READABLE.has(v.mimeType) && !office) throw new HttpError(415, "The AI can read PDFs, images, Word, Excel and text files.");
    if (v.sizeBytes > 20 * 1024 * 1024) throw new HttpError(413, "This file is too large for the AI reader (20 MB)");
    let mime = v.mimeType;
    let data = await ctx.files.get(v.storageKey);
    if (office) {
      // Word and Excel are converted to plain text here and sent as text, never as the original file.
      let text = "";
      try { text = await extractDocumentText(mime, data); } catch { text = ""; }
      if (!text) throw new HttpError(422, "No readable text could be found in this file.");
      data = Buffer.from(text, "utf8");
      mime = "text/plain";
    }
    try {
      const body = await extractFromFile({ client, model: modelName(ctx.env), mime, data, title: doc.title });
      const row = await ctx.prisma.documentExtraction.create({ data: { documentId: id, versionId: v.id, bodyEnc: ctx.cipher.encrypt(JSON.stringify(body))! } });
      await audit(ctx, "ai-extract", "document", id, { version: v.version, sensitive: SENSITIVE.has(doc.category) });
      return reply.code(201).send({ id: row.id, status: row.status, createdAt: row.createdAt.toISOString(), ...body });
    } catch (e) {
      if (e instanceof ExtractionFailed) throw new HttpError(502, e.message);
      if (isLlmServiceError(e)) { req.log.warn({ err: e }, "model call failed"); throw new HttpError(502, llmFailureText(e)); }
      throw e;
    }
  });

  const loadExtraction = async (docId: string, eid: string) => {
    const e = await ctx.prisma.documentExtraction.findFirst({ where: { id: eid, documentId: docId } });
    if (!e) throw new HttpError(404, "Reading not found");
    return { row: e, body: JSON.parse(ctx.cipher.decrypt(e.bodyEnc)!) as ExtractionBody };
  };

  app.get("/documents/:id/extractions/:eid", async (req) => {
    const { id, eid } = req.params as { id: string; eid: string };
    await load(ctx, id);
    const { row, body } = await loadExtraction(id, eid);
    return { id: row.id, status: row.status, createdAt: row.createdAt.toISOString(), ...body };
  });

  /**
   * Accept or reject one extracted item. Accepting a date fills only this document's own dates
   * (expiry or important dates). Amounts, rates and references are only marked as verified: they are
   * never written into loans, policies or any other financial record.
   */
  app.post("/documents/:id/extractions/:eid/items/:itemId", async (req) => {
    const { id, eid, itemId } = req.params as { id: string; eid: string; itemId: string };
    const b = z.object({ state: z.enum(["accepted", "rejected"]), remind: z.boolean().default(false) }).parse(req.body);
    const doc = await load(ctx, id);
    const { row, body } = await loadExtraction(id, eid);
    const item = body.items.find((i) => i.id === itemId);
    if (!item) throw new HttpError(404, "Item not found");
    if (item.state !== "draft") throw new HttpError(409, `Already ${item.state}`);
    item.state = b.state;
    const applied: string[] = [];
    if (b.state === "accepted" && item.kind === "expiry_date") {
      await ctx.prisma.document.update({ where: { id }, data: { expiryDate: toDate(item.value) } });
      applied.push("expiry date");
    } else if (b.state === "accepted" && (["date", "renewal_date", "due_date"] as string[]).includes(item.kind)) {
      const dates = (Array.isArray(doc.importantDates) ? doc.importantDates : []) as ImportantDate[];
      dates.push({ id: randomUUID(), label: item.label, date: item.value, remind: b.remind });
      await ctx.prisma.document.update({ where: { id }, data: { importantDates: dates as unknown as Prisma.InputJsonValue } });
      applied.push("important date");
    }
    const fresh = await ctx.prisma.document.findUniqueOrThrow({ where: { id } });
    if (applied.length) await syncDocumentReminders(ctx, fresh);
    const done = body.items.every((i) => i.state !== "draft");
    await ctx.prisma.documentExtraction.update({ where: { id: row.id }, data: { bodyEnc: ctx.cipher.encrypt(JSON.stringify(body))!, status: done ? "REVIEWED" : "DRAFT" } });
    await audit(ctx, b.state === "accepted" ? "accept" : "reject", "documentExtraction", eid, { kind: item.kind, applied });
    return { item, applied, status: done ? "REVIEWED" : "DRAFT" };
  });
}
