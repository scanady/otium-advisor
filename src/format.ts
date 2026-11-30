import { monthDate, type Month } from "./engine";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdK = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 0 });
const usdM = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const monthYearLong = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const pct = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

export const money = (n: number) => usd.format(Math.round(n));
/** $90,000 below 100k, $300K below 1M, $1.43M above. */
export const moneyShort = (n: number) => (Math.abs(n) < 100_000 ? usd.format(Math.round(n)) : Math.abs(n) < 999_500 ? usdK.format(n) : usdM.format(n));
/** Rounded for sentences: $8,050 below $10K, then $51K, $1.43M. */
export const moneyRound = (n: number) => (Math.abs(n) < 9_995 ? usd.format(Math.round(n)) : Math.abs(n) < 999_500 ? usdK.format(n) : usdM.format(n));
export const percent = (n: number) => pct.format(n);
export const monthLabel = (m: Month) => monthYear.format(monthDate(m));
export const monthLabelLong = (m: Month) => monthYearLong.format(monthDate(m));

/** "+$1,200" / "−$1,200"; minus sign, not hyphen. */
export function signed(n: number, format: (n: number) => string = money): string {
  if (Math.round(n) === 0) return format(0);
  return `${n > 0 ? "+" : "−"}${format(Math.abs(n))}`;
}

/** Percentage-point change: "+6 pts". */
export const points = (n: number) => `${n > 0.5 ? "+" : n < -0.5 ? "−" : ""}${Math.abs(Math.round(n))} pts`;

/** Month count as "1 yr 4 mo" / "8 mo". */
export function duration(months: number): string {
  const m = Math.abs(Math.round(months));
  const y = Math.floor(m / 12);
  const r = m % 12;
  if (y && r) return `${y} yr ${r} mo`;
  if (y) return `${y} yr`;
  return `${r} mo`;
}

/** 59.5 → "59½"; 60.25 → "60¼". */
export function ageLabel(age: number): string {
  const whole = Math.floor(age + 1e-9);
  const frac = Math.round((age - whole) * 4);
  if (frac === 4) return String(whole + 1);
  return `${whole}${["", "¼", "½", "¾"][frac]}`;
}
