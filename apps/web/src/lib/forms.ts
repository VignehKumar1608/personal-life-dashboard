import { parseRupees } from "./format";

/** Reads a FormData into an API body: rupee fields → paise, numbers → numbers, blanks dropped. */
export function readForm(form: HTMLFormElement, spec: { money?: string[]; numbers?: string[]; text?: string[] }) {
  const f = new FormData(form);
  const body: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const k of spec.money ?? []) {
    const v = parseRupees(String(f.get(k) ?? ""));
    if (v === null) continue;
    if (Number.isNaN(v)) errors.push(`${k}: enter an amount like 12,500 or 12500.50`);
    else body[k] = v;
  }
  for (const k of spec.numbers ?? []) {
    const raw = String(f.get(k) ?? "").trim();
    if (!raw) continue;
    const n = Number(raw);
    if (Number.isNaN(n)) errors.push(`${k}: enter a number`);
    else body[k] = n;
  }
  for (const k of spec.text ?? []) {
    const raw = String(f.get(k) ?? "").trim();
    if (raw) body[k] = raw;
  }
  return { body, errors };
}
