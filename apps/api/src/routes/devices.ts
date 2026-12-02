import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { audit, HttpError, type Ctx } from "../app.js";
import type { Notifier } from "../notify.js";

const Subscription = z.object({
  endpoint: z.string().url().startsWith("https://"),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

export async function deviceRoutes(app: FastifyInstance, ctx: Ctx, notifier: Notifier) {
  /** Public key the browser needs to subscribe. 404 when push is not set up on this server. */
  app.get("/push/public-key", async () => {
    if (!notifier.enabled || !ctx.env.VAPID_PUBLIC_KEY) throw new HttpError(404, "Push notifications are not set up on this server");
    return { publicKey: ctx.env.VAPID_PUBLIC_KEY };
  });

  app.get("/devices", async () => {
    const rows = await ctx.prisma.device.findMany({ where: { revokedAt: null }, orderBy: { createdAt: "desc" } });
    return rows.map((d) => ({ id: d.id, platform: d.platform, label: d.label, lastSeen: d.lastSeen.toISOString() }));
  });

  /** Register or refresh this browser. The same subscription is stored once. */
  app.post("/devices", async (req, reply) => {
    const b = z.object({ subscription: Subscription, label: z.string().max(80).optional() }).parse(req.body);
    const d = await ctx.prisma.device.upsert({
      where: { pushToken: b.subscription.endpoint },
      create: { ownerId: req.ownerId!, platform: "web", pushToken: b.subscription.endpoint, subscription: b.subscription, label: b.label ?? null },
      update: { subscription: b.subscription, label: b.label ?? undefined, revokedAt: null, lastSeen: ctx.now() },
    });
    await audit(ctx, "register", "device", d.id);
    return reply.code(201).send({ id: d.id });
  });

  /** Register or refresh this Android phone. The FCM token is stored once; a rotated token registers again. */
  app.post("/devices/android", async (req, reply) => {
    const b = z.object({ token: z.string().min(20).max(4096), label: z.string().max(80).optional() }).parse(req.body);
    const d = await ctx.prisma.device.upsert({
      where: { pushToken: b.token },
      create: { ownerId: req.ownerId!, platform: "android", pushToken: b.token, label: b.label ?? null },
      update: { revokedAt: null, lastSeen: ctx.now(), label: b.label ?? undefined },
    });
    await audit(ctx, "register", "device", d.id);
    return reply.code(201).send({ id: d.id });
  });

  app.delete("/devices/:id", async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const d = await ctx.prisma.device.findUnique({ where: { id } });
    if (!d) throw new HttpError(404, "Device not found");
    await ctx.prisma.device.update({ where: { id }, data: { revokedAt: ctx.now() } });
    return reply.code(204).send();
  });

  /** Send a test notification to every registered device. */
  app.post("/push/test", async () => {
    if (!notifier.enabled) throw new HttpError(404, "Push notifications are not set up on this server");
    const devices = await ctx.prisma.device.findMany({ where: { revokedAt: null } });
    let sent = 0;
    for (const d of devices) {
      const r = await notifier.send(d, { title: "Test notification", body: "Reminders will arrive like this.", url: "/reminders", tag: "test" });
      if (r.ok) sent++;
      else if (r.gone) await ctx.prisma.device.update({ where: { id: d.id }, data: { revokedAt: ctx.now() } });
    }
    return { devices: devices.length, sent };
  });
}
