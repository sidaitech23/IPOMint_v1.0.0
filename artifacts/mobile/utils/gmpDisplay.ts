/** Normalize current and legacy API shapes without turning absence into zero. */
export function readGmp(input: unknown): { value: number | null; percent: number | null } {
  const record = (v: unknown): Record<string, unknown> | null =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
  const finite = (v: unknown): number | null => {
    if (typeof v !== "number" && typeof v !== "string") return null;
    if (typeof v === "string" && !v.trim()) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const row = record(input) ?? {};
  const rich = record(row.gmpData) ?? record(row.gmp);
  const value = Object.prototype.hasOwnProperty.call(row, "gmpValue")
    ? finite(row.gmpValue)
    : finite(rich ? rich.value : row.gmp);
  // A scalar compatibility percentage of zero does not establish a missing percentage.
  const percent = value === null ? null : finite(rich ? rich.percent : row.gmpPercent);
  return { value, percent };
}
