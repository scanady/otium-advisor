import { monthDate, type Month } from "./engine";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const pct = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

export const money = (n: number) => usd.format(Math.round(n));
export const moneyShort = (n: number) => (Math.abs(n) < 100_000 ? usd.format(Math.round(n)) : usdCompact.format(n));
export const percent = (n: number) => pct.format(n);
export const monthLabel = (m: Month) => monthYear.format(monthDate(m));

/** 59.5 → "59½"; 60.25 → "60¼". */
export function ageLabel(age: number): string {
  const whole = Math.floor(age + 1e-9);
  const frac = Math.round((age - whole) * 4);
  const fracGlyph = ["", "¼", "½", "¾"][frac] ?? "";
  return frac === 4 ? String(whole + 1) : `${whole}${fracGlyph}`;
}
