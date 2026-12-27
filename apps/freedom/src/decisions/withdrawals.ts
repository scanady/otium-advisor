import { nameOf } from "@kumiren/engine/people";
import { monthAtAge, type Advisor } from "@kumiren/engine";
import { ageLabel, estimate, fundedPercent, percent } from "@kumiren/engine/format";
import { rmdAge } from "@kumiren/engine/tax";
import { heirsStanding, startingBalances, taxPlan } from "@kumiren/engine/taxplan";
import { STATES, stateName, stateRules } from "@kumiren/engine/states";
import { type Residence, type Plan } from "@kumiren/engine/plan";
import { r2 } from "./helpers";
import { needsLastWords } from "./answer";
import { band, firstMeeting } from "./objective";
import type { TaxChoice } from "./search";
import type { Decision, DecisionContext, Option, StageModule } from "./types";

/** A way to draw and convert, as part of a sentence. */
export const taxChoiceWords = (t: TaxChoice) => `${t.order === "conventional" ? "draw brokerage and cash first, Roth last" : "draw a little from every account each year"}${t.convertTo === null ? "" : `, and convert to Roth up to the ${percent(t.convertTo)} bracket`}`;

/** What it takes to carry one out. */
export const taxActions = (t: TaxChoice) => [
  ...(t.convertTo === null || t.order === "proportional" ? [{ text: "Set up withdrawals in this order with each account's custodian when freedom starts", who: "you" as Advisor, dueDays: null }] : []),
  ...(t.convertTo === null ? [] : [{ text: `Each December from freedom, convert pre-tax savings to Roth up to the top of the ${percent(t.convertTo)} bracket; ask a tax advisor to size it each year`, who: "tax" as Advisor, dueDays: null }]),
];

function decide(ctx: DecisionContext): Decision[] {
  const { plan, today, result: r, timeline: t } = ctx;
  const out: Decision[] = [];

  /* --- withdrawals and tax */

  const ledgerNow = taxPlan(plan, today);
  const preTaxNow = startingBalances(plan).preTax.reduce((s, x) => s + x, 0);
  if (preTaxNow > 0) {
    // Between freedom and required withdrawals, taxable income may be unusually low.
    const rmdAges = plan.people.map((p) => monthAtAge(p, rmdAge(p.birthYear)));
    const windowYears = Math.max(0, (Math.min(...rmdAges) - t.freedom) / 12);
    const same = (a: TaxChoice, b: TaxChoice) => a.order === b.order && a.convertTo === b.convertTo;
    const now: TaxChoice = { order: plan.tax.order, convertTo: plan.tax.convertTo };
    const offered: TaxChoice[] = [{ order: "conventional", convertTo: null }, ...[0.12, 0.22, 0.24].map((convertTo): TaxChoice => ({ order: "conventional", convertTo })), { order: "proportional", convertTo: null }];
    // What the search found, and what the plan does now, when the usual ones don't include them.
    for (const t of [ctx.free?.tax, now]) if (t && !offered.some((o) => same(o, t))) offered.push(t);
    const strategies = offered.map((t) => {
      const upTo = t.convertTo === null ? "" : `convert to Roth up to the ${percent(t.convertTo)} bracket`;
      return t.order === "conventional"
        ? { ...t, id: t.convertTo === null ? "conventional" : `convert-${Math.round(t.convertTo * 100)}`, label: t.convertTo === null ? "Brokerage and cash first, then pre-tax, Roth last" : `Brokerage and cash first, and ${upTo}`, detail: "The usual order: lets tax-deferred money grow longest." }
        : { ...t, id: t.convertTo === null ? "proportional" : `even-${Math.round(t.convertTo * 100)}`, label: `A little from every account each year${upTo && `, and ${upTo}`}`, detail: "Keeps taxable income steady from year to year." };
    });
    const rmdStart = plan.people.map((p, i) => `${nameOf(p, i)} at ${rmdAge(p.birthYear)}`).join(", ");
    // What heirs would pay on the pre-tax money left to them, and whether converting it in a lower bracket would cost less.
    const heirs = heirsStanding(r.heirsTax);
    const gives = plan.goals.some((g) => g.category === "giving" && g.amount > 0);
    const questions = [
      ...(windowYears >= 2
        ? [
            "How much should we convert to Roth each year, and in which bracket should we stop?",
            "How do conversions interact with Medicare's income-related premiums two years later, and with health-insurance help before 65?",
          ]
        : []),
      ...(heirs.worth ? ["Which accounts should we convert from, and which money pays the tax on a conversion?"] : []),
      ...(gives && heirs.material ? ["From age 70½, should our giving go straight from an IRA to the charity instead of from other money?"] : []),
    ];
    out.push({
      key: "drawdown",
      stage: "withdrawals",
      question: "In what order will you draw on your accounts, and will you convert to Roth?",
      why:
        `As the plan stands, about ${percent(ledgerNow.taxShare)} of everything you take out of savings goes to tax. ` +
        `Required withdrawals start for ${rmdStart} and count as income whether you need them or not; heirs pay tax on pre-tax money they inherit.` +
        (heirs.material
          ? ` On today's path about ${estimate(r.heirsTax.inherited)} of pre-tax money is left to them, and about ${estimate(heirs.tax)} of it would go to their tax (${percent(r.heirsTax.rate)}).` +
            (heirs.bracket !== null ? ` Converting in the ${percent(heirs.bracket)} federal bracket or lower would cost less.` : "")
          : ""),
      advisor: "tax",
      needs: ["savings", "social-security", "income", "spending"],
      after: ["freedom-date", "social-security"],
      provisional: plan.tax.taxableNow === null ? "Without this year's taxable income, the plan guesses how full your brackets are before freedom." : null,
      priced: true,
      options: strategies.map((s) => {
        const converted = s.convertTo === null ? 0 : taxPlan({ ...plan, tax: { ...plan.tax, order: s.order, convertTo: s.convertTo } }, today).converted;
        return {
          id: s.id,
          label: s.label,
          detail: s.convertTo === null ? s.detail : `Fills each year's income to the top of the ${percent(s.convertTo)} bracket with conversions: about ${estimate(converted)} in all, none while either of you relies on marketplace health cover. The tax is paid as you go.`,
          apply: (p: Plan) => ({ ...p, tax: { ...p.tax, order: s.order, convertTo: s.convertTo } }),
          current: same(s, now),
          ...(ctx.free && same(s, ctx.free.tax) && { basis: "The best of the 12 ways tried, by what is left after every tax." }),
          actions: taxActions(s),
        };
      }),
      advise: (ev) => {
        // Strategies move tax between years, which the market histories can't fully see (the tax is worked
        // out once, on the steady path). So: keep only options as funded as the best and about as likely to hold as
        // now, then choose on what's left after every tax, including the heirs' at their rate.
        const priced = ev.filter((e) => e.metrics);
        if (!priced.length) return { recommended: null, reason: "Working out the figures…", flip: null };
        // Judged against the plan as it is, not the best chance here: the runs flatter converting (see search.ts).
        const held = band((priced.find((e) => e.option.current) ?? priced[0]).metrics!.needsHold);
        const bestFunded = Math.max(...priced.map((e) => band(e.metrics!.coreOnPlan)));
        const close = priced.filter((e) => band(e.metrics!.needsHold) >= held - 1 && band(e.metrics!.coreOnPlan) >= bestFunded - 1);
        const ranked = [...close].sort((a, b) => b.metrics!.legacy - a.metrics!.legacy);
        const best = ranked[0];
        if (!best) return { recommended: null, reason: "Working out the figures…", flip: null };
        const next = ranked[1];
        const heirs = percent(ledgerNow.heirsTax.rate);
        const reason = next
          ? Math.abs(best.metrics!.legacy - next.metrics!.legacy) < 0.005
            ? `The bars and what heirs receive after every tax come out the same as with "${next.option.label}"; either is sound, and this one comes first in the usual order.`
            : `Your bars hold about as well as now, and this leaves heirs ${estimate(best.metrics!.legacy - next.metrics!.legacy)} more after every tax than "${next.option.label}", with heirs paying ${heirs} on inherited pre-tax money.`
          : `It's the only option that keeps the bars as high as the best; heirs pay ${heirs} on inherited pre-tax money.`;
        const flip = `If your heirs would pay a rate far from ${heirs} (how many there are and what they earn are on Goals, under what you want left at the end), the order can change: conversions pay off when heirs' rate is above the bracket you convert in. No conversions are made while either of you relies on marketplace health cover before 65.`;
        return { recommended: best.option.id, reason, flip, onHeirs: true };
      },
      // Worth settling before freedom when heirs would pay clearly more than a conversion costs: the years to convert in start then.
      urgency: heirs.worth ? "soon" : windowYears >= 2 ? "later" : undefined,
      questions: questions.length ? questions : undefined,
      basisOf: ({ plan: p }) => JSON.stringify([p.tax.order, p.tax.convertTo, p.tax.homes, p.tax.stateRate, p.tax.heirsRate, p.tax.heirsRateAuto, p.tax.heirCount, p.tax.heirIncome, p.tax.taxableNow, r2(startingBalances(p).preTax.reduce((s, x) => s + x, 0)), p.income.map((i) => (i.kind === "social-security" ? i.claimAge : 0))]),
      revisitMonths: 12,
    });
  }

  /* --- which state is home */

  const homes = plan.tax.homes;
  const first = homes[0]?.state ?? "other";
  // Splitting time between two states raises the question of where you're taxed.
  const keepsSecondHome =
    plan.assets.some((a) => a.kind === "property" && r.assets.some((x) => x.id === a.id && (x.leaves !== null || x.sale !== null))) &&
    (plan.assets.some((a) => a.kind === "home" && r.assets.some((x) => x.id === a.id && (x.leaves !== null || x.sale !== null))) || plan.goals.some((g) => g.category === "home"));
  // Short and stable ids: a state throughout, or the first state then another from freedom. Anything else the plan already has is "plan".
  const homeKey = (h: Residence[]) => (h.length === 1 ? h[0].state : h.length === 2 && h[0].state === first && h[1].from?.type === "freedom" ? `${h[0].state}>${h[1].state}` : "plan");
  const homesText = (h: Residence[]) =>
    h.map((x, i) => (i === 0 ? stateName(x.state) : `${stateName(x.state)} from ${x.from?.type === "freedom" ? "freedom" : x.from?.type === "age" ? `${nameOf(plan.people[x.from.person] ?? plan.people[0], x.from.person)}'s ${ageLabel(x.from.age)}` : x.from?.type === "year" ? x.from.year : "later"}`)).join(", then ");
  const choices: Residence[][] = [homes];
  for (const s of [first, ...STATES.map((x) => x.code)]) choices.push([{ state: s, from: null }]);
  for (const s of STATES.map((x) => x.code)) if (s !== first) choices.push([{ state: first, from: null }, { state: s, from: { type: "freedom" } }]);
  const seenHomes = new Set<string>();
  const homeOptions: Option[] = [];
  for (const h of choices) {
    const id = homeKey(h);
    if (seenHomes.has(id)) continue;
    seenHomes.add(id);
    const moves = h.slice(1).map((x) => x.state);
    const label = h.length === 1 ? `${stateName(h[0].state)} throughout` : `${homesText(h)}`;
    homeOptions.push({
      id,
      label,
      detail: h.map((x) => stateRules(x.state, plan).summary).filter((s, i, all) => all.indexOf(s) === i).join(". "),
      apply: (p: Plan) => ({ ...p, tax: { ...p.tax, homes: h } }),
      current: id === homeKey(homes),
      actions: moves.length
        ? [
            {
              text: `Make ${stateName(moves[moves.length - 1])} your legal home when you move: driver's license, voter and vehicle registration, a homestead filing, and a record of days spent in each state`,
              who: "tax" as Advisor,
              dueDays: null,
            },
            { text: "Ask an estate attorney whether your wills, trust and powers of attorney need redoing under the new state's law", who: "estate" as Advisor, dueDays: null },
          ]
        : [],
    });
  }
  out.push({
    key: "home-state",
    stage: "withdrawals",
    question: "Which state will be home for tax?",
    why:
      `States differ in whether they tax income at all, Social Security, withdrawals from retirement accounts and Roth conversions, and what you leave. Full rules are in for ${STATES.map((s) => s.name).join(" and ")}; any other state uses the flat rate you set. ` +
      (homes.length > 1 ? `Today the plan has you in ${homesText(homes)}.` : `Today the plan has you in ${stateName(first)} throughout.`),
    advisor: "tax",
    needs: ["savings", "income"],
    after: ["freedom-date"],
    provisional: first === "other" ? "With 'another state', one flat rate stands in for that state's own rules." : null,
    priced: true,
    options: homeOptions,
    advise: (ev, obj) => {
      const current = ev.find((e) => e.option.current);
      if (!current?.metrics) return { recommended: null, reason: "Working out the figures…", flip: null };
      const advice = firstMeeting(ev, obj, [current.option.id, ...ev.filter((e) => !e.option.current).map((e) => e.option.id)], () => `Where you live is your call; the tax follows from it. As planned, ${percent(current.metrics!.taxRate ?? 0)} of each dollar withdrawn goes to tax, and ${needsLastWords(current.metrics!)}.`);
      const cheapest = ev.filter((e) => e.metrics?.taxRate !== undefined).sort((a, b) => a.metrics!.taxRate! - b.metrics!.taxRate!)[0];
      const gap = (current.metrics.taxRate ?? 0) - (cheapest?.metrics?.taxRate ?? 0);
      return gap >= 0.005 && cheapest !== current
        ? { ...advice, flip: `"${cheapest.option.label}" takes ${percent(cheapest.metrics!.taxRate!)} of each dollar withdrawn in tax, against ${percent(current.metrics.taxRate!)} as planned, and funds ${fundedPercent(cheapest.metrics!.coreOnPlan)} of the core on your plan.` }
        : advice;
    },
    urgency: keepsSecondHome ? "later" : undefined,
    questions: keepsSecondHome ? ["What do we need to do, and document, to keep our domicile where we intend?"] : undefined,
    basisOf: ({ plan: p }) => JSON.stringify([p.tax.homes, p.tax.stateRate]),
    revisitMonths: 24,
  });

  return out;
}

export const withdrawals: StageModule = {
  id: "withdrawals", title: "Withdrawals and tax", heading: "How you draw it down, and what tax takes", lead: "The order you spend accounts in, and whether to move pre-tax money to Roth in low-tax years, can change your lifetime tax by tens of thousands. Each option is worked out year by year.",
  decide,
};
