import { nameOf } from "./people";
import { ageAt, firstRetiree, yearOfMonth, type Result, type YearRow } from "./engine";
import { ageLabel, count, estimate, fundedPercent, monthLabelLong, outOf100, percent } from "./format";
import type { Plan } from "./plan";

/** A run of text; tone marks the words the eye should land on. */
export interface Segment {
  text: string;
  tone?: "green" | "red" | "strong";
  /** Worked out from the market histories or the earliest-date search, which can land a moment after the rest (see `data-markets`). */
  markets?: true;
}

/** The one-sentence answer at the top of the plan. */
export function headline(plan: Plan, r: Result): Segment[] {
  const segs = headlineCore(plan, r);
  if (plan.legacy.mode === "target" && plan.legacy.countAssets && r.assetsLeft > 0) {
    segs.push({ text: " Your home and other assets leave about " }, { text: estimate(r.assetsLeft), tone: "strong" }, { text: ", which counts toward what you leave." });
  }
  return segs;
}

function headlineCore(plan: Plan, r: Result): Segment[] {
  const when = monthLabelLong(r.timeline.freedom);
  const leadIndex = firstRetiree(plan.people);
  const lead = plan.people[leadIndex];
  if (r.gap <= 0) {
    const segs: Segment[] = [
      { text: "On the steady path, freedom in " },
      { text: when, tone: "strong" },
      { text: " is funded, with " },
      { text: estimate(-r.gap), tone: "green" },
      { text: " to spare" },
    ];
    if (r.earliestFreedom !== null && r.earliestFreedom < r.timeline.freedom) {
      segs.push({ text: ", and today's saving could get you there by ", markets: true }, { text: monthLabelLong(r.earliestFreedom), tone: "strong", markets: true });
    }
    segs.push({ text: "." });
    return segs;
  }
  const segs: Segment[] = [
    { text: "On the steady path you're " },
    { text: fundedPercent(r.fundedRatio), tone: "green" },
    { text: " of the way to freedom in " },
    { text: when, tone: "strong" },
    { text: "." },
  ];
  if (r.requiredMonthly !== null) {
    segs.push(
      { text: " Save " },
      { text: estimate(r.requiredMonthly), tone: "strong" },
      { text: ` a month, ${estimate(r.requiredMonthly - plan.savings.monthlyContribution)} more than today, to fund it` },
    );
    if (r.earliestFreedom !== null) {
      segs.push(
        { text: ", or keep today's pace and go free in ", markets: true },
        { text: monthLabelLong(r.earliestFreedom), tone: "strong", markets: true },
        { text: ` (${nameOf(lead, leadIndex)} ${ageLabel(ageAt(lead, r.earliestFreedom))}).`, markets: true },
      );
    } else {
      segs.push({ text: ". Today's pace doesn't get there before 80.", markets: true });
    }
  }
  return segs;
}

/**
 * The three answers to "are we OK?", and what each one is. The headline is the first: how many of 100 simulated market
 * futures keep needs safe. The steady path (returns at the middle case every year) supports it; it is never the headline.
 */
export const DEFINITIONS = {
  needsSafe:
    "Needs safe: in how many of 100 simulated market futures the built-in costs and your needs are paid every year of freedom. In the bad ones wants and wishes may be cut back.",
  everything: "Everything funded: in how many of 100 simulated market futures the money lasts to the end of the plan with every goal paid, nothing cut.",
  steady:
    "Funded at the freedom date: your savings projected to that date, as a share of the nest egg freedom needs, if returns come in at the middle case every year. Shown at most 100%; anything above is room to spare.",
  tier: "Funded: the share of this layer's cost that the steady path pays for, filling needs first, then wants, then wishes.",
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

/** The steady path in one line: the supporting detail under the headline. */
export function steadyPathSegments(r: Result): Segment[] {
  const when = monthLabelLong(r.timeline.freedom);
  const begun = r.timeline.freedom <= r.timeline.start;
  if (r.gap <= 0 && begun) return [{ text: "On the steady path, everything is funded, with " }, { text: estimate(-r.gap), tone: "green" }, { text: " to spare." }];
  if (r.gap <= 0) return [{ text: "On the steady path, freedom is funded at " }, { text: when, tone: "strong" }, { text: ", with " }, { text: estimate(-r.gap), tone: "green" }, { text: " to spare." }];
  return [
    { text: "On the steady path, " },
    { text: `${fundedPercent(r.fundedRatio)} funded`, tone: "strong" },
    { text: `${begun ? "" : ` at ${when}`}: ${estimate(r.gap)} short of the ${estimate(r.requirement.nestEgg)} it takes.` },
  ];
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

export function oddsSentence(r: Result): string {
  const o = r.odds;
  if (!o.runs) return "";
  return `Across ${count(o.runs)} simulated market histories, needs are safe in ${percent(o.needsLast)} of them and everything is funded in ${percent(o.lasts)}.`;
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
