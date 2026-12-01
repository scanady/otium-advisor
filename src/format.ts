import { monthDate, type Month } from "./engine";

/*
 * The one place numbers become text. Every money figure is currency with cents ($1,234,567.89);
 * rates (tax, returns, fees) carry two decimals (3.99%); chances and shares are whole (68%).
 * Negatives use a minus sign (−), not a hyphen. Only chart axis ticks are compact ($2M).
 * `npm run check:format` fails if a page formats numbers on its own.
 */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdAxis = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const rate2 = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const share = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const monthYearLong = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

const MINUS = "−";

/** Rounds to cents and drops a negative zero, so −0.004 reads $0.00. */
const cents = (n: number) => {
  const c = Math.round(n * 100) / 100;
  return c === 0 ? 0 : c;
};

/** $1,234,567.89; −$1,234.56. */
export function money(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const c = cents(n);
  return c < 0 ? `${MINUS}${usd.format(-c)}` : usd.format(c);
}

/** Chart axis ticks only: $0, $250K, $2M, $1.5M. */
export function axisMoney(n: number): string {
  const s = usdAxis.format(Math.abs(n));
  return n < 0 ? `${MINUS}${s}` : s;
}

/** A rate (tax, return, fee, state rate): 3.99%, 15.00%. */
export function rate(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = Math.round(n * 10_000) / 10_000;
  return r < 0 ? `${MINUS}${rate2.format(-r)}` : rate2.format(r === 0 ? 0 : r);
}

/** A chance or share: 68%. */
export function percent(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = Math.round(n * 100) / 100;
  return r < 0 ? `${MINUS}${share.format(-r)}` : share.format(r === 0 ? 0 : r);
}

/** A count: 1,000. */
export const count = (n: number) => Math.round(n).toLocaleString("en-US");

/** The singular or plural word for a count: plural(2, "goal", "goals") is "goals". */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** A number for a spreadsheet cell: no symbol or grouping, always two decimals (1234567.89). */
export const csvNumber = (n: number) => cents(n).toFixed(2);

export const monthLabel = (m: Month) => monthYear.format(monthDate(m));
export const monthLabelLong = (m: Month) => monthYearLong.format(monthDate(m));

/** "+$1,200.00" / "−$1,200.00"; zero (to the cent, or to the format's precision) has no sign. */
export function signed(n: number, format: (n: number) => string = money): string {
  const zero = format(0);
  const body = format(Math.abs(n));
  if (body === zero) return zero;
  return `${n > 0 ? "+" : MINUS}${body}`;
}

/** Percentage-point change in a chance or share: "+6 pts", "−1 pt". */
export function points(n: number): string {
  const r = Math.round(n);
  if (r === 0) return "0 pts";
  return `${r > 0 ? "+" : MINUS}${Math.abs(r)} ${Math.abs(r) === 1 ? "pt" : "pts"}`;
}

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
