import { yearOfMonth, type Funding, type MarketPick, type Month, type OnPlan, type Result, type PlanYearRow } from "@kumiren/engine";
import { chancePercent, estimate, fundedPercent, monthLabelLong, percent } from "@kumiren/engine/format";
import { define } from "./glossary";
import { goalInSentence, type Plan } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import { matchingPreset } from "./presets";

/** A run of text; tone marks the words the eye should land on. */
export interface Segment {
  text: string;
  tone?: "green" | "red" | "strong";
  /** Worked out from the market histories or the earliest-date search, which can land a moment after the rest (see `data-markets`). */
  markets?: true;
}

/**
 * The freedom answer, and what each part is, worded in `glossary.ts`. On your plan: is freedom funded? If things go
 * differently: how often needs last across the market runs, and what a worse and a better market change. Coverage is
 * "funded"; a chance is a percentage of market runs; the two are never mixed in one figure. A market is named with no
 * rarity tag in a line; the rarity is said once, in the section's intro and in the definitions.
 */
export const DEFINITIONS = {
  onYourPlan: define("onYourPlan"),
  core: define("core"),
  holds: define("holds"),
  worse: define("worseMarket"),
  better: define("betterMarket"),
  warning: define("warningLine"),
  cutOrder: define("cutOrder"),
  steady: define("steadyPath"),
  nestEgg: define("nestEggAtFreedom"),
  income: define("incomeAtFreedom"),
  annualCost: define("whatAYearCosts"),
  nestEggNeeded: define("nestEggNeeded"),
  runsOut: define("moneyRunsOut"),
  monthly: define("savingNeeded"),
  earliest: define("earliestFreedom"),
  tier: define("funded"),
  onTrack: define("onTrack"),
} as const;

/** What the plan assumes, in the words of the preset it matches: "Middle assumptions", or "your own assumptions". */
export function assumptionsName(plan: Plan): string {
  const preset = matchingPreset(plan.assumptions);
  return preset ? `${preset.label} assumptions` : "your own assumptions";
}

/** "A, B and C". */
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** "A, B and 3 more": at most `limit` names. */
export const named = (names: string[], limit: number) => (names.length <= limit ? listed(names) : `${names.slice(0, limit - 1).join(", ")} and ${names.length - limit + 1} more`);

const nameOfFunding = (f: Funding) => (f.kind === "leave" ? "what you leave" : goalInSentence(f.name));

/** The core goals (and what you leave) the planned path doesn't fully fund, first cut first. Wishes are the stretch, not the core. */
export function coreCuts(o: OnPlan): Funding[] {
  return o.layers
    .filter((l) => l.layer !== "needs" && l.layer !== "wish")
    .flatMap((l) => l.items)
    .filter((i) => i.funded < 0.995)
    .reverse();
}

/** The built-in costs, needs, wants and what you leave this plan actually has, as the words that name them. */
function coreParts(plan: Plan, o: OnPlan): string[] {
  const has = (priority: string) => plan.goals.some((g) => g.priority === priority && g.amount > 0);
  const parts: string[] = [];
  if (plan.baseline.some((b) => b.enabled)) parts.push("built-in costs");
  if (has("need")) parts.push("needs");
  if (has("want")) parts.push("wants");
  if (plan.legacy.mode === "target" && o.leave > 0) parts.push(`${estimate(o.leave)} to leave`);
  else if (plan.legacy.mode === "preserve" && o.leave > 0) parts.push("your savings kept intact");
  return parts;
}

/** One layer's state, for "wishes 40% funded". */
const layerState = (name: string, funded: number) => (funded >= 0.995 ? `${name} funded` : funded <= 0.005 ? `${name} not funded` : `${name} ${fundedPercent(funded)} funded`);

/**
 * The answer on your plan, in one sentence with no parentheses and no preset name: "Freedom funded. Built-in costs,
 * needs, wants and $2M to leave; wishes 40% funded." When something in the core is short it names what is cut.
 */
export function onPlanSegments(plan: Plan, r: Result): Segment[] {
  const o = r.onPlan;
  const needs = o.layers.find((l) => l.layer === "needs");
  if (needs && needs.funded < 0.995) {
    return [{ text: "Freedom not funded", tone: "strong" }, { text: ". Built-in costs and needs fall short." }];
  }
  const cuts = coreCuts(o);
  if (cuts.length > 0) return [{ text: `Freedom ${fundedPercent(o.coreCoverage)} funded`, tone: "strong" }, { text: `. Built-in costs and needs are covered. ${cutsText(o, cuts)}` }];
  const core = listed(coreParts(plan, o));
  const wishes = o.wishes ? layerState("wishes", o.wishes.funded) : "";
  const detail = core ? `${core.charAt(0).toUpperCase()}${core.slice(1)}${wishes ? `; ${wishes}` : ""}.` : wishes ? `${wishes.charAt(0).toUpperCase()}${wishes.slice(1)}.` : "";
  return [{ text: "Freedom funded", tone: "strong" }, { text: `.${detail ? ` ${detail}` : ""}` }];
}

/**
 * What you'd leave, always against the aim (what you set out to leave; the nest egg itself when you keep the savings
 * intact). Meeting the aim says nothing unless `other` fell short ("leave the full $6.09M"); falling short says how far.
 * Empty when there is nothing to say: both meet it, or both fall short by about the same.
 */
function leaveClause(amount: number, other: number, aim: number): string {
  const met = (x: number) => x >= aim * 0.995;
  if (aim <= 0 || (met(amount) && met(other))) return "";
  if (met(amount)) return `leave the full ${estimate(aim)}`;
  if (Math.abs(amount - other) <= 0.02 * aim) return "";
  return `leave ${estimate(Math.max(0, amount))}, not the planned ${estimate(aim)}`;
}

/** What the plan cuts, in cut order, the way a market's cuts are named: wants by name, then what you leave. */
function cutsText(o: OnPlan, cuts: Funding[]): string {
  // Cut order runs from what matters least: the largest loss is named first.
  const goals = cuts.filter((f) => f.kind === "goal").map(nameOfFunding).reverse();
  const kept = o.layers.find((l) => l.layer === "want")?.funded ?? 0;
  const leave = cuts.find((f) => f.kind === "leave");
  const wants = goals.length ? `${kept > 0.005 ? `Wants are ${fundedPercent(kept)} funded, short on` : "You'd go without"} ${named(goals, 2)}` : "";
  const left = leave ? `you'd leave ${estimate(Math.max(0, o.leaving?.amount ?? o.leave * leave.funded))}, not the planned ${estimate(o.leave)}` : "";
  return wants ? `${wants}${left ? `, and ${left}` : ""}.` : `${left.charAt(0).toUpperCase()}${left.slice(1)}.`;
}

/** The year a path (aligned with `Result.years`, cuts applied) reaches zero after freedom; null when it never does. */
export function pathRunsOut(r: Result, path: number[]): number | null {
  const free = yearOfMonth(r.timeline.freedom);
  const at = path.findIndex((v, i) => v <= 0 && r.years[i] !== undefined && r.years[i].year >= free);
  return at >= 0 ? r.years[at].year : null;
}

/** The year the planned path, with its cuts applied, reaches zero after freedom; null when it never does. */
export const planRunsOut = (r: Result): number | null => pathRunsOut(r, r.onPlan.path);

/** The year the plan itself falls short of built-in costs and needs, before any market comes into it; null when it doesn't. */
export function planShortYear(r: Result): number | null {
  const out = planRunsOut(r);
  if (out !== null) return out;
  const needs = r.onPlan.layers.find((l) => l.layer === "needs");
  return needs && needs.funded < 0.995 ? yearOfMonth(r.timeline.freedom) : null;
}

/**
 * How far above what the core costs the plan has to hold before it is called "room to spare": a tenth. Inside it the
 * core is funded, but costs a tenth higher or a poor few years use the margin up, so "funded" is all that is honest
 * ("$1.96M of $1.94M needed" is funded, not roomy). One threshold for the strip, the flow, the review and the safety nets.
 */
export const ROOM_TO_SPARE = 0.1;

/** Whether what the plan holds (`have`) clears what it has to (`needed`) by enough to say "room to spare". */
export const hasRoomToSpare = (have: number, needed: number) => (needed > 0 ? have >= needed * (1 + ROOM_TO_SPARE) : have > 0);

/**
 * Whether the plan has room to spare over everything it is asked for, not just the core: measured against the larger of
 * the core's cost and the whole nest egg needed (wishes included), the figure the page states beside it
 * ("$1.96M of $1.94M needed"), so "room to spare" never sits beside a razor-thin margin on that line.
 */
export const planHasRoomToSpare = (r: Result) => hasRoomToSpare(r.projectedAtFreedom, Math.max(r.onPlan.coreNestEgg, r.requirement.nestEgg));

/** What the planned path adds to the hero sentence, for the line under its curve: where it ends, or the year it runs out. */
export function planPathText(r: Result): string {
  const out = planRunsOut(r);
  if (out !== null) return `The money runs out in ${out}.`;
  const o = r.onPlan;
  const end = Math.max(0, o.path.at(-1) ?? 0);
  // With an aim to leave that the plan meets, the curve adds only whether there is room beyond it.
  if (o.leave > 0 && end >= o.leave * 0.995) return hasRoomToSpare(end, o.leave) ? "Leaves what you planned, with room to spare." : "Leaves what you planned.";
  return `Ends with ${estimate(end)} left.`;
}

/** The chance that needs last to the end across the market runs, saying what it counts: "Needs last to the end in 67% of market runs." */
export function marketsSegments(r: Result): Segment[] {
  const m = r.odds.markets;
  if (!m) return [{ text: "Working out how the market runs treat your plan…", markets: true }];
  return [{ text: "Needs last to the end in ", markets: true }, { text: chancePercent(m.needsHold), tone: "strong", markets: true }, { text: " of market runs.", markets: true }];
}

/** What a market changes from your plan, by name: what it cuts, what it adds; empty when it changes nothing by name. */
function changes(pick: MarketPick, o: OnPlan): string {
  const planned = new Map(o.layers.flatMap((l) => l.items).map((i) => [i.id, i.funded]));
  // Only what differs from the planned path: a goal the plan already cuts isn't news.
  const cut = pick.cuts.filter((f) => (planned.get(f.id) ?? 0) >= 0.995);
  const goals = cut.filter((f) => f.kind === "goal").map(nameOfFunding);
  // What you'd leave against the aim, when that differs from the plan: the same figures the curves end on.
  const leave = pick.leave ? leaveClause(pick.leave.amount, o.leaving?.amount ?? 0, o.leave) : "";
  const parts: string[] = [];
  if (goals.length) parts.push(`Cut: ${named(goals, 3)}`);
  if (leave) parts.push(parts.length ? leave : `${leave.charAt(0).toUpperCase()}${leave.slice(1)}`);
  const adds = pick.adds.filter((f) => f.kind === "goal").map(nameOfFunding);
  if (adds.length) parts.push(`Also: ${named(adds, 3)}`);
  return parts.length ? `${parts.join("; ")}.` : "";
}

/** The year a market's money runs out, the one its curve reaches zero; null when built-in costs and needs last to the end. */
function marketRunsOut(pick: MarketPick, r: Result): number | null {
  if (pick.needs) return null;
  return pathRunsOut(r, pick.path) ?? (pick.needsFrom === null ? null : yearOfMonth(pick.needsFrom));
}

/**
 * What one market does on its path, for the line under its curve and for the lines elsewhere. One event is told for
 * every path: the year the money runs out, the year the chart's curve reaches zero and the sentence above it names. A
 * path says "the same year as your plan" only when it is the same year; when its needs last it says what it cuts or
 * adds, and "Funds everything your plan does" when it changes nothing by name (its balance still differs). Null while the market runs are being worked out.
 */
export function marketPathText(pick: MarketPick | null, r: Result): string {
  if (!pick) return "Working out what this market does…";
  const planOut = planRunsOut(r);
  if (!pick.needs) {
    const year = marketRunsOut(pick, r);
    if (year === null) return "Built-in costs and needs run short.";
    return year === planOut ? `The money runs out in ${year}, the same year as your plan.` : `The money runs out in ${year}.`;
  }
  const diff = changes(pick, r.onPlan).replace(/^Leave /, "Leaves ");
  // Built-in costs and needs last here: news only when the plan itself runs out.
  if (planOut !== null) return diff ? `Built-in costs and needs last to the end. ${diff}` : "Built-in costs and needs last to the end.";
  return diff || "Funds everything your plan does.";
}

function marketLine(label: string, pick: MarketPick, r: Result): Segment[] {
  return [{ text: `${label}: `, tone: "strong", markets: true }, { text: marketPathText(pick, r), markets: true }];
}

/** "A worse market: Cut: Small trips, Car every 8 years; leave $1.4M instead of $2M." */
export function worseSegments(r: Result): Segment[] {
  const m = r.odds.markets;
  return m ? marketLine("A worse market", m.worse, r) : [{ text: "Working out a worse market…", markets: true }];
}

/** "A better market: Also: Big trips, Second home." */
export function betterSegments(r: Result): Segment[] {
  const m = r.odds.markets;
  return m ? marketLine("A better market", m.better, r) : [{ text: "Working out a better market…", markets: true }];
}

/**
 * Where a worse market first has to cut, and what it cuts: for Year by year to mark. Null until the
 * markets have run, and when that market cuts nothing.
 */
export function worseCuts(r: Result): { month: Month; line: string } | null {
  const m = r.odds.markets;
  if (!m || m.worse.cutsFrom === null) return null;
  // The date is when paying for everything first fails; which goals go is worked out over the whole plan, so they don't "start" then.
  const when = `In a worse market, paying for everything you want would first fall short in ${monthLabelLong(m.worse.cutsFrom)}.`;
  if (m.worse.needs || m.worse.needsFrom === null) return { month: m.worse.cutsFrom, line: `${when} ${changes(m.worse, r.onPlan).replace(/^Cut: /, "What it can't pay for in full: ")}`.trim() };
  const needsFrom = m.worse.needsFrom === m.worse.cutsFrom ? " Built-in costs and needs fall short from then." : ` Everything beyond built-in costs and needs goes, and those fall short from ${monthLabelLong(m.worse.needsFrom)}.`;
  return { month: m.worse.cutsFrom, line: `${when}${needsFrom}` };
}

/** What a worse market would do, in one line for the page that opens first; the rest is on Year by year. */
export function marketsLine(r: Result, plan?: Plan): string {
  // How old you are then says more than the year alone.
  const when = (year: number) => {
    const p = plan?.people[0];
    return p ? `${year}, when ${plan.people.length > 1 ? `${nameOf(p, 0)} is` : "you are"} ${year - p.birthYear}` : String(year);
  };
  const m = r.odds.markets;
  if (!m) return "Working out what a worse market would do…";
  const short = planShortYear(r);
  if (short !== null) return `Your plan already runs short in ${short}, before markets come into it.`;
  if (m.worse.cutsFrom === null) return "In a worse market, nothing is cut.";
  const out = pathRunsOut(r, m.worse.path);
  return out !== null ? `In a worse market, the money runs out in ${when(out)}.` : `In a worse market, needs last to the end; cuts start in ${when(yearOfMonth(m.worse.cutsFrom))}.`;
}

/**
 * How you'd see it coming: "If the nest egg is under $2.6M in 2037, two years into freedom, you're tracking a worse market."
 * Null until the markets have run.
 */
export function warningSentence(r: Result): string | null {
  const m = r.odds.markets;
  if (!m) return null;
  const c = m.warning.callout;
  if (!c) return "No single year gives a clear early warning on this plan. Kumiren compares your nest egg with the plan at each check-in.";
  const free = yearOfMonth(r.timeline.freedom);
  const gap = c.year - free;
  const away = c.year - yearOfMonth(r.timeline.start);
  const when = r.timeline.freedom <= r.timeline.start ? `, ${COUNT_WORD[away] ?? away} years from now` : gap > 0 ? `, ${gap === 1 ? "a year" : `${gap} years`} into freedom` : "";
  return `If the nest egg is under ${estimate(c.amount)} in ${c.year}${when}, you're tracking a worse market. Kumiren checks this at each check-in.`;
}

/**
 * The same figures as `onPlanSegments` and `marketsSegments`, for a change: each as it is now and as it would be
 * ("Core 92% → 96% funded · needs last in 67% → 70% of market runs").
 */
export function changeSegments(from: Result, to: Result): Segment[] {
  const funded = (x: Result) => fundedPercent(x.onPlan.coreCoverage);
  const out: Segment[] = [{ text: "Core " }, { text: `${funded(from)} → ${funded(to)}`, tone: "green" }, { text: " funded" }];
  const a = from.odds.markets;
  const b = to.odds.markets;
  if (!a || !b) return [...out, { text: " · working out the market runs…", markets: true }];
  return [...out, { text: " · needs last in ", markets: true }, { text: `${chancePercent(a.needsHold)} → ${chancePercent(b.needsHold)}`, tone: "green", markets: true }, { text: " of market runs", markets: true }];
}

/** What the balance chart shows, in one line: the same words as its picture, so the text and the chart say the same. */
export function balanceChartSays(r: Result): string {
  if (r.years.length === 0) return "No years to show: the plan ends before today.";
  const first = r.years[0].year;
  const last = r.years.at(-1)!.year;
  const path = r.onPlan.path;
  const top = path.reduce((best, v, i) => (v > path[best] ? i : best), 0);
  const out = planRunsOut(r);
  const end = out !== null ? `, and the money runs out in ${out}` : `, and ${estimate(Math.max(0, path.at(-1) ?? 0))} is left at the end`;
  return `Year-end nest egg on your plan in today's dollars, ${first} to ${last}: it peaks at ${estimate(Math.max(0, path[top] ?? 0))} in ${r.years[top]?.year ?? first}${end}.`;
}

const COUNT_WORD = ["no", "one", "two", "three"];

/** The heading over the moves listed at the end of setup says how many there are, not how many there might have been. */
export function movesTitle(n: number): string {
  return n === 1 ? "The move that matters most" : `The ${COUNT_WORD[n] ?? n} moves that matter most`;
}

/** One line of commentary for a year in the year-by-year view. */
export function yearCommentary(row: PlanYearRow, prev: PlanYearRow | undefined, r: Result): string {
  const parts: string[] = [];
  const kinds = new Set(row.events.map((e) => e.kind));
  if (row.phase === "saving") {
    const growth = row.endBalance - (prev?.endBalance ?? row.endBalance - row.contributions);
    // The plan starts this month, so its first row holds only the months left in this year: say so, or a small first saving reads as a mistake.
    const left = prev ? 12 : 12 - (r.timeline.start % 12);
    const lead = left < 12 ? `${left === 1 ? "One month" : `${left} months`} left this year: save` : "Save";
    parts.push(`${lead} ${estimate(row.contributions)}; balance ${growth >= 0 ? "grows" : "falls"} to ${estimate(row.endBalance)}.`);
  } else if (row.phase === "transition") {
    parts.push(row.withdrawals < 0 ? `Freedom begins. Income covers every goal; ${estimate(-row.withdrawals)} goes back into savings.` : `Freedom begins. ${estimate(row.withdrawals)} withdrawn this year for ${estimate(row.goalSpending)} of goals.`);
  } else if (row.endBalance <= 0) {
    parts.push(`Costs of ${estimate(row.goalSpending)} with ${row.income > 0 ? `${estimate(row.income)} of income` : "no income"} and nothing left to draw on.`);
  } else {
    const covered = row.goalSpending > 0 ? Math.min(1, row.income / row.goalSpending) : 0;
    parts.push(
      row.withdrawals < 0
        ? `Income covers every goal; ${estimate(-row.withdrawals)} goes back into savings.`
        : `Draw ${estimate(row.withdrawals)}${covered > 0 ? `; income covers ${percent(covered)} of the year's costs` : ""}.`,
    );
  }
  if (kinds.has("sale")) {
    const sold = r.assets.filter((a) => a.sale && yearOfMonth(a.sale.month) === row.year);
    const net = sold.reduce((sum, a) => sum + (a.sale?.net ?? 0), 0);
    parts.push(net > 0 ? `A sale brings ${estimate(net)} into savings after costs, loans and tax.` : "A sale clears what's owed on it.");
  }
  if (kinds.has("purchase")) parts.push("A large one-time cost lands this year.");
  if (row.withdrawals > 0 && row.tax > 20_000 && row.tax > row.withdrawals * 0.25) parts.push(`About ${estimate(row.tax)} of it is tax.`);
  if (kinds.has("depletion")) parts.push("On your plan the money runs out here.");
  // Only between whole years: the first year holds only the months left in it.
  if (prev?.phase === "freedom" && prev.year > yearOfMonth(r.timeline.start) && row.builtIn > prev.builtIn * 1.5 && row.builtIn - prev.builtIn > 10_000) parts.push(`Built-in costs, such as health and long-term care, rise to ${estimate(row.builtIn)} from ${estimate(prev.builtIn)}.`);
  return parts.join(" ");
}
