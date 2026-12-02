/** Money arrives from the API as integer paise. */
const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

export const rupees = (paise: number | null | undefined, exact = false) =>
  paise === null || paise === undefined ? "—" : (exact ? inr2 : inr0).format(paise / 100);

/** Compact Indian units: ₹25.9 L, ₹1.2 Cr. */
export function rupeesShort(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "—";
  const r = paise / 100;
  const abs = Math.abs(r);
  if (abs >= 1e7) return `₹${(r / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(r / 1e5).toFixed(2)} L`;
  return inr0.format(r);
}

/** "12,345.50" typed in rupees → paise. Returns null for blanks, NaN for nonsense. */
export function parseRupees(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Number.NaN;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const monthFmt = new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
const dayFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatMonth = (ym: string | null | undefined) => (ym ? monthFmt.format(new Date(`${ym}-01T00:00:00Z`)) : "—");
export const formatDate = (iso: string | null | undefined) => (iso ? dayFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`)) : "—");

export const CATEGORY_LABELS: Record<string, string> = {
  HOME_LOAN: "Home loan", LAND_LOAN: "Land loan", PERSONAL_LOAN: "Personal loan", PRIVATE_FINANCE: "Private finance",
  GOLD_LOAN: "Gold loan", VEHICLE_LOAN: "Vehicle loan", CREDIT_CARD: "Credit card", FAMILY_BORROWING: "Family borrowing",
  INTEREST_ONLY: "Interest-only", OTHER: "Other",
  HEALTH: "Health", TERM_LIFE: "Term life", VEHICLE: "Vehicle", HOME: "Home", PERSONAL_ACCIDENT: "Personal accident",
};
