import { firstRetiree, monthAtAge, project, shiftRetirement } from "@kumiren/engine";
import { chancePercent, ageLabel, duration, estimate, money, monthLabel, roundDownShown, roundUpShown } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { meetsBars } from "./answer";
import { goalChanges, leaveOut, r2, trimWants, withMonthlySaving } from "./helpers";
import { barsText, byObjective, closenessDiffers, compareMetrics, explain, standingText } from "./objective";
import { MOST_TRIM, trimGoals } from "./reach";
import { claimsOf, withFree } from "./search";
import { taxActions, taxChoiceWords } from "./withdrawals";
import type { Advice, Decision, DecisionContext, Evaluated, Option, OptionAction, StageModule } from "./types";
import { confirmedSaving, type Objective, type Plan } from "@kumiren/engine/plan";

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
 * What an option that spends less says it costs, in the household's own goals. For the suggestion it leads the reason, so it
 * is the first thing said beside the option; for the best compromise (when nothing is suggested) it follows what the reason
 * says about the bars.
 */
function withCosts(advice: Advice, costs: Record<string, string>): Advice {
  const id = advice.recommended ?? advice.shortfall?.compromise;
  const cost = id ? costs[id] : undefined;
  if (!cost) return advice;
  return advice.recommended
    ? { ...advice, reason: `What it costs you in your goals: ${cost}. ${advice.reason}` }
    : { ...advice, reason: `${advice.reason} The compromise costs you in your goals: ${cost}.` };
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

/* --- spending: what the goals cost is a lever beside the date and the saving */

/** Wants are cut in steps of this many percent: a figure a person can say aloud. */
const WANT_STEP = 5;
/** The cuts to wants a combined option tries, least first: a fifth is what most households can live with, and never more than half. */
const COMBINED_TRIMS = [20, 30, 40, 50];
/** A combination is offered only when it gets freedom this many months sooner than the date and the saving alone. */
const MATERIAL_MONTHS = 12;
/** The latest date a search looks to, as the age of the first of you to stop: where `earliestFreedom` stops. */
const LATEST_AGE = 80;

const EPS = 1e-9;

/** Whether the steady path funds the whole core: the first bar. */
const fundsCore = (plan: Plan, today: Date) => project(plan, { today, runs: 0, skipEarliest: true }).onPlan.coreCoverage >= 1 - EPS;

/** The smallest `n` in `1..hi` for which `ok` holds, assuming it holds from there on; null when it doesn't hold at `hi`. */
function leastStep(hi: number, ok: (n: number) => boolean): number | null {
  if (!ok(hi)) return null;
  let [lo, top] = [1, hi];
  while (lo < top) {
    const mid = Math.floor((lo + top) / 2);
    if (ok(mid)) top = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** What spending less could do for a plan whose core is short. */
export interface Spending {
  /** The least cut to wants, in whole percents, that funds the core at the planned date and today's saving; 100 when only leaving every want out does; null when no cut to wants does. */
  trim: number | null;
  /** The one want that, left out alone, funds the core (when cutting wants does and no one cut would have to take them all). */
  goal: { id: string; name: string } | null;
  /** A cut to wants (the least of `COMBINED_TRIMS` that helps), the saving pay allows and the date that then funds everything; null when none gets freedom clearly sooner than the date and the saving alone. */
  combined: { trim: number; saving: number; at: number } | null;
  /** What leaving out every want would do for the date, at the saving pay allows (the months sooner everything would fund); null when a cut to wants already funds the core, or no date is found to compare. */
  bare: { months: number; saving: number } | null;
  /** When built-in costs and needs alone are beyond the plan at any date, said in plain words with the figures. */
  needs: string | null;
  /** The same shortfall, a year. */
  needsShort: number;
}

const solved = new WeakMap<Plan, { day: string; spending: Spending }>();

/**
 * Works out what spending less could do, with the projection on a few variations of the plan: kept for the plan it was
 * worked out for, since every page that lists the decisions asks again.
 */
export function solveSpending(ctx: DecisionContext): Spending {
  const { plan, today, result: r, timeline: t, working, couple } = ctx;
  const day = today.toDateString();
  const kept = solved.get(plan);
  if (kept?.day === day) return kept.spending;

  const contribution = plan.savings.monthlyContribution;
  const max = plan.objective.maxMonthlySaving;
  // The saving pay allows, as the stretch option reads it; today's when there is no room or no limit is known.
  const top = max !== null && max >= contribution + 50 ? roundDownShown(max) : contribution;
  const wants = plan.goals.filter((g) => g.priority === "want" && g.amount > 0);

  let trim: number | null = null;
  let goal: Spending["goal"] = null;
  let combined: Spending["combined"] = null;
  let bare: Spending["bare"] = null;
  if (wants.length) {
    const steps = 100 / WANT_STEP;
    const k = leastStep(steps, (n) => fundsCore(n === steps ? leaveOut(plan, wants.map((g) => g.id)) : trimWants(plan, n * WANT_STEP), today));
    trim = k === null ? null : k * WANT_STEP;
    if (trim !== null && trim < 100 && wants.length > 1) {
      const share = (id: string) => r.goals.find((g) => g.id === id)?.nestEggShare ?? 0;
      const largest = wants.reduce((a, b) => (share(b.id) > share(a.id) ? b : a));
      // Only a want that is most of what wants cost is worth naming apart from the cut to all of them.
      if (share(largest.id) >= wants.reduce((n, g) => n + share(g.id), 0) / 2 && fundsCore(leaveOut(plan, [largest.id]), today)) goal = { id: largest.id, name: largest.name };
    }
    if (trim === null && working.length) {
      const earliest = (p: Plan) => project(withMonthlySaving(p, top), { today, runs: 0 }).earliestFreedom;
      // What the date and the saving do without touching the wants: the combination has to beat it by a clear margin.
      const kept = top === contribution ? r.earliestFreedom : earliest(plan);
      const alone = Math.min(kept ?? Infinity, r.earliestFreedom ?? Infinity);
      const dates = new Map<number, number | null>();
      const sooner = (n: number) => {
        const at = earliest(trimWants(plan, COMBINED_TRIMS[n - 1]));
        dates.set(n, at);
        return at !== null && at <= alone - MATERIAL_MONTHS;
      };
      const k = leastStep(COMBINED_TRIMS.length, sooner);
      if (k !== null) combined = { trim: COMBINED_TRIMS[k - 1], saving: top, at: dates.get(k)! };
      else {
        // What leaving out every want would do, to say when even that moves little.
        const none = earliest(leaveOut(plan, wants.map((g) => g.id)));
        if (kept !== null && none !== null) bare = { months: kept - none, saving: top };
      }
    }
  }

  let needs: string | null = null;
  let needsShort = 0;
  if ((r.onPlan.layers[0]?.funded ?? 1) < 1 - EPS) {
    // The best the date and the saving can do: the latest date a search looks to, at the saving pay allows.
    const months = monthAtAge(plan.people[firstRetiree(plan.people)], LATEST_AGE) - t.freedom;
    const best = working.length && months > 0 ? project(shiftRetirement(withMonthlySaving(plan, top), months, today), { today, runs: 0, skipEarliest: true }) : r;
    const funded = best.onPlan.layers[0]?.funded ?? 1;
    if (funded < 1 - EPS) {
      const sum = (...groups: string[]) => best.costs.filter((c) => groups.includes(c.group)).reduce((n, c) => n + c.averageAnnual, 0);
      const cost = sum("base", "need");
      const income = Math.max(0, -sum("income"));
      // Income pays its part first; savings fund the rest as far as the steady path funds the needs layer.
      const pays = Math.min(cost, income + funded * Math.max(0, cost - income));
      needsShort = Math.round(cost / 100) * 100 - Math.round(pays / 100) * 100;
      const saves = plan.objective.maxMonthlySavingAuto ? estimate(top) : money(top);
      needs =
        `Built-in costs and needs alone come to about ${estimate(cost)} a year. Even if ${couple ? "the two of you kept working until the first of you is" : "you kept working until you are"} ${LATEST_AGE} and ${top > contribution ? "saved" : "kept saving"} ${saves} a month, your plan could pay only about ${estimate(pays)} of that, ${estimate(needsShort)} a year short. ` +
        `Spending less on wants can't close that, and needs are never cut.`;
    }
  }

  const spending = { trim, goal, combined, bare, needs, needsShort };
  solved.set(plan, { day, spending });
  return spending;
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
  const savingAction = (to: number): OptionAction => ({ text: `${to > contribution ? "Raise" : "Lower"} saving to ${estimate(to)} a month: payroll contributions and automatic transfers, then check the next statement`, who: "you", dueDays: 30 });
  // Pay is known only when every one of you still working has given take-home pay.
  const takeHome = working.length && working.every((p) => p.workIncome > 0) ? working.reduce((s, p) => s + p.workIncome, 0) / 12 : null;
  /** Why saving this much can't be the recommendation, when it can't. */
  // Some of you still working has no pay entered: what is entered still says a great deal about what can be saved.
  const payEntered = working.reduce((s, p) => s + p.workIncome, 0) / 12;
  const savingRuledOut = (need: number) =>
    need > contribution && max !== null && need > max
      ? `More than the ${maxText(max)} a month ${maxFrom}.`
      : need > contribution && takeHome !== null && need - contribution > takeHome
        ? `${estimate(need - contribution)} more a month is more than you take home (${estimate(takeHome)} a month).`
        : need > contribution && takeHome === null && payEntered > 0 && need - contribution > payEntered
          ? `${estimate(need - contribution)} more a month is more than all the pay entered (${estimate(payEntered)} a month). If there is other pay, add it on Money.`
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
        detail: `${estimate(saving - contribution)} more a month until you stop working: the least that meets both your bars, funding the core on your plan and having needs last to the end in at least ${chancePercent(plan.objective.needsHold)} of market runs.`,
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
  let bestLead = "";
  if (ctx.sooner) {
    // The same bars met sooner, by choices that ask nothing of anyone.
    const { shift, claims, tax } = ctx.sooner;
    const apply = (p: Plan) => withFree(shiftRetirement(p, shift, today), { claims, tax });
    const moved = apply(plan);
    const alone = ctx.reach?.shift ?? null;
    const claiming = claimsOf(moved).filter((c) => claimsOf(plan).find((x) => x.id === c.id)?.claimAge !== c.claimAge);
    const who = claiming.map((c) => `${nameOf(plan.people[c.person], c.person)} claims Social Security at ${ageLabel(c.claimAge)}`);
    const draws = tax.order !== plan.tax.order || tax.convertTo !== plan.tax.convertTo ? [taxChoiceWords(tax)] : [];
    const by = [...(who.length ? ["claiming"] : []), ...(draws.length ? ["withdrawing"] : [])].join(" and ");
    bestLead = alone === null ? `Work longer, ${by} better` : `Work longer, but ${duration(alone - shift)} less by ${by} better`;
    freedomOptions.push({
      id: "safe-best",
      label: `Freedom in ${monthLabel(t.freedom + shift)}, with better claiming and withdrawals`,
      detail: withStopAges(`${duration(shift)} later than planned${alone === null ? "" : `, but ${duration(alone - shift)} sooner than without them`}: ${[...who, ...draws].join("; ")}`, plan, moved),
      apply,
      caveat: `That's ${duration(shift)} more work${couple ? " for each of you" : ""}.`,
      takes: [...who, ...draws].map((x) => x[0].toUpperCase() + x.slice(1)).join(". "),
      reaches: true,
      actions: [
        ...claiming.map((c) => ({ text: `Claim Social Security for ${nameOf(plan.people[c.person], c.person)} at ${ageLabel(c.claimAge)}, applying about three months before at ssa.gov`, who: "you" as const, dueDays: null })),
        ...(draws.length ? taxActions(tax) : []),
      ],
    });
  }
  /* --- spending, when the core is short: wants are the lever the household can pull without working longer; needs are never cut */
  const costs: Record<string, string> = {};
  const spend = r.onPlan.coreCoverage < 1 - EPS ? solveSpending(ctx) : null;
  let wantsNote: string | null = null;
  if (spend) {
    const wants = plan.goals.filter((g) => g.priority === "want" && g.amount > 0);
    const spendsLess = (option: Option & { apply: (p: Plan) => Plan }) => {
      costs[option.id] = goalChanges(plan, option.apply(plan));
      freedomOptions.push(option);
    };
    const keeps = `at today's saving, keeping ${monthLabel(t.freedom)}`;
    if (spend.trim !== null && spend.trim < 100) {
      const pct = spend.trim;
      const apply = (p: Plan) => trimWants(p, pct);
      spendsLess({
        id: "trim-wants",
        lever: "spending",
        label: `Trim wants by ${pct}%, keep ${monthLabel(t.freedom)}`,
        detail: `${goalChanges(plan, apply(plan))}. The least cut to wants that funds the core on your plan, ${keeps}.`,
        apply,
        caveat: pct >= 50 ? "That's more than half of what you planned for wants." : undefined,
        actions: [{ text: `Lower what each want costs in the plan by ${pct}%, and decide what that means for each`, who: "you", dueDays: 30 }],
      });
    }
    if (spend.trim === 100) {
      const named = wants.map((g) => g.name.trim() || "an unnamed goal");
      const apply = (p: Plan) => leaveOut(p, wants.map((g) => g.id));
      spendsLess({
        id: "leave-wants",
        lever: "spending",
        label: `Leave out ${named.length <= 2 ? named.join(" and ") : "the wants"}, keep ${monthLabel(t.freedom)}`,
        detail: `${goalChanges(plan, apply(plan))}. Cutting wants any less leaves the core short; leaving them all out funds it, ${keeps}.`,
        apply,
        caveat: "That's all of what you planned for wants.",
        actions: [{ text: `Take ${named.length <= 2 ? named.join(" and ") : "the wants"} out of the plan, and decide what that means in practice`, who: "you", dueDays: 30 }],
      });
    }
    if (spend.goal) {
      const { id, name } = spend.goal;
      const apply = (p: Plan) => leaveOut(p, [id]);
      spendsLess({
        id: "leave-goal",
        lever: "spending",
        label: `Leave out ${name.trim() || "an unnamed goal"}, keep ${monthLabel(t.freedom)}`,
        detail: `${goalChanges(plan, apply(plan))}. Leaving out just this one funds the core on your plan, ${keeps}; the rest of your wants stay.`,
        apply,
        actions: [{ text: `Take ${name.trim() || "this goal"} out of the plan, and decide what that means in practice`, who: "you", dueDays: 30 }],
      });
    }
    if (spend.combined) {
      const { trim, saving, at } = spend.combined;
      // Saving that keeps the date, when it is within reach, beats any combination that moves it.
      const saved = freedomOptions.find((o) => o.id === "saving");
      if (!saved || saved.ruledOut) {
        const shift = at - t.freedom;
        const apply = (p: Plan) => shiftRetirement(withMonthlySaving(trimWants(p, trim), saving), shift, today);
        const more = saving > contribution;
        const when = shift === 0 ? "the date you have" : `${duration(Math.abs(shift))} ${shift < 0 ? "sooner" : "later"}`;
        spendsLess({
          id: "trim-stretch",
          lever: "spending",
          label: `Trim wants by ${trim}%, save ${more ? maxText(saving) : money(saving)} a month, freedom in ${monthLabel(at)}`,
          detail: withStopAges(`${goalChanges(plan, apply(plan))}. ${more ? `The most ${maxFrom}` : "Today's saving"}, and the date it all funds then: ${when}`, plan, apply(plan)),
          apply,
          caveat: shift > 0 ? `That's ${duration(shift)} more work${couple ? " for each of you" : ""}.` : undefined,
          ruledOut: more ? savingRuledOut(saving) : undefined,
          actions: [
            ...(more ? [savingAction(saving)] : []),
            { text: `Lower what each want costs in the plan by ${trim}%, and decide what that means for each`, who: "you", dueDays: 30 },
          ],
        });
      }
    }
    // When even leaving out every want moves the date by less than a year, say so: the gap is not in the wants.
    if (spend.bare && spend.bare.months < MATERIAL_MONTHS && !freedomOptions.some((o) => o.id === "trim-stretch")) {
      const { months, saving } = spend.bare;
      wantsNote = `Wants are not where the gap is: leaving out every one would bring freedom ${months > 0 ? `only ${duration(months)} sooner` : "no sooner"}, ${saving > contribution ? "even at the most you could save" : "at today's saving"}.`;
    }
  }
  // Needs are beyond the plan and no date funds it all: one more year says nothing, so what a long working life does is priced too.
  const to70 = working.length ? monthAtAge(plan.people[firstRetiree(plan.people)], 70) - t.freedom : 0;
  if (spend?.needs && r.earliestFreedom === null && to70 > 12) {
    freedomOptions.push({ id: "to-70", label: `Freedom in ${monthLabel(t.freedom + to70)}, saving ${money(contribution)} a month`, detail: withStopAges(`${duration(to70)} later, at today's saving`, plan, shiftRetirement(plan, to70, today)), apply: (p) => shiftRetirement(p, to70, today) });
  }
  if (working.length && !freedomOptions.some((o) => o.id === "date" && r.earliestFreedom === t.freedom + 12)) {
    freedomOptions.push({ id: "later", label: `One year later, ${monthLabel(t.freedom + 12)}`, detail: withStopAges("Each of you works a year more, at today's saving", plan, shiftRetirement(plan, 12, today)), apply: (p) => shiftRetirement(p, 12, today) });
  }
  // Said in the household's terms before the figures, and what an option asks for beyond the saving anyone has seen.
  const shiftNow = r.earliestFreedom === null ? 0 : r.earliestFreedom - t.freedom;
  const leads: Record<string, string> = {
    date: shiftNow < 0 ? "Stop sooner" : "Work longer",
    saving: "Save more, keep your date",
    stretch: "Save more and work longer",
    "safe-date": "Work longer to meet both bars",
    "safe-best": bestLead,
    "safe-saving": "Save more to keep your date and meet both bars",
    "safe-trim": "Spend less on every goal to keep your date",
    "trim-wants": "Trim wants, keep your date",
    "leave-wants": "Leave out the wants, keep your date",
    "trim-stretch": "Trim wants, save more, work longer",
    "to-70": couple ? "Work until the first of you is 70" : "Work until 70",
    later: "Work one more year",
  };
  const bases: Record<string, string> = {
    date: "The date everything is funded at today's saving.",
    saving: "The least saving that funds the core on your plan.",
    stretch: `The most ${maxFrom}, and the date everything is funded then.`,
    "safe-date": "The earliest freedom that meets both your bars.",
    "safe-best": "The earliest freedom that meets both your bars, with the best claiming ages and withdrawals we found.",
    "safe-saving": "The least saving that meets both your bars.",
    "safe-trim": "The least cut that meets both your bars.",
    "trim-wants": "The least cut to wants that funds the core on your plan.",
    "leave-wants": "Cutting wants any less leaves the core short.",
    "leave-goal": "Leaving out this one alone funds the core; the rest of your wants stay.",
    "trim-stretch": "The least cut to wants that brings freedom at least a year sooner, and the date everything is funded then.",
  };
  const seen = confirmedSaving(plan);
  for (const o of freedomOptions) {
    o.lead = o.current ? "Keep your date and today's plan" : o.id === "leave-goal" ? `Leave out ${spend?.goal?.name.trim() || "one goal"} to keep your date` : o.id === "saving" && o.savesLess ? "Save less and still keep your date" : leads[o.id];
    o.basis = bases[o.id];
    const to = o.apply?.(plan).savings.monthlyContribution;
    if (to !== undefined && to - seen >= 50) o.confirm = `${estimate(to - seen)} a month more than the ${money(seen)} you've confirmed saving. Confirm where it will come from before you agree.`;
  }
  out.push({
    key: "freedom-date",
    stage: "freedom",
    question: "When does freedom start, and what will you save until then?",
    why:
      (spend?.needs ? `${spend.needs} ` : "") +
      (wantsNote ? `${wantsNote} ` : "") +
      (spend?.needs ? "" : r.gap > 0
        ? `Today's path reaches ${estimate(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}; everything you want takes ${estimate(r.requirement.nestEgg)}.`
        : `Today's path reaches ${estimate(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}, ${estimate(-r.gap)} more than everything you want takes. You have room to choose.`),
    needsShort: spend?.needs ? spend.needsShort : undefined,
    advisor: "you",
    needs: ["savings", "spending", "social-security", "income", "pay", "asset"],
    after: ["goal-priority"],
    provisional: null,
    priced: true,
    options: freedomOptions,
    advise: (ev, obj) => withCosts(advise(ev, obj), costs),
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
