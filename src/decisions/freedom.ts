import { project, shiftRetirement } from "../engine";
import { duration, estimate, money, monthLabel, outOf100 } from "../format";
import { r2, roundDownShown, roundUpShown, withMonthlySaving } from "./helpers";
import { byObjective, compareMetrics, differs, safe } from "./objective";
import { trimGoals } from "./reach";
import type { Advice, Decision, DecisionContext, Evaluated, Option, OptionAction, StageModule } from "./types";
import type { Objective } from "../plan";

/**
 * The freedom decision's advice. When nothing the household set keeps needs safe, it says so, offers
 * what would (each priced), and offers the best of what falls short as a compromise: there is no
 * recommendation to follow, so none is made.
 */
function advise(ev: Evaluated[], obj: Objective): Advice {
  const offered = ev.filter((e) => !e.option.reaches);
  // An option that reaches the bar but is ruled out (more than could be saved) is not an answer.
  if (!offered.length || offered.some((e) => !e.metrics) || offered.some((e) => !e.option.ruledOut && safe(e.metrics!, obj))) return byObjective(ev, obj);
  const bar = outOf100(obj.needsSafe);
  const current = offered.find((e) => e.option.current)!;
  const best = offered.filter((e) => !e.option.ruledOut && !safe(e.metrics!, obj)).sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj))[0];
  const compromise = best && !best.option.current && differs(best.metrics!.needsLast, current.metrics!.needsLast) ? best : null;
  const reaches = ev.filter((e) => e.metrics && safe(e.metrics, obj)).map((e) => e.option.id);
  return {
    recommended: null,
    reason: `Nothing here keeps needs safe in ${bar} futures; the plan as it stands manages ${outOf100(current.metrics!.needsLast)}.${compromise ? ` The best compromise reaches ${outOf100(compromise.metrics!.needsLast)}, still short of ${bar}.` : ""}`,
    flip: null,
    shortfall: { now: current.metrics!.needsLast, bar: obj.needsSafe, reaches, compromise: compromise?.option.id ?? null },
  };
}

function decide(ctx: DecisionContext): Decision[] {
  const { plan, today, result: r, timeline: t, working, couple } = ctx;
  const out: Decision[] = [];

  /* --- freedom date */

  const contribution = plan.savings.monthlyContribution;
  const max = plan.objective.maxMonthlySaving;
  // The default for "the most you could save" follows take-home pay: it is the plan's guess, not something anyone said.
  const maxFrom = plan.objective.maxMonthlySavingAuto ? "your pay suggests you could save" : "you set as what you could save";
  const maxText = (n: number) => (plan.objective.maxMonthlySavingAuto ? estimate(n) : money(n));
  const freedomOptions: Option[] = [{ id: "keep", label: `Keep ${monthLabel(t.freedom)}, saving ${money(contribution)} a month`, detail: "The plan as it stands.", current: true }];
  // Once everyone has stopped working there's no date left to move.
  if (working.length && r.earliestFreedom !== null && Math.abs(r.earliestFreedom - t.freedom) >= 3) {
    const shift = r.earliestFreedom - t.freedom;
    freedomOptions.push({
      id: "date",
      label: `Freedom in ${monthLabel(r.earliestFreedom)}`,
      detail: `${duration(shift)} ${shift < 0 ? "sooner" : "later"}, at today's saving: the date it all funds.`,
      apply: (p) => shiftRetirement(p, shift, today),
      caveat: shift > 0 ? `That's ${duration(shift)} more work for each of you.` : undefined,
    });
  }
  const savingAction = (to: number): OptionAction => ({ text: `${to > contribution ? "Raise" : "Lower"} saving to ${estimate(to)} a month: payroll contributions and automatic transfers`, who: "you", dueDays: 30 });
  // Pay is known only when every one of you still working has given take-home pay.
  const takeHome = working.length && working.every((p) => p.workIncome > 0) ? working.reduce((s, p) => s + p.workIncome, 0) / 12 : null;
  /** Why saving this much can't be the recommendation, when it can't. */
  const savingRuledOut = (need: number) =>
    need > contribution && max !== null && need > max
      ? `More than the ${maxText(max)} a month ${maxFrom}.`
      : need > contribution && takeHome !== null && need - contribution > takeHome
        ? `${estimate(need - contribution)} more a month is more than you take home (${estimate(takeHome)} a month).`
        : undefined;
  let offeredSaving: number | null = null;
  if (r.requiredMonthly !== null && Math.abs(r.requiredMonthly - contribution) >= 100) {
    // Up to the next step, never down: what it says is what funds everything.
    let need = roundUpShown(r.requiredMonthly);
    // The saving that lands on the nest egg moves a little as saving moves (tax, matches, timing): check it, and step up until nothing is short.
    for (let i = 0; i < 8 && need > contribution && project(withMonthlySaving(plan, need), { today, runs: 0, skipEarliest: true }).gap > 0; i++) need = roundUpShown(need + 1);
    const more = need > contribution;
    offeredSaving = need;
    freedomOptions.push({
      id: "saving",
      label: `Save ${estimate(need)} a month, keep ${monthLabel(t.freedom)}`,
      detail: more ? `${estimate(need - contribution)} more a month until you stop working.` : `${estimate(contribution - need)} less a month, and everything is still funded.`,
      apply: (p) => withMonthlySaving(p, need),
      caveat: more && max === null ? `Only if you can find ${estimate(need - contribution)} more a month from pay without strain; set the most you could save under "How we'll choose".` : undefined,
      ruledOut: savingRuledOut(need),
      actions: [savingAction(need)],
    });
  }
  if (working.length && max !== null && max >= contribution + 50 && (r.requiredMonthly === null || r.requiredMonthly > max)) {
    // Whole figures at the precision they read in, so the label says what is set.
    const stretch = roundDownShown(max);
    const stretched = withMonthlySaving(plan, stretch);
    const at = project(stretched, { today, runs: 0 }).earliestFreedom;
    if (at !== null && at !== t.freedom && at !== r.earliestFreedom) {
      freedomOptions.push({
        id: "stretch",
        label: `Save ${maxText(stretch)} a month, freedom in ${monthLabel(at)}`,
        detail: `The most ${maxFrom}, and the date it all funds then: ${duration(at - t.freedom)} ${at < t.freedom ? "sooner" : "later"}.`,
        apply: (p) => shiftRetirement(withMonthlySaving(p, stretch), at - t.freedom, today),
        actions: [savingAction(stretch)],
      });
    }
  }
  if (ctx.reach) {
    // Nothing above keeps needs safe: what would, priced.
    const { shift, saving, trim } = ctx.reach;
    const bar = outOf100(plan.objective.needsSafe);
    // What the goals that repeat cost in a year, in today's dollars.
    const yearly = plan.goals.reduce((n, g) => n + (g.frequency === "recurring" ? g.amount / Math.max(1, g.everyYears) : 0), 0);
    if (shift !== null && !(r.earliestFreedom !== null && t.freedom + shift === r.earliestFreedom)) {
      freedomOptions.push({
        id: "safe-date",
        label: `Freedom in ${monthLabel(t.freedom + shift)}, saving ${money(contribution)} a month`,
        detail: `${duration(shift)} later: the earliest freedom that keeps needs safe in ${bar} futures.`,
        apply: (p) => shiftRetirement(p, shift, today),
        caveat: `That's ${duration(shift)} more work${couple ? " for each of you" : ""}.`,
        reaches: true,
      });
    }
    if (saving !== null && saving !== offeredSaving) {
      freedomOptions.push({
        id: "safe-saving",
        label: `Save ${estimate(saving)} a month, keep ${monthLabel(t.freedom)}`,
        detail: `${estimate(saving - contribution)} more a month until you stop working: the least that keeps needs safe in ${bar} futures.`,
        apply: (p) => withMonthlySaving(p, saving),
        ruledOut: savingRuledOut(saving),
        actions: [savingAction(saving)],
        reaches: true,
      });
    }
    if (trim !== null) {
      freedomOptions.push({
        id: "safe-trim",
        label: `Spend ${trim}% less on every goal, keep ${monthLabel(t.freedom)}`,
        detail: `${yearly > 0 ? `About ${estimate((yearly * trim) / 100)} a year less on the goals that repeat, ` : ""}at today's saving: the least cut that keeps needs safe in ${bar} futures.`,
        apply: (p) => trimGoals(p, trim),
        actions: [{ text: `Lower each goal's yearly cost by ${trim}% in the plan, and decide what that means for each`, who: "you", dueDays: 30 }],
        reaches: true,
      });
    }
  }
  if (working.length && !freedomOptions.some((o) => o.id === "date" && r.earliestFreedom === t.freedom + 12)) {
    freedomOptions.push({ id: "later", label: `One year later, ${monthLabel(t.freedom + 12)}`, detail: "Each of you works a year more, at today's saving.", apply: (p) => shiftRetirement(p, 12, today) });
  }
  out.push({
    key: "freedom-date",
    stage: "freedom",
    question: "When does freedom start, and what will you save until then?",
    why:
      r.gap > 0
        ? `Today's path reaches ${estimate(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}; everything you want takes ${estimate(r.requirement.nestEgg)}.`
        : `Today's path reaches ${estimate(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}, ${estimate(-r.gap)} more than everything you want takes. You have room to choose.`,
    advisor: "you",
    needs: ["savings", "spending", "social-security", "income", "pay", "asset"],
    after: ["goal-priority"],
    provisional: null,
    priced: true,
    options: freedomOptions,
    advise,
    urgency: r.gap > 0 && r.requiredMonthly !== null ? ((r.tiers.find((x) => x.tier === "need")?.covered ?? 1) < 1 ? "now" : "soon") : undefined,
    questions: ["Which matters more to us: the date, or every goal on the list?", "Is there a mix (a bit later, a bit less travel) we'd both accept?"],
    basisOf: ({ plan: p }) => JSON.stringify([p.people.map((x) => [x.retireAge, x.lifeExpectancy]), r2(p.savings.monthlyContribution), p.goals.map((g) => [g.id, g.priority]), p.legacy.mode]),
    revisitMonths: 12,
  });

  return out;
}

export const freedom: StageModule = {
  id: "freedom", title: "Freedom date", heading: "When, and what it takes", lead: "The date and the saving rate are two ends of one rope. Pick the pair you'll live with.",
  decide,
};
