import { Prisma } from "@prisma/client";

/**
 * JSON-safe output: BigInt paise → number, Decimal → number, Date → ISO string.
 * Encrypted columns (`*Enc`) and raw bytes are always dropped.
 */
export function toJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Prisma.Decimal) return value.toNumber();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return undefined;
  if (Array.isArray(value)) return value.map(toJson);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.endsWith("Enc")) continue;
      const j = toJson(v);
      if (j !== undefined) out[k] = j;
    }
    return out;
  }
  return value;
}

export const big = (n: number | null | undefined): bigint | null | undefined =>
  n === null ? null : n === undefined ? undefined : BigInt(n);
