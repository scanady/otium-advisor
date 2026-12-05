import { project, shiftRetirement } from "../engine";
import { ageLabel, duration, estimate, money, monthLabel, roundDownShown, roundUpShown } from "../format";
import { nameOf } from "../people";
import { meetsBars } from "./answer";
import { r2, withMonthlySaving } from "./helpers";
import { barsText, byObjective, closenessDiffers, compareMetrics, explain, standingText } from "./objective";
import { MOST_TRIM, trimGoals } from "./reach";
import type { Advice, Decision, DecisionContext, Evaluated, Option, OptionAction, StageModule } from "./types";
import type { Objective, Plan } from "../plan";

/**
 * The freedom decision's advice. A household that already meets both bars keeps what it has, unless another option that
 * meets them gets freedom sooner or asks less saving: it is satisficing, not ranking, so being told to work longer for a
 * richer worse market is never the answer to "are we fine?". When nothing the household set meets both bars, it says
 * so, offers what would (each priced), and offers the best of what falls short as a compromise: there is no
 * recommendation to follow, so none is made.
 */
function advise(ev: Evaluated[], obj: Objective): Advice {
  const offered = ev.filter((e) => !e.option.reaches);
  if (!offered.length || offered.some((e) => !e.metrics)) return byObjective(ev, obj);
  // What can be recommended: not ruled out, and not waiting on a saving limit nobody has given.
  const eligible = (e: Evaluated) => !e.option.ruledOut && !e.option.needsCap;
  const current = offered.find((e) => e.option.current)!;
  const cur = current.metrics!;
  if (meetsBars(cur, obj)) {
    const alts = offered.filter((e) => eligible(e) && !e.option.current && meetsBars(e.metrics!, obj)).sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj));
    const better = alts.filter((e) => e.metrics!.freedom < cur.freedom || (e.option.savesLess && e.metrics!.freedom <= cur.freedom)).sort((a, b) => a.metrics!.freedom - b.metrics!.freedom);
    if (better.length) {
      const best = better[0];
      const m = best.metrics!;
      const why = m.freedom < cur.freedom ? `It meets both bars with freedom ${duration(cur.freedom - m.freedom)} sooner, in ${monthLabel(m.freedom)}.` : `It meets both bars and asks you to save less.`;
      const flip = explain(best, current, obj).flip;
      return { recommended: best.option.id, reason: `${why} ${standingText(m)}`, flip: best.option.caveat ? `${best.option.caveat} ${flip ?? ""}`.trim() : flip };
    }
    return {
      recommended: current.option.id,
      reason: `It already meets both bars, so there's no need to change it. ${standingText(cur)}`,
      flip: alts.length ? explain(current, alts[0], obj).flip : null,
    };
  }
  if (offered.some((e) => eligible(e) && meetsBars(e.metrics!, obj))) return byObjective(ev, obj);
  const best = offered.filter(eligible).sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj))[0];
  const compromise = best && !best.option.current && closenessDiffers(best.metrics!, cur) && compareMetrics(best.metrics!, cur, obj) < 0 ? best : null;
  const reaches = ev.filter((e) => e.metrics && meetsBars(e.metrics, obj)).map((e) => e.option.id);
  return {
    recommended: null,
    reason: `Nothing here meets both bars. ${barsText(obj)} The plan as it stands. ${standingText(cur)}${compromise ? ` The best compromise. ${standingText(compromise.metrics!)}` : ""}`,
    flip: null,
    shortfall: { core: cur.coreOnPlan, needs: cur.needsHold, bar: obj.needsHold, reaches, compromise: compromise?.option.id ?? null },
  };
}

/**
 * An option's detail, ending in each person's new stop age when moving the date moves more than one person's: the
 * option's label names one date, so without this the second person's change shows only in "What changes".
 */
export function withStopAges(detail: string, plan: Plan, moved: Plan): string {
  const changed = moved.people.map((p, i) => ({ p, i })).filter(({ p, i }) => p.retireAge !== plan.people[i].retireAge);
  if (changed.length < 2) return `${detail}.`;
  return `${detail}; ${changed.map(({ p, i }) => `${nameOf(p, i)} works until ${ageLabel(p.retireAge)}`).join(", ")}.`;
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
      detail: withStopAges(`${duration(shift)} ${shift < 0 ? "sooner" : "later"}, at today's saving: the date it all funds`, plan, shiftRetirement(plan, shift, today)),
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
      detail: more ? `${estimate(need - contribution)} more a month until you stop working: the least that funds the core on your plan.` : `${estimate(contribution - need)} less a month, and the core is still funded on your plan.`,
      apply: (p) => withMonthlySaving(p, need),
      ruledOut: savingRuledOut(need),
      needsCap: more && max === null && !savingRuledOut(need),
      savesLess: !more,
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
        detail: withStopAges(`The most ${maxFrom}, and the date it all funds then: ${duration(at - t.freedom)} ${at < t.freedom ? "sooner" : "later"}`, plan, shiftRetirement(plan, at - t.freedom, today)),
        apply: (p) => shiftRetirement(withMonthlySaving(p, stretch), at - t.freedom, today),
        actions: [savingAction(stretch)],
      });
    }
  }
  if (ctx.reach) {
    // Nothing above meets both bars: what would, priced.
    const { shift, saving, trim } = ctx.reach;
    // What the goals that repeat cost in a year, in today's dollars.
    const yearly = plan.goals.reduce((n, g) => n + (g.frequency === "recurring" ? g.amount / Math.max(1, g.everyYears) : 0), 0);
    if (shift !== null && !(r.earliestFreedom !== null && t.freedom + shift === r.earliestFreedom)) {
      freedomOptions.push({
        id: "safe-date",
        label: `Freedom in ${monthLabel(t.freedom + shift)}, saving ${money(contribution)} a month`,
        detail: withStopAges(`${duration(shift)} later: the earliest freedom that meets both your bars`, plan, shiftRetirement(plan, shift, today)),
        apply: (p) => shiftRetirement(p, shift, today),
        caveat: `That's ${duration(shift)} more work${couple ? " for each of you" : ""}.`,
        reaches: true,
      });
    }
    if (saving !== null && saving !== offeredSaving) {
      freedomOptions.push({
        id: "safe-saving",
        label: `Save ${estimate(saving)} a month, keep ${monthLabel(t.freedom)}`,
        detail: `${estimate(saving - contribution)} more a month until you stop working: the least that meets both your bars, funding the core on your plan and keeping needs lasting to the end in a worse market.`,
        apply: (p) => withMonthlySaving(p, saving),
        ruledOut: savingRuledOut(saving),
        needsCap: max === null && saving > contribution && !savingRuledOut(saving),
        actions: [savingAction(saving)],
        reaches: true,
      });
    }
    if (trim !== null && trim <= MOST_TRIM) {
      freedomOptions.push({
        id: "safe-trim",
        label: `Spend ${trim}% less on every goal, keep ${monthLabel(t.freedom)}`,
        detail: `${yearly > 0 ? `About ${estimate((yearly * trim) / 100)} a year less on the goals that repeat, ` : ""}at today's saving: the least cut that meets both your bars.`,
        apply: (p) => trimGoals(p, trim),
        actions: [{ text: `Lower each goal's yearly cost by ${trim}% in the plan, and decide what that means for each`, who: "you", dueDays: 30 }],
        reaches: true,
      });
    }
  }
  if (working.length && !freedomOptions.some((o) => o.id === "date" && r.earliestFreedom === t.freedom + 12)) {
    freedomOptions.push({ id: "later", label: `One year later, ${monthLabel(t.freedom + 12)}`, detail: withStopAges("Each of you works a year more, at today's saving", plan, shiftRetirement(plan, 12, today)), apply: (p) => shiftRetirement(p, 12, today) });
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
    urgency: r.gap > 0 && r.requiredMonthly !== null ? ((r.onPlan.layers[0]?.funded ?? 1) < 1 ? "now" : "soon") : undefined,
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
