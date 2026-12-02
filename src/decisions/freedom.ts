import { project, shiftRetirement } from "../engine";
import { duration, estimate, money, monthLabel } from "../format";
import { r2, withMonthlySaving } from "./helpers";
import { byObjective } from "./objective";
import type { Decision, DecisionContext, Option, OptionAction, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan, today, result: r, timeline: t, working } = ctx;
  const out: Decision[] = [];

  /* --- freedom date */

  const contribution = plan.savings.monthlyContribution;
  const max = plan.objective.maxMonthlySaving;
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
  const savingAction = (to: number): OptionAction => ({ text: `${to > contribution ? "Raise" : "Lower"} saving to ${money(to)} a month: payroll contributions and automatic transfers`, who: "you", dueDays: 30 });
  if (r.requiredMonthly !== null && Math.abs(r.requiredMonthly - contribution) >= 100) {
    // Up to the next step, never down: what it says is what funds everything.
    let need = Math.ceil(r.requiredMonthly / 50) * 50;
    // The saving that lands on the nest egg moves a little as saving moves (tax, matches, timing): check it, and step up until nothing is short.
    for (let i = 0; i < 8 && need > contribution && project(withMonthlySaving(plan, need), { today, runs: 0, skipEarliest: true }).gap > 0; i++) need += 50;
    const more = need > contribution;
    // Pay is known only when every one of you still working has given take-home pay.
    const takeHome = working.length && working.every((p) => p.workIncome > 0) ? working.reduce((s, p) => s + p.workIncome, 0) / 12 : null;
    freedomOptions.push({
      id: "saving",
      label: `Save ${money(need)} a month, keep ${monthLabel(t.freedom)}`,
      detail: more ? `${money(need - contribution)} more a month until you stop working.` : `${money(contribution - need)} less a month, and everything is still funded.`,
      apply: (p) => withMonthlySaving(p, need),
      caveat: more && max === null ? `Only if you can find ${money(need - contribution)} more a month from pay without strain; say the most you could save under "How we'll choose".` : undefined,
      ruledOut:
        more && max !== null && need > max
          ? `More than the ${money(max)} a month you said you could save.`
          : more && takeHome !== null && need - contribution > takeHome
            ? `${money(need - contribution)} more a month is more than you take home (${money(takeHome)} a month).`
            : undefined,
      actions: [savingAction(need)],
    });
  }
  if (working.length && max !== null && max >= contribution + 50 && (r.requiredMonthly === null || r.requiredMonthly > max)) {
    const stretched = withMonthlySaving(plan, max);
    const at = project(stretched, { today, runs: 0 }).earliestFreedom;
    if (at !== null && at !== t.freedom && at !== r.earliestFreedom) {
      freedomOptions.push({
        id: "stretch",
        label: `Save ${money(max)} a month, freedom in ${monthLabel(at)}`,
        detail: `The most you said you could save, and the date it all funds then: ${duration(at - t.freedom)} ${at < t.freedom ? "sooner" : "later"}.`,
        apply: (p) => shiftRetirement(withMonthlySaving(p, max), at - t.freedom, today),
        actions: [savingAction(max)],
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
    advise: byObjective,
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
