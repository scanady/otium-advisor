import { monthDate, type Month } from "./engine.ts";

/*
 * The one place numbers become text. Money comes in two precisions, by where the figure comes from:
 *   money     what you typed or can check today (a balance, a contribution, a loan, a statement figure, a limit):
 *             exactly as given, with cents only when there are any: $1,234,567.89, $950,000.
 *   estimate  what the model works out (nest egg, gap, projected balances, saving needed, year-by-year rows, tax and
 *             sale totals, costs per year, impact deltas, chart labels): no cents, at the precision its guesses
 *             deserve. Under $1,000 the nearest dollar ($842); $1,000 to $10,000 the nearest $10 ($2,580);
 *             $10,000 to $1M the nearest $100 ($256,500); $1M and up three significant figures ($3.02M, $12.5M).
 *             A figure shown beside a projection (expected against actual, was against now) takes the projection's
 *             precision, so a pair never reads at two different scales.
 * Rates (tax, returns, fees) carry two decimals (3.99%); chances and shares are whole (68%).
 * Negatives use a minus sign (−), not a hyphen. Chart axis ticks are compact ($2M). Dates are words (Mar 4, 2026), never digits.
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

/** Rounds to cents and drops a negative zero, so −0.004 reads $0. */
const cents = (n: number) => {
  const c = roundHalf(n * 100) / 100;
  // n × 100 overflows for an absurd n: leave it be rather than turn it into Infinity.
  return !Number.isFinite(c) ? n : c === 0 ? 0 : c;
};

/** $1,234,567.89; $950,000; −$1,234.56. Cents show only when the figure has them, so a round estimate typed in doesn't read as false precision. */
export function money(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const c = cents(n);
  const fmt = Number.isInteger(c) ? usdWhole : usd;
  return c < 0 ? `${MINUS}${fmt.format(-c)}` : fmt.format(c);
}

/** The step `estimate` rounds to for an amount of this size: what reads $17,200 is exactly $17,200. */
const shownStep = (n: number) => (n < 1_000 ? 1 : n < 10_000 ? 10 : 100);

/** Up to the precision `estimate` shows, never down: an amount a label states and the plan applies (a saving, a cushion) is the figure read, and it still does what it was worked out to do. */
export const roundUpShown = (n: number) => Math.ceil(n / shownStep(n)) * shownStep(n);
/** Down to the precision `estimate` shows, for a limit that must not be passed. */
export const roundDownShown = (n: number) => Math.floor(n / shownStep(n)) * shownStep(n);

/**
 * A figure the model works out, without cents: $842; $2,580; $256,500; $3.02M; −$12.5M. Rounds first and then picks the
 * form, so $999,960 reads $1.00M rather than $1,000,000 and $9,996 reads $10,000.
 */
export function estimate(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const step = shownStep(a);
  const r = Math.round(a / step) * step;
  let body: string;
  if (r < 1_000_000) body = usdWhole.format(r);
  else {
    const billions = Number((r / 1e6).toPrecision(3)) >= 1_000;
    body = `$${sig3.format(r / (billions ? 1e9 : 1e6))}${billions ? "B" : "M"}`;
  }
  return n < 0 && r > 0 ? `${MINUS}${body}` : body;
}

/**
 * The saving needed a month, as it is said everywhere it appears (the outcome strip, the slider's note, the option that
 * saves it): up to the precision it is shown, never down, so the figure read is one that funds the core and every place
 * that states it states the same number.
 */
export const savingNeeded = (n: number) => estimate(roundUpShown(n));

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

const dayShort = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const dayLong = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const dayNoYear = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Dates as words, never as digits (03/04/25 is two different days to two readers). In a sentence the month is in
 * full (`dateLong`, `dateMonthLong`); in a field, a column or a tag it is short (`dateShort`, `dateMonth`).
 */
export const dateShort = (d: Date) => dayShort.format(d);
export const dateLong = (d: Date) => dayLong.format(d);
/** "Jan 2027" / "January 2027", for a date when only the month matters. */
export const dateMonth = (d: Date) => monthYear.format(d);
export const dateMonthLong = (d: Date) => monthYearLong.format(d);

/** When something was written, as the household reads it: the time today, else the day and the time ("Mar 4, 2:15 PM"). */
export function whenWritten(time: number, now = new Date()): string {
  const d = new Date(time);
  return d.toDateString() === now.toDateString() ? clock.format(d) : `${dayNoYear.format(d)}, ${clock.format(d)}`;
}

/** How far a figure can move funding, either way: "<1 pt", "±3 pts". */
export function pointsEither(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const r = roundHalf(Math.abs(n));
  return r < 1 ? "<1 pt" : `±${r} ${r === 1 ? "pt" : "pts"}`;
}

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

/** A chance from the market runs as a percentage: "67%". Worded where it is used: "needs last to the end in 67% of market runs". */
export function chancePercent(p: number): string {
  return Number.isFinite(p) ? `${Math.min(100, Math.max(0, Math.round(p * 100)))}%` : "—";
}

/** A change in a chance, in points of it: "7 points lower", "1 point higher", "no change". */
export function chanceChange(points: number): string {
  if (!Number.isFinite(points)) return "—";
  const r = Math.abs(roundHalf(points));
  if (r === 0) return "no change";
  return `${r} ${r === 1 ? "point" : "points"} ${points < 0 ? "lower" : "higher"}`;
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

/** "a", "a and b", "a, b and c". */
export const and = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const STATE: Record<string, string> = { FL: "Florida", NC: "North Carolina", other: "another state" };
export const stateName = (code: string | null) => STATE[code ?? ""] ?? "your state";
