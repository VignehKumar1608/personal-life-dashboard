/** Money arrives from the API as integer paise. */
const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export const rupees = (paise: number | null | undefined) => (paise === null || paise === undefined ? "—" : inr0.format(paise / 100));

/** Compact Indian units: ₹25.89 L, ₹1.25 Cr. */
export function rupeesShort(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "—";
  const r = paise / 100;
  const abs = Math.abs(r);
  if (abs >= 1e7) return `₹${(r / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `₹${(r / 1e5).toFixed(2)} L`;
  return inr0.format(r);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-11" → "Nov 2027"; "2027-11-05" → "5 Nov 2027". Done by hand so it never depends on device locale data. */
export function formatMonth(ym: string | null | undefined): string {
  if (!ym) return "—";
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}

export const CATEGORY_LABELS: Record<string, string> = {
  HOME_LOAN: "Home loan", LAND_LOAN: "Land loan", PERSONAL_LOAN: "Personal loan", PRIVATE_FINANCE: "Private finance",
  GOLD_LOAN: "Gold loan", VEHICLE_LOAN: "Vehicle loan", CREDIT_CARD: "Credit card", FAMILY_BORROWING: "Family borrowing",
  INTEREST_ONLY: "Interest-only", OTHER: "Other",
};
