import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";

const Tags = z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).transform((t) => [...new Set(t)]);
const NoteInput = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(50_000).default(""),
  tags: Tags.default([]),
  pinned: z.boolean().default(false),
  locked: z.boolean().default(false),
});

type Note = NonNullable<Awaited<ReturnType<Ctx["prisma"]["knowledgeNote"]["findFirst"]>>>;

/** A short piece of text around the first match, so a result shows why it matched. */
export function snippet(text: string, q: string, width = 60): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const at = q ? flat.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return flat.slice(0, width * 2) + (flat.length > width * 2 ? "…" : "");
  const start = Math.max(0, at - width);
  const end = Math.min(flat.length, at + q.length + width);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}

export async function knowledgeRoutes(app: FastifyInstance, ctx: Ctx) {
  const bodyOf = (n: Note) => (n.locked ? ctx.cipher.decrypt(n.bodyEnc) ?? "" : n.body);
  const full = (n: Note) => ({ id: n.id, title: n.title, body: bodyOf(n), tags: n.tags, pinned: n.pinned, locked: n.locked, createdAt: n.createdAt, updatedAt: n.updatedAt });
  const find = async (id: string) => {
    const n = await ctx.prisma.knowledgeNote.findFirst({ where: { id, deletedAt: null } });
    if (!n) throw new HttpError(404, "Note not found");
    return n;
  };
  const stored = (b: { body?: string; locked?: boolean }) =>
    b.locked ? { body: "", bodyEnc: ctx.cipher.encrypt(b.body ?? ""), locked: true } : { body: b.body ?? "", bodyEnc: null, locked: false };

  /** Notes, pinned first then newest. q searches title, tags and (unlocked) text. */
  app.get("/knowledge", async (req) => {
    const q = z.object({ q: z.string().trim().max(100).optional(), tag: z.string().trim().toLowerCase().max(40).optional() }).parse(req.query);
    const rows = await ctx.prisma.knowledgeNote.findMany({
      where: {
        deletedAt: null,
        ...(q.tag ? { tags: { has: q.tag } } : {}),
        ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { body: { contains: q.q, mode: "insensitive" } }, { tags: { has: q.q.toLowerCase() } }] } : {}),
      },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: 200,
    });
    return rows.map((n) => ({
      id: n.id, title: n.title, tags: n.tags, pinned: n.pinned, locked: n.locked, updatedAt: n.updatedAt,
      snippet: n.locked ? null : snippet(n.body, q.q ?? ""),
    }));
  });

  app.get("/knowledge/tags", async () => {
    const rows = await ctx.prisma.knowledgeNote.findMany({ where: { deletedAt: null }, select: { tags: true } });
    const counts = new Map<string, number>();
    for (const r of rows) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  });

  app.get("/knowledge/:id", async (req) => {
    const n = await find((req.params as { id: string }).id);
    if (n.locked) await audit(ctx, "read", "knowledge_note", n.id);
    return full(n);
  });

  app.post("/knowledge", async (req, reply) => {
    const b = NoteInput.parse(req.body);
    const n = await ctx.prisma.knowledgeNote.create({ data: { title: b.title, tags: b.tags, pinned: b.pinned, ...stored(b) } });
    await audit(ctx, "create", "knowledge_note", n.id);
    return reply.code(201).send(full(n));
  });

  app.patch("/knowledge/:id", async (req) => {
    const id = (req.params as { id: string }).id;
    const cur = await find(id);
    const b = NoteInput.partial().parse(req.body);
    const locked = b.locked ?? cur.locked;
    const data: Record<string, unknown> = {};
    if (b.title !== undefined) data.title = b.title;
    if (b.tags !== undefined) data.tags = b.tags;
    if (b.pinned !== undefined) data.pinned = b.pinned;
    // Changing the text or the lock re-stores the text in the right place.
    if (b.body !== undefined || b.locked !== undefined) Object.assign(data, stored({ body: b.body ?? bodyOf(cur), locked }));
    const n = await ctx.prisma.knowledgeNote.update({ where: { id }, data });
    await audit(ctx, "update", "knowledge_note", id);
    return full(n);
  });

  app.delete("/knowledge/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await find(id);
    await ctx.prisma.knowledgeNote.update({ where: { id }, data: { deletedAt: ctx.now() } });
    await audit(ctx, "delete", "knowledge_note", id);
    return reply.code(204).send();
  });
}
