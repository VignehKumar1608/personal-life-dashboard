/** Calendar months as "YYYY-MM" strings. Pure functions, no time zone involved. */
export type YearMonth = string;

const RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function parseYearMonth(ym: YearMonth): { year: number; month: number } {
  const m = RE.exec(ym);
  if (!m) throw new RangeError(`Invalid year-month "${ym}", expected YYYY-MM`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const { year, month } = parseYearMonth(ym);
  const idx = year * 12 + (month - 1) + n;
  const y = Math.floor(idx / 12);
  const mo = (idx % 12) + 1;
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}`;
}

export function monthsBetween(from: YearMonth, to: YearMonth): number {
  const a = parseYearMonth(from);
  const b = parseYearMonth(to);
  return (b.year - a.year) * 12 + (b.month - a.month);
}
