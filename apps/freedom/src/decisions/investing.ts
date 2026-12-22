import { type Advisor } from "@kumiren/engine";
import { chancePercent, percent, rate } from "@kumiren/engine/format";
import { EQUITY_PREMIUM, freedomMarkets } from "@kumiren/engine/investing";
import { ASSUMPTION_PRESETS, type Guardrail, type Plan } from "@kumiren/engine/plan";
import { matchingPreset } from "../presets";
import { r2 } from "./helpers";
import { meetsBars } from "./answer";
import { byObjective, missedWords, standingText } from "./objective";
import type { Decision, DecisionContext, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan } = ctx;
  const out: Decision[] = [];

  /* --- investing */

  const presetOf = matchingPreset(plan.assumptions)?.id;
  const optimistic = ASSUMPTION_PRESETS.find((pr) => pr.id === "optimistic")!.values;
  const optimisticReturns = plan.assumptions.returnBefore >= optimistic.returnBefore || plan.assumptions.returnAfter >= optimistic.returnAfter;
  out.push({
    key: "outlook",
    stage: "investing",
    question: "Which market outlook should the plan rest on?",
    why: "Every figure here depends on the returns you assume. Planning on the optimistic end makes the plan look better without making it better.",
    advisor: "planner",
    needs: [],
    after: [],
    provisional: null,
    priced: true,
    options: ASSUMPTION_PRESETS.map((pr) => ({
      id: pr.id,
      label: pr.label,
      detail: `${percent(pr.values.returnBefore)} a year while saving, ${percent(pr.values.returnAfter)} in freedom, after inflation. ${pr.summary}`,
      apply: (p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }),
      current: presetOf === pr.id,
    })),
    advise: (ev, obj) => {
      const cautious = ev.find((e) => e.option.id === "cautious")?.metrics;
      if (!cautious) return { recommended: null, reason: "Working out the figures…", flip: null };
      return meetsBars(cautious, obj)
        ? { recommended: "middle", reason: `Middle is the sensible default, and both bars hold even on cautious returns. ${standingText(cautious)}`, flip: "Cautious costs nothing to plan on if you're happy with what it funds." }
        : { recommended: "middle", reason: `Middle is the sensible default to plan on. As a stress test, on cautious returns the plan would fall short. ${missedWords(cautious, obj)} Agree now what you'd cut after a poor decade.`, flip: "If you'd rather not count on cutting later, plan on cautious and accept what it funds." };
    },
    urgency: optimisticReturns ? "soon" : undefined,
    questions: optimisticReturns ? ["What return should we plan on for our actual mix?"] : undefined,
    basisOf: ({ plan: p }) => JSON.stringify([p.assumptions.returnBefore, p.assumptions.returnAfter, p.assumptions.volatilityBefore, p.assumptions.volatilityAfter]),
    revisitMonths: 12,
  });

  if (plan.assumptions.fees > 0.003) {
    out.push({
      key: "fees",
      stage: "investing",
      question: "Pay less to invest?",
      why: `The plan assumes you pay ${rate(plan.assumptions.fees)} of your savings a year in fund and advice fees, every year, in good markets and bad.`,
      advisor: "planner",
      needs: ["savings"],
      after: [],
      provisional: null,
      priced: true,
      options: [
        { id: "keep", label: `Keep ${rate(plan.assumptions.fees)}`, detail: "What the plan assumes today.", current: true },
        {
          id: "lower",
          label: "Cut to about 0.25%",
          detail: "Low-cost index funds, and advice paid by the hour or a flat fee.",
          apply: (p) => ({ ...p, assumptions: { ...p.assumptions, fees: 0.0025 } }),
          actions: [
            { text: "Add up what you pay a year, in dollars, for funds and advice", who: "you", dueDays: 30 },
            { text: "Interview a flat-fee or hourly fiduciary planner, and compare low-cost index funds with what you hold", who: "planner", dueDays: 90 },
          ],
        },
      ],
      advise: byObjective,
      urgency: plan.assumptions.fees >= 0.005 ? "soon" : undefined,
      leverId: "lower-fees",
      questions: ["What do we pay in total, in dollars, for funds and advice each year?", "Would a flat or hourly fee cover what we actually need?"],
      basisOf: ({ plan: p }) => JSON.stringify([p.assumptions.fees]),
      revisitMonths: 12,
    });
  }

  // The household's own mix stands in for any preset that rounds to the same whole percent, so no two options share an id.
  const ownPercent = Math.round(plan.investing.stocksAfter * 100);
  const mixes = [...[0.4, 0.6, 0.8].filter((s) => Math.round(s * 100) !== ownPercent), plan.investing.stocksAfter].sort((a, b) => a - b);
  out.push({
    key: "mix",
    stage: "investing",
    question: "How much in stocks once freedom starts?",
    why: `More in stocks earns more on average but swings harder, and losses in the first years of withdrawals do the most damage. The plan assumes stocks earn about ${percent(EQUITY_PREMIUM)} a year more than high-quality bonds, after inflation.`,
    advisor: "planner",
    needs: ["savings", "spending"],
    after: ["freedom-date"],
    provisional: null,
    priced: true,
    options: mixes.map((s) => ({
      id: `stocks-${Math.round(s * 100)}`,
      label: `${percent(s)} stocks, ${percent(1 - s)} bonds`,
      detail: `About ${percent(freedomMarkets({ ...plan, investing: { ...plan.investing, stocksAfter: s } }).ret)} a year after inflation, swinging about ${percent(freedomMarkets({ ...plan, investing: { ...plan.investing, stocksAfter: s } }).swing)} in a typical year.`,
      apply: (p: Plan) => ({ ...p, investing: { ...p.investing, stocksAfter: s } }),
      current: Math.abs(s - plan.investing.stocksAfter) < 1e-9,
      actions: Math.abs(s - plan.investing.stocksAfter) < 1e-9 ? [] : [{ text: `Plan to move savings to about ${percent(s)} stocks over the five years before freedom, and rebalance each year`, who: "planner" as Advisor, dueDays: null }],
    })),
    advise: byObjective,
    basisOf: ({ plan: p }) => JSON.stringify([p.investing.stocksAfter, p.assumptions.returnAfter, p.assumptions.volatilityAfter]),
    revisitMonths: 24,
  });

  const flexible = plan.goals.some((g) => g.priority !== "need" && g.frequency === "recurring" && g.amount > 0);
  if (flexible) {
    const rules: { id: string; label: string; detail: string; rule: Guardrail | null }[] = [
      { id: "none", label: "Spend as planned, whatever markets do", detail: "", rule: null },
      { id: "cut-10", label: "Trim yearly wants and wishes 10% after a bad run", detail: "In any year that starts with savings more than 20% behind where the plan expected. One-off purchases go ahead.", rule: { behind: 0.2, cut: 0.1 } },
      { id: "cut-25", label: "Trim yearly wants and wishes 25% after a bad run", detail: "Same trigger, a deeper cut.", rule: { behind: 0.2, cut: 0.25 } },
    ];
    const same = (a: Guardrail | null, b: Guardrail | null) => (a === null || b === null ? a === b : a.behind === b.behind && a.cut === b.cut);
    out.push({
      key: "guardrail",
      stage: "investing",
      question: "Will you spend less after a bad run in the markets?",
      why: "Agreeing now to trim wants and wishes for a year or two after a fall is one of the cheapest ways to make the money last; needs aren't touched.",
      advisor: "you",
      needs: ["spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: rules.map((x) => ({
        id: x.id,
        label: x.label,
        detail: x.detail,
        apply: (p: Plan) => ({ ...p, investing: { ...p.investing, guardrail: x.rule } }),
        current: same(plan.investing.guardrail, x.rule),
        actions: x.rule ? [{ text: `Each January in freedom, compare savings with the plan; if more than ${percent(x.rule.behind)} behind, trim recurring wants and wishes by ${percent(x.rule.cut)} that year`, who: "you" as Advisor, dueDays: null }] : [],
      })),
      advise: (ev) => {
        const none = ev.find((e) => e.option.id === "none")?.metrics;
        if (!none) return { recommended: null, reason: "Working out the figures…", flip: null };
        const better = ev.filter((e) => e.option.id !== "none" && e.metrics && e.metrics.coreHolds - none.coreHolds >= 0.03);
        if (!better.length) return { recommended: "none", reason: `A guardrail barely changes things here: the core holds to the end in ${chancePercent(none.coreHolds)} of market runs either way.`, flip: null };
        const pick = better[0];
        const m = pick.metrics!;
        return {
          recommended: pick.option.id,
          reason: `Your core holds to the end in ${chancePercent(m.coreHolds)} of market runs instead of ${chancePercent(none.coreHolds)}, and you'd be trimming in about ${percent(m.cutShare ?? 0)} of years.`,
          flip: "If a cut would spoil plans you can't move, like a family trip booked years ahead, keep wants as they are and save a little more instead.",
        };
      },
      basisOf: ({ plan: p }) => JSON.stringify([p.investing.guardrail, p.goals.filter((g) => g.priority !== "need").map((g) => [g.id, r2(g.amount)])]),
      revisitMonths: 24,
    });
  }

  return out;
}

export const investing: StageModule = {
  id: "investing", title: "Investing", heading: "What to plan on, what to hold, and when to spend less", lead: "The market outlook the plan rests on, how much is in stocks once you stop working, what you pay to invest, and whether you'll trim wants after a bad run.",
  decide,
};
