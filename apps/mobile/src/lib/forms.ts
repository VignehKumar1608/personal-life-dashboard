import { paiseToInput, parseRupees } from "./format";
import { isYmd } from "./more";

/** What a form field holds and how its text becomes API data. Kept free of UI so it can be tested. */
export type FieldType = "text" | "multiline" | "money" | "number" | "int" | "date" | "month" | "select" | "switch" | "numlist" | "textlist";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: [string, string][];
  /** For a select whose option values are numbers (priority 1/2/3). */
  asNumber?: boolean;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  /** Account numbers and similar: blank means "leave as it is" when editing, never "clear it". */
  keepWhenBlank?: boolean;
  defaultValue?: string | boolean;
}

export type Values = Record<string, string | boolean>;
export type Built = { ok: true; body: Record<string, unknown> } | { ok: false; error: string };

export function initialValues(fields: Field[], rec?: Record<string, unknown> | null): Values {
  const v: Values = {};
  for (const f of fields) {
    const raw = rec ? rec[f.key] : undefined;
    if (f.type === "switch") v[f.key] = rec ? !!raw : (f.defaultValue as boolean | undefined) ?? false;
    else if (raw === undefined || raw === null) v[f.key] = rec ? "" : String(f.defaultValue ?? (f.type === "select" ? f.options?.[0]?.[0] ?? "" : ""));
    else if (f.type === "money") v[f.key] = paiseToInput(Number(raw));
    else if (f.type === "date") v[f.key] = String(raw).slice(0, 10);
    else if (f.type === "numlist" || f.type === "textlist") v[f.key] = Array.isArray(raw) ? raw.join(", ") : "";
    else v[f.key] = String(raw);
  }
  return v;
}

export function buildBody(fields: Field[], values: Values, mode: "create" | "edit"): Built {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.type === "switch") {
      body[f.key] = !!values[f.key];
      continue;
    }
    const text = String(values[f.key] ?? "").trim();
    if (!text) {
      if (f.required) return { ok: false, error: `${f.label} is required` };
      if (mode === "edit" && !f.keepWhenBlank) body[f.key] = f.type === "numlist" || f.type === "textlist" ? [] : null;
      continue;
    }
    switch (f.type) {
      case "text":
      case "multiline":
        body[f.key] = text;
        break;
      case "select":
        body[f.key] = f.asNumber ? Number(text) : text;
        break;
      case "money": {
        const p = parseRupees(text);
        if (p === null || Number.isNaN(p)) return { ok: false, error: `${f.label}: enter an amount like 12,500 or 12500.50` };
        body[f.key] = p;
        break;
      }
      case "number":
      case "int": {
        const n = Number(text);
        if (Number.isNaN(n) || (f.type === "int" && !Number.isInteger(n))) return { ok: false, error: `${f.label}: enter ${f.type === "int" ? "a whole number" : "a number"}` };
        body[f.key] = n;
        break;
      }
      case "date":
        if (!isYmd(text)) return { ok: false, error: `${f.label}: pick a date` };
        body[f.key] = text;
        break;
      case "month":
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) return { ok: false, error: `${f.label}: enter a month like 2027-03` };
        body[f.key] = text;
        break;
      case "numlist": {
        const list = text.split(",").map((s) => Number(s.trim()));
        if (list.some((n) => Number.isNaN(n))) return { ok: false, error: `${f.label}: numbers separated by commas, for example 90, 30, 7, 0` };
        body[f.key] = list;
        break;
      }
      case "textlist":
        body[f.key] = text.split(",").map((s) => s.trim()).filter(Boolean);
        break;
    }
  }
  return { ok: true, body };
}

/** Today as YYYY-MM-DD in the device's own time zone. */
export function todayYmd(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
