/**
 * Creates the single owner account. There is no public sign-up.
 * Usage: OWNER_EMAIL=you@example.com OWNER_PASSWORD='...' OWNER_NAME='Your name' pnpm --filter @pld/api owner:create [--totp]
 * With --totp it prints an authenticator secret to add to your authenticator app.
 */
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { loadDotEnv, loadEnv } from "../src/env.js";
import { base32Encode, FieldCipher, hashPassword } from "../src/lib/crypto.js";

loadDotEnv();
const env = loadEnv();
const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
const email = process.env.OWNER_EMAIL?.toLowerCase();
const password = process.env.OWNER_PASSWORD;
if (!email || !password || password.length < 12) {
  console.error("Set OWNER_EMAIL and OWNER_PASSWORD (12+ characters).");
  process.exit(1);
}
if ((await prisma.owner.count()) > 0) {
  console.error("An owner already exists. This app has exactly one owner.");
  process.exit(1);
}
const withTotp = process.argv.includes("--totp");
const secret = withTotp ? base32Encode(randomBytes(20)) : null;
await prisma.owner.create({
  data: {
    email,
    displayName: process.env.OWNER_NAME ?? "Owner",
    passwordHash: await hashPassword(password),
    totpSecretEnc: secret ? new FieldCipher(env.DATA_ENCRYPTION_KEY).encrypt(secret) : null,
  },
});
console.log("Owner created.");
if (secret) console.log(`Authenticator secret (add to your app, then keep it safe): ${secret}`);
await prisma.$disconnect();
