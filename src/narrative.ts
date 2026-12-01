import { ageAt, firstRetiree, yearOfMonth, type Result, type YearRow } from "./engine";
import { ageLabel, money, moneyShort, monthLabelLong, percent } from "./format";
import type { Plan } from "./plan";

/** A run of text; tone marks the words the eye should land on. */
export interface Segment {
  text: string;
  tone?: "green" | "red" | "strong";
}

/** The one-sentence answer at the top of the plan. */
export function headline(plan: Plan, r: Result): Segment[] {
  const segs = headlineCore(plan, r);
  if (plan.legacy.mode === "target" && plan.legacy.countAssets && r.assetsLeft > 0) {
    segs.push({ text: " Your home and other assets leave about " }, { text: moneyShort(r.assetsLeft), tone: "strong" }, { text: ", which counts toward what you leave." });
  }
  return segs;
}

function headlineCore(plan: Plan, r: Result): Segment[] {
  const when = monthLabelLong(r.timeline.freedom);
  const lead = plan.people[firstRetiree(plan.people)];
  if (r.gap <= 0) {
    const segs: Segment[] = [
      { text: "You're on track. Freedom in " },
      { text: when, tone: "strong" },
      { text: " is fully funded, with " },
      { text: moneyShort(-r.gap), tone: "green" },
      { text: " to spare" },
    ];
    if (r.earliestFreedom !== null && r.earliestFreedom < r.timeline.freedom) {
      segs.push({ text: ", and today's saving could get you there by " }, { text: monthLabelLong(r.earliestFreedom), tone: "strong" });
    }
    segs.push({ text: "." });
    return segs;
  }
  const segs: Segment[] = [
    { text: "You're " },
    { text: percent(Math.max(0, r.fundedRatio)), tone: "green" },
    { text: " of the way to freedom in " },
    { text: when, tone: "strong" },
    { text: "." },
  ];
  if (r.requiredMonthly !== null) {
    segs.push(
      { text: " Save " },
      { text: money(r.requiredMonthly), tone: "strong" },
      { text: ` a month, ${money(r.requiredMonthly - plan.savings.monthlyContribution)} more than today, to fund it` },
    );
    if (r.earliestFreedom !== null) {
      segs.push(
        { text: ", or keep today's pace and go free in " },
        { text: monthLabelLong(r.earliestFreedom), tone: "strong" },
        { text: ` (${lead.name} ${ageLabel(ageAt(lead, r.earliestFreedom))}).` },
      );
    } else {
      segs.push({ text: ". Today's pace doesn't get there before 80." });
    }
  }
  return segs;
}

/** What the projected balance pays for, layer by layer. */
export function tierSentence(r: Result): string {
  const by = (tier: string) => r.tiers.find((t) => t.tier === tier)!;
  const [base, need, want, wish] = [by("base"), by("need"), by("want"), by("wish")];
  const part = (covered: number, name: string) =>
    covered >= 0.995 ? `all your ${name}` : covered <= 0.005 ? `none of your ${name}` : `${percent(covered)} of your ${name}`;
  if (base.slice > 0 && base.covered < 0.995)
    return `Today's path covers ${percent(base.covered)} of the built-in costs (health care, long-term care, a cushion), before any of your goals.`;
  if (need.covered < 0.995) return `Today's path covers the built-in costs and ${part(need.covered, "needs")}. Wants and wishes aren't funded yet.`;
  const parts = ["the built-in costs", "all your needs"];
  if (want.slice > 0) parts.push(part(want.covered, "wants"));
  if (wish.slice > 0) parts.push(part(wish.covered, "wishes"));
  const last = parts.pop()!;
  return `Today's path covers ${parts.join(", ")} and ${last}.`;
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
  return `Across ${o.runs.toLocaleString("en-US")} simulated market histories, the whole plan's money lasts in ${percent(o.lasts)} of them; needs alone last in ${percent(o.needsLast)}.`;
}

/** One line of commentary for a year in the year-by-year view. */
export function yearCommentary(row: YearRow, prev: YearRow | undefined, r: Result): string {
  const parts: string[] = [];
  const kinds = new Set(row.events.map((e) => e.kind));
  if (row.phase === "saving") {
    const growth = row.endBalance - (prev?.endBalance ?? row.endBalance - row.contributions);
    parts.push(`Save ${moneyShort(row.contributions)}; balance ${growth >= 0 ? "grows" : "falls"} to ${moneyShort(row.endBalance)}.`);
  } else if (row.phase === "transition") {
    parts.push(`Freedom begins. ${moneyShort(row.withdrawals)} withdrawn this year for ${moneyShort(row.goalSpending)} of goals.`);
  } else if (row.endBalance <= 0) {
    parts.push(`Goals of ${moneyShort(row.goalSpending)} with ${row.income > 0 ? `${moneyShort(row.income)} of income` : "no income"} and nothing left to draw on.`);
  } else {
    const covered = row.goalSpending > 0 ? Math.min(1, row.income / row.goalSpending) : 0;
    parts.push(
      row.withdrawals < 0
        ? `Income covers every goal; ${moneyShort(-row.withdrawals)} goes back into savings.`
        : `Draw ${moneyShort(row.withdrawals)}${covered > 0 ? `; income covers ${percent(covered)} of goals` : ""}.`,
    );
  }
  if (kinds.has("sale")) {
    const sold = r.assets.filter((a) => a.sale && yearOfMonth(a.sale.month) === row.year);
    const net = sold.reduce((sum, a) => sum + (a.sale?.net ?? 0), 0);
    parts.push(net > 0 ? `A sale brings ${moneyShort(net)} into savings after costs, loans and tax.` : "A sale clears what's owed on it.");
  }
  if (kinds.has("purchase")) parts.push("A large one-time cost lands this year.");
  if (kinds.has("depletion") && r.depletion !== null) parts.push("On the steady path the money runs out here.");
  return parts.join(" ");
}
