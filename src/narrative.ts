import { yearOfMonth, type Result, type YearRow } from "./engine";
import { estimate, fundedPercent, monthLabelLong, outOf100, percent } from "./format";
import { define } from "./glossary";

/** A run of text; tone marks the words the eye should land on. */
export interface Segment {
  text: string;
  tone?: "green" | "red" | "strong";
  /** Worked out from the market histories or the earliest-date search, which can land a moment after the rest (see `data-markets`). */
  markets?: true;
}

/**
 * The three answers to "are we OK?", and what each one is, worded in `glossary.ts`. The headline is the first: how many
 * of 100 futures keep needs safe. The steady path (returns at the middle case every year) supports it; it is never the headline.
 */
export const DEFINITIONS = {
  needsSafe: define("needsSafe"),
  everything: define("everythingFunded"),
  steady: define("steadyPath"),
  nestEgg: define("nestEggAtFreedom"),
  income: define("incomeAtFreedom"),
  annualCost: define("whatAYearCosts"),
  nestEggNeeded: define("nestEggNeeded"),
  runsOut: define("moneyRunsOut"),
  monthly: define("savingNeeded"),
  earliest: define("earliestFreedom"),
  tier: define("funded"),
} as const;

/** The headline: needs safe in N of 100 futures, with everything funded beside it. */
export function futuresSegments(r: Result): Segment[] {
  const o = r.odds;
  if (!o.runs || !Number.isFinite(o.needsLast)) return [{ text: "Working out how safe the needs are…", markets: true }];
  return [
    { text: "Needs safe in ", markets: true },
    { text: outOf100(o.needsLast), tone: "strong", markets: true },
    { text: ` futures · everything funded in ${Math.round(o.lasts * 100)}`, markets: true },
  ];
}

/**
 * The steady path in one line: the supporting detail under the headline. `brief` leaves the dollars out, for a page
 * that shows them in the same place (Overview's nest egg).
 */
export function steadyPathSegments(r: Result, brief = false): Segment[] {
  const when = monthLabelLong(r.timeline.freedom);
  const begun = r.timeline.freedom <= r.timeline.start;
  if (r.gap <= 0 && begun) return brief ? [{ text: "On the steady path, everything is funded." }] : [{ text: "On the steady path, everything is funded, with " }, { text: estimate(-r.gap), tone: "green" }, { text: " to spare." }];
  if (r.gap <= 0)
    return brief
      ? [{ text: "On the steady path, freedom is funded at " }, { text: when, tone: "strong" }, { text: "." }]
      : [{ text: "On the steady path, freedom is funded at " }, { text: when, tone: "strong" }, { text: ", with " }, { text: estimate(-r.gap), tone: "green" }, { text: " to spare." }];
  if (brief) return [{ text: "On the steady path, " }, { text: `${fundedPercent(r.fundedRatio)} funded`, tone: "strong" }, { text: begun ? "." : ` at ${when}.` }];
  return [
    { text: "On the steady path, " },
    { text: `${fundedPercent(r.fundedRatio)} funded`, tone: "strong" },
    { text: `${begun ? "" : ` at ${when}`}: ${estimate(r.gap)} short of the ${estimate(r.requirement.nestEgg)} it takes.` },
  ];
}

/**
 * The same two lines as `futuresSegments` and `steadyPathSegments`, in the same order and words, for a change: each figure as
 * it is now and as it would be ("Needs safe in 67 → 70 of 100 futures · everything funded in 17 → 21 · steady path 50% → 53% funded").
 */
export function changeSegments(from: Result, to: Result): Segment[] {
  const futures = (r: Result) => Math.round(r.odds.lasts * 100);
  const safe = (r: Result) => Math.min(100, Math.max(0, Math.round(r.odds.needsLast * 100)));
  if (!to.odds.runs || !Number.isFinite(to.odds.needsLast)) return [{ text: "Working out how safe the needs are…", markets: true }];
  return [
    { text: "Needs safe in ", markets: true },
    { text: `${safe(from)} → ${safe(to)}`, tone: "green", markets: true },
    { text: ` of 100 futures · everything funded in ${futures(from)} → ${futures(to)} · steady path `, markets: true },
    { text: `${fundedPercent(from.fundedRatio)} → ${fundedPercent(to.fundedRatio)}`, tone: "green" },
    { text: " funded" },
  ];
}

/** What the balance chart shows, in one line: the same words as its picture, so the text and the chart say the same. */
export function balanceChartSays(r: Result): string {
  if (r.years.length === 0) return "No years to show: the plan ends before today.";
  const first = r.years[0].year;
  const last = r.years.at(-1)!.year;
  const peak = r.years.reduce((best, y) => (y.endBalance > best.endBalance ? y : best), r.years[0]);
  const end = r.depletion !== null ? `, and the money runs out in ${monthLabelLong(r.depletion)}` : `, and ${estimate(Math.max(0, r.years.at(-1)!.endBalance))} is left at the end`;
  return `Year-end balance on the steady path in today's dollars, ${first} to ${last}: it peaks at ${estimate(Math.max(0, peak.endBalance))} in ${peak.year}${end}.`;
}

const COUNT_WORD = ["no", "one", "two", "three"];

/** The heading over the moves listed at the end of setup says how many there are, not how many there might have been. */
export function movesTitle(n: number): string {
  return n === 1 ? "The move that matters most" : `The ${COUNT_WORD[n] ?? n} moves that matter most`;
}

/** What the projected balance pays for, layer by layer. */
export function tierSentence(r: Result): string {
  const by = (tier: string) => r.tiers.find((t) => t.tier === tier)!;
  const [base, need, want, wish] = [by("base"), by("need"), by("want"), by("wish")];
  const part = (covered: number, name: string) =>
    covered >= 0.995 ? `all your ${name}` : covered <= 0.005 ? `none of your ${name}` : `${percent(covered)} of your ${name}`;
  if (base.slice > 0 && base.covered < 0.995)
    return `The steady path funds ${percent(base.covered)} of the built-in costs (health care, long-term care, a cushion), before any of your goals.`;
  if (need.covered < 0.995) return `The steady path funds the built-in costs and ${part(need.covered, "needs")}. Wants and wishes aren't funded yet.`;
  const parts = ["the built-in costs", "all your needs"];
  if (want.slice > 0) parts.push(part(want.covered, "wants"));
  if (wish.slice > 0) parts.push(part(wish.covered, "wishes"));
  const last = parts.pop()!;
  return `The steady path funds ${parts.join(", ")} and ${last}.`;
}

/** Plain words for a probability. */
export function oddsWord(p: number): string {
  if (Number.isNaN(p)) return "—";
  if (p >= 0.9) return "Very likely";
  if (p >= 0.75) return "Likely";
  if (p >= 0.55) return "Uncertain";
  if (p >= 0.35) return "Unlikely";
  return "Very unlikely";
}

/** One line of commentary for a year in the year-by-year view. */
export function yearCommentary(row: YearRow, prev: YearRow | undefined, r: Result): string {
  const parts: string[] = [];
  const kinds = new Set(row.events.map((e) => e.kind));
  if (row.phase === "saving") {
    const growth = row.endBalance - (prev?.endBalance ?? row.endBalance - row.contributions);
    parts.push(`Save ${estimate(row.contributions)}; balance ${growth >= 0 ? "grows" : "falls"} to ${estimate(row.endBalance)}.`);
  } else if (row.phase === "transition") {
    parts.push(row.withdrawals < 0 ? `Freedom begins. Income covers every goal; ${estimate(-row.withdrawals)} goes back into savings.` : `Freedom begins. ${estimate(row.withdrawals)} withdrawn this year for ${estimate(row.goalSpending)} of goals.`);
  } else if (row.endBalance <= 0) {
    parts.push(`Goals of ${estimate(row.goalSpending)} with ${row.income > 0 ? `${estimate(row.income)} of income` : "no income"} and nothing left to draw on.`);
  } else {
    const covered = row.goalSpending > 0 ? Math.min(1, row.income / row.goalSpending) : 0;
    parts.push(
      row.withdrawals < 0
        ? `Income covers every goal; ${estimate(-row.withdrawals)} goes back into savings.`
        : `Draw ${estimate(row.withdrawals)}${covered > 0 ? `; income covers ${percent(covered)} of goals` : ""}.`,
    );
  }
  if (kinds.has("sale")) {
    const sold = r.assets.filter((a) => a.sale && yearOfMonth(a.sale.month) === row.year);
    const net = sold.reduce((sum, a) => sum + (a.sale?.net ?? 0), 0);
    parts.push(net > 0 ? `A sale brings ${estimate(net)} into savings after costs, loans and tax.` : "A sale clears what's owed on it.");
  }
  if (kinds.has("purchase")) parts.push("A large one-time cost lands this year.");
  if (kinds.has("depletion") && r.depletion !== null) parts.push("On the steady path the money runs out here.");
  return parts.join(" ");
}
