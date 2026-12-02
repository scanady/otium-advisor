import { monthDate, type Month } from "./engine";

/*
 * The one place numbers become text. Money comes in two precisions, by where the figure comes from:
 *   money     what you typed or can check today (a balance, a contribution, a loan, a statement figure, a limit):
 *             currency with cents, $1,234,567.89.
 *   estimate  what the model works out (nest egg, gap, projected balances, saving needed, year-by-year rows, tax and
 *             sale totals, costs per year, impact deltas, chart labels): no cents, at the precision its guesses
 *             deserve. Under $1,000 the nearest dollar ($842); $1,000 to $10,000 the nearest $10 ($2,580);
 *             $10,000 to $1M the nearest $100 ($256,500); $1M and up three significant figures ($3.02M, $12.5M).
 *             A figure shown beside a projection (expected against actual, was against now) takes the projection's
 *             precision, so a pair never reads at two different scales.
 * Rates (tax, returns, fees) carry two decimals (3.99%); chances and shares are whole (68%).
 * Negatives use a minus sign (−), not a hyphen. Chart axis ticks are compact ($2M).
 * `npm run check:format` fails if a page formats numbers on its own.
 */

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const sig3 = new Intl.NumberFormat("en-US", { minimumSignificantDigits: 3, maximumSignificantDigits: 3 });
const usdAxis = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const rate2 = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const share = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });
const rateCsv = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 4 });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
const monthYearLong = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });

const MINUS = "−";

/** Rounds half away from zero, so a negative figure rounds the way its positive twin does (Math.round sends −0.5 to −0 but 0.5 to 1). */
const roundHalf = (n: number) => Math.sign(n) * Math.round(Math.abs(n));

/** Rounds to cents and drops a negative zero, so −0.004 reads $0.00. */
const cents = (n: number) => {
  const c = roundHalf(n * 100) / 100;
  // n × 100 overflows for an absurd n: leave it be rather than turn it into Infinity.
  return !Number.isFinite(c) ? n : c === 0 ? 0 : c;
};

/** $1,234,567.89; −$1,234.56. */
export function money(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const c = cents(n);
  return c < 0 ? `${MINUS}${usd.format(-c)}` : usd.format(c);
}

/**
 * A figure the model works out, without cents: $842; $2,580; $256,500; $3.02M; −$12.5M. Rounds first and then picks the
 * form, so $999,960 reads $1.00M rather than $1,000,000 and $9,996 reads $10,000.
 */
export function estimate(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const step = a < 1_000 ? 1 : a < 10_000 ? 10 : 100;
  const r = Math.round(a / step) * step;
  let body: string;
  if (r < 1_000_000) body = usdWhole.format(r);
  else {
    const billions = Number((r / 1e6).toPrecision(3)) >= 1_000;
    body = `$${sig3.format(r / (billions ? 1e9 : 1e6))}${billions ? "B" : "M"}`;
  }
  return n < 0 && r > 0 ? `${MINUS}${body}` : body;
}

/** Chart axis ticks only: $0, $250K, $2M, $1.5M. */
export function axisMoney(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const s = usdAxis.format(Math.abs(n));
  return n < 0 ? `${MINUS}${s}` : s;
}

/** A rate (tax, return, fee, state rate): 3.99%, 15.00%. */
export function rate(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = roundHalf(n * 10_000) / 10_000;
  return r < 0 ? `${MINUS}${rate2.format(-r)}` : rate2.format(r === 0 ? 0 : r);
}

/** A chance or share: 68%. */
export function percent(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = roundHalf(n * 100) / 100;
  return r < 0 ? `${MINUS}${share.format(-r)}` : share.format(r === 0 ? 0 : r);
}

/** A share of funding as shown: a whole percent that never passes 100% (room to spare is said in dollars, not as 101%). */
export function fundedPercent(ratio: number): string {
  return percent(Math.min(1, Math.max(0, ratio)));
}

/** A chance from the market histories as a count of 100 possible futures: "67 of 100". */
export function outOf100(p: number): string {
  return Number.isFinite(p) ? `${Math.min(100, Math.max(0, Math.round(p * 100)))} of 100` : "—";
}

/** A count: 1,000; −5. */
export function count(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = roundHalf(n);
  return r < 0 ? `${MINUS}${(-r).toLocaleString("en-US")}` : (r === 0 ? 0 : r).toLocaleString("en-US");
}

/** The singular or plural word for a count: plural(2, "goal", "goals") is "goals". */
export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** A number for a spreadsheet cell (data, not display, so it keeps cents): no symbol or grouping, always two decimals (1234567.89). */
export const csvNumber = (n: number) => cents(n).toFixed(2);

/** A rate for a spreadsheet cell: two decimals, more only when the rate needs them (6.50%, 6.875%), so it reads back the same. */
export const csvRate = (n: number) => (Number.isFinite(n) ? rateCsv.format(n) : "");

/** A month with no date (not a number, or beyond the calendar) reads as a dash, not an error. */
function monthText(f: Intl.DateTimeFormat, m: Month): string {
  const d = monthDate(m);
  return Number.isNaN(d.getTime()) ? "—" : f.format(d);
}

export const monthLabel = (m: Month) => monthText(monthYear, m);
export const monthLabelLong = (m: Month) => monthText(monthYearLong, m);

/** "+$1,200.00" / "−$1,200.00"; pass `estimate` for a projected change ("+$1,200"). Zero (to the format's precision) has no sign. */
export function signed(n: number, format: (n: number) => string = money): string {
  if (!Number.isFinite(n)) return format(n);
  const zero = format(0);
  const body = format(Math.abs(n));
  if (body === zero) return zero;
  return `${n > 0 ? "+" : MINUS}${body}`;
}

/** Percentage-point change in a chance or share: "+6 pts", "−1 pt". */
export function points(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = roundHalf(n);
  if (r === 0) return "0 pts";
  return `${r > 0 ? "+" : MINUS}${Math.abs(r)} ${Math.abs(r) === 1 ? "pt" : "pts"}`;
}

/** Month count as "1 yr 4 mo" / "8 mo". */
export function duration(months: number): string {
  if (!Number.isFinite(months)) return "—";
  const m = Math.abs(Math.round(months));
  const y = Math.floor(m / 12);
  const r = m % 12;
  if (y && r) return `${y} yr ${r} mo`;
  if (y) return `${y} yr`;
  return `${r} mo`;
}

/** 59.5 → "59½"; 60.25 → "60¼". */
export function ageLabel(age: number): string {
  if (!Number.isFinite(age)) return "—";
  const whole = Math.floor(age + 1e-9);
  const frac = Math.round((age - whole) * 4);
  if (frac === 4) return String(whole + 1);
  return `${whole}${["", "¼", "½", "¾"][frac]}`;
}
