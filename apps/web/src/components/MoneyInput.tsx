"use client";

/** Rupee text field; the form reads it back with parseRupees. */
export function MoneyInput({ name, label, required, defaultValue }: { name: string; label: string; required?: boolean; defaultValue?: number | null }) {
  return (
    <label>
      {label}
      <input name={name} inputMode="decimal" placeholder="₹" required={required}
        defaultValue={defaultValue != null ? String(defaultValue / 100) : undefined} />
    </label>
  );
}
