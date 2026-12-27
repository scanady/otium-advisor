import { chanceChange, chancePercent, duration, estimate, plural } from "@kumiren/engine/format";
import type { DecisionMetrics, Objective } from "@kumiren/engine/plan";
import { youAll } from "@kumiren/engine/people";
import { addsOf, BETTER, coreFunded, listNames, meetsBars, needsHeld, WORSE, worseGap } from "./answer";
import { band, closenessDiffers, compareMetrics } from "./objective";
import type { Advice, Decision, Evaluated } from "./types";

/**
 * How sure a suggestion is, in plain words: how close the runner-up is on the household's own
 * objective, and the one change that would put it first. "Not sure" is a normal answer here, not an error.
 */
export interface Confidence {
  kind: "clear" | "close" | "level" | "preference" | "alone" | "rule" | "yours";
  /** A word for it: "Clear call", "Close call". */
  label: string;
  /** How close it is, in the household's own figures: one sentence. */
  text: string;
  /** The single change that would flip it; null when nothing short of a different preference would. */
  flip: string | null;
  /** The option it was compared with: always in sight, since the words name it. */
  runner?: string;
}

/** How many points of a share, funded or of markets that hold, make a call clear rather than close. */
const CLEAR_POINTS = 0.05;
/** How many months of freedom date. */
const CLEAR_MONTHS = 12;

/** How far `y` trails `x` on the two bars, one sentence for each (coverage and chance are never in the same line); null when it doesn't. */
function behind(x: DecisionMetrics, y: DecisionMetrics, name: string): string | null {
  const points = Math.round((x.coreOnPlan - y.coreOnPlan) * 100);
  const chance = Math.round((y.needsHold - x.needsHold) * 100);
  const parts = [points > 0 ? `${name} has ${points} ${plural(points, "point", "points")} less of the core funded on your plan.` : "", chance < 0 ? `With ${name}, the chance that needs last to the end is ${chanceChange(chance)}.` : ""].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

/** The first thing the objective weighs on which two options differ, with how far apart they are. */
function separation(a: Evaluated, b: Evaluated, obj: Objective): { clear: boolean; text: string } | null {
  const x = a.metrics!;
  const y = b.metrics!;
  const name = `"${b.option.lead ?? b.option.label}"`;
  const mx = meetsBars(x, obj);
  if (mx !== meetsBars(y, obj) || (!mx && closenessDiffers(x, y))) {
    const clear = x.coreOnPlan - y.coreOnPlan >= CLEAR_POINTS || x.needsHold - y.needsHold >= CLEAR_POINTS;
    const text = behind(x, y, name) ?? `It comes out ahead of ${name} on the bars.`;
    return { clear, text };
  }
  if (Math.abs(x.worse.funds - y.worse.funds) >= 0.01) {
    const gain = worseGap(x.worse, y.worse);
    const text = gain ? `Equal on both bars. In ${WORSE} it ${gain}, compared with ${name}.` : `Equal on both bars. In ${WORSE} it funds a little more than ${name}.`;
    return { clear: x.worse.funds - y.worse.funds >= 1, text };
  }
  if (x.freedom !== y.freedom) return { clear: y.freedom - x.freedom >= CLEAR_MONTHS, text: `Equal on both bars and in the worse market. Freedom comes ${duration(Math.abs(y.freedom - x.freedom))} ${x.freedom < y.freedom ? "sooner" : "later"} than with ${name}.` };
  const [ax, ay] = [addsOf(x.better), addsOf(y.better)];
  if (Math.abs(ax - ay) >= 0.01) return { clear: ax - ay >= 1, text: `Equal on both bars, the worse market and the date. In ${BETTER} it adds ${x.better.adds.length ? listNames(x.better.adds) : "nothing"}. ${name} adds ${y.better.adds.length ? listNames(y.better.adds) : "nothing"}.` };
  const gap = x.legacy - y.legacy;
  if (Math.abs(gap) > Math.max(10_000, x.legacy * 0.01)) return { clear: gap > Math.max(10_000, x.legacy * 0.1), text: `Equal on everything but heirs. It leaves them about ${estimate(x.legacy)} after their tax. ${name} leaves ${estimate(y.legacy)}.` };
  return null;
}

/**
 * How sure the suggestion is, or null while the figures are still coming in. `priced` is whether
 * the decision's options are priced by the projection at all.
 */
export function confidenceOf(ev: Evaluated[], advice: Advice, obj: Objective, priced: boolean, people: readonly unknown[]): Confidence | null {
  // Until every option is priced the advisor has not answered: saying "your call" now would read as a verdict.
  if (priced && ev.some((e) => !e.metrics)) return null;
  if (!advice.recommended) {
    return {
      kind: "yours",
      label: "Your call",
      text: advice.shortfall
        ? "Nothing offered meets both bars, so nothing is recommended; the best compromise is marked."
        : priced
          ? `The figures don't separate these options, so it's for ${youAll(people)} to answer.`
          : `The figures can't answer this one, so it's for ${youAll(people)}.`,
      flip: advice.flip,
    };
  }
  if (!priced) return { kind: "rule", label: "Rule of thumb", text: "Suggested by a rule that fits most households, not by pricing the options on your plan.", flip: advice.flip };
  const rec = ev.find((e) => e.option.id === advice.recommended);
  if (!rec?.metrics) return null;
  const others = ev.filter((e) => e.metrics && !e.option.ruledOut && !e.option.needsCap && e.option.id !== rec.option.id);
  if (!others.length) return { kind: "alone", label: "Only one", text: "It's the only option priced, so nothing runs close behind it.", flip: advice.flip };
  if (advice.onHeirs) {
    const next = [...others].sort((a, b) => b.metrics!.legacy - a.metrics!.legacy)[0];
    const now = others.find((e) => e.option.current);
    const than = now ?? next;
    const more = rec.metrics.legacy - than.metrics!.legacy;
    const real = Math.max(10_000, rec.metrics.legacy * 0.01);
    if (Math.abs(more) <= real) return { kind: "level", label: "Level", text: `It leaves heirs about as much as ${now ? "what the plan does now" : `"${next.option.label}"`}, so either is sound.`, flip: advice.flip };
    const text = `It leaves your heirs about ${estimate(rec.metrics.legacy)} after their tax, ${estimate(more)} more than ${now ? "now" : `"${next.option.label}"`}. The chance that needs last to the end is ${chancePercent(rec.metrics.needsHold)}${now ? `, against ${chancePercent(now.metrics!.needsHold)} now` : ""}.`;
    const clear = more > rec.metrics.legacy * 0.1;
    return { kind: clear ? "clear" : "close", label: clear ? "Clear call" : "Close call", text, flip: advice.flip, runner: than.option.id };
  }
  const runner = [...others].sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj))[0];
  // A pick that meets both bars is not a preference over a runner-up that only scores higher on the finer points
  // (more for heirs, more in a worse market): meeting the bars is enough, and the advisor stops there (freedom.ts).
  if (meetsBars(rec.metrics, obj) && compareMetrics(rec.metrics, runner.metrics!, obj) > 0) {
    const lead = rec.option.current ? "It already meets both bars, so nothing asks you to change it." : "It meets both bars, which is enough.";
    return { kind: "level", label: "Good enough", text: `${lead} "${runner.option.lead ?? runner.option.label}" would too, and scores higher on the finer points.`, flip: advice.flip, runner: runner.option.id };
  }
  const name = `"${runner.option.lead ?? runner.option.label}"`;
  if (compareMetrics(rec.metrics, runner.metrics!, obj) > 0) {
    return { kind: "preference", label: "Your preference", text: `It follows your own preference; ${name} scores higher on the objective, so weigh the two.`, flip: advice.flip };
  }
  const by = separation(rec, runner, obj);
  if (!by) return { kind: "level", label: "Level", text: `It's level with ${name} on everything the plan measures; either is sound, and this one edges it.`, flip: advice.flip };
  // The single change that would flip it: where the worse-market bar is what separates them, lowering it to what the runner-up manages.
  let flip = advice.flip;
  if (meetsBars(rec.metrics, obj) && !meetsBars(runner.metrics!, obj) && !needsHeld(runner.metrics!, obj) && coreFunded(runner.metrics!)) {
    const lowered: Objective = { ...obj, needsHold: runner.metrics!.needsHold };
    if (band(runner.metrics!.needsHold) < band(obj.needsHold) && compareMetrics(runner.metrics!, rec.metrics, lowered) < 0) {
      flip = `Lower your bar for needs lasting to the end from ${chancePercent(obj.needsHold)} to ${chancePercent(runner.metrics!.needsHold)} of market runs and ${name} would be the pick.`;
    }
  }
  return by.clear ? { kind: "clear", label: "Clear call", text: by.text, flip, runner: runner.option.id } : { kind: "close", label: "Close call", text: by.text, flip, runner: runner.option.id };
}

/** What a decision's answer can't see, beyond the figures it rests on: rules the model leaves out. */
const NOT_MODELLED: Record<string, string> = {
  "health-bridge": "Health-insurance subsidies aren't modelled.",
  "bridge-59": "Health-insurance subsidies aren't modelled.",
  "home-state": "Part-year state tax returns aren't modelled.",
  drawdown: "Part-year state tax returns aren't modelled.",
  legacy: "Borrowing against the home (a home-equity line) isn't modelled.",
  home: "Borrowing against the home (a home-equity line) isn't modelled.",
  "purchase-timing": "Borrowing against the home (a home-equity line) isn't modelled.",
};

/** Said when nothing more specific is: what the plan leaves out everywhere. */
export const NOT_MODELLED_ANYWHERE = "Health-insurance subsidies, part-year state tax returns and borrowing against the home aren't modelled anywhere in the plan.";

/** What this answer can't see, from the decision itself: figures it can't yet price, and rules the model leaves out. */
export function blindSpots(d: Pick<Decision, "key" | "provisional">): string[] {
  const out: string[] = [];
  if (d.provisional) out.push(d.provisional);
  const rule = NOT_MODELLED[d.key.split(":")[0]];
  if (rule && !(d.provisional && /subsid/i.test(d.provisional) && /subsid/i.test(rule))) out.push(rule);
  return out.length ? out : [NOT_MODELLED_ANYWHERE];
}
