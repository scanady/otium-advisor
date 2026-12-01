import { ageAt, earlyDeathCheck, firstRetiree, monthAtAge, retireMonth, SURVIVOR_SPENDING, type Advisor, type LeverImpact, type Result } from "./engine";
import { bucketTotals, reachableEarly } from "./accounts";
import { ageLabel, money, moneyShort, monthLabel, percent } from "./format";
import { assetLabel, ASSUMPTION_PRESETS, type PersonIndex, type Plan } from "./plan";

export interface AdvisorInfo {
  title: string;
  /** What they do for this household. */
  role: string;
  /** How to find a good one. */
  find: string;
}

export const ADVISORS: Record<Advisor, AdvisorInfo> = {
  you: {
    title: "The two of you",
    role: "Decisions only you can make: what freedom should hold, and what you'd trade for it.",
    find: "Set aside an hour with this plan open. Change one thing at a time and watch what moves.",
  },
  planner: {
    title: "Fee-only financial planner",
    role: "Pressure-tests this plan, the investment mix, Social Security timing and the order you draw on accounts.",
    find: "Look for a CFP® professional who is a fee-only fiduciary, paid a flat or hourly fee by you rather than commissions on products. Bring this plan; you're paying for judgment, not data entry.",
  },
  tax: {
    title: "Tax advisor (CPA or enrolled agent)",
    role: "Checks the plan's year-by-year tax against your real returns, and handles what it simplifies: state rules, Roth five-year rules, cost basis, health-insurance subsidies before 65.",
    find: "Ask for someone who does multi-year retirement tax projections, not only annual returns.",
  },
  estate: {
    title: "Estate planning attorney",
    role: "Makes sure what you leave actually reaches the people you mean it for, efficiently.",
    find: "Use an attorney licensed in the state where you're domiciled; ask how they handle property in other states.",
  },
  insurance: {
    title: "Independent insurance broker",
    role: "Covers the risks a portfolio can't absorb: health before Medicare, long-term care, liability.",
    find: "Prefer an independent broker who can quote several carriers, and compare against fee-only advice.",
  },
};

export const ADVISOR_ORDER: Advisor[] = ["you", "planner", "tax", "estate", "insurance"];

export interface Recommendation {
  id: string;
  advisor: Advisor;
  /** now: affects whether needs are safe. soon: before the freedom date. later: worth doing, not urgent. */
  urgency: "now" | "soon" | "later";
  title: string;
  /** Commentary in terms of this plan's numbers. */
  why: string;
  /** Questions to take to the advisor (or to ask each other). */
  questions: string[];
  /** A What-if lever that tries this. */
  leverId?: string;
}

const URGENCY_RANK: Record<Recommendation["urgency"], number> = { now: 0, soon: 1, later: 2 };

/** Rule-based guidance from the plan and its projection. Nothing leaves the machine. */
export function advise(plan: Plan, r: Result, levers: LeverImpact[] = []): Recommendation[] {
  const recs: Recommendation[] = [];
  const t = r.timeline;
  const lead = plan.people[firstRetiree(plan.people)];
  const needs = r.tiers.find((x) => x.tier === "need");
  const couple = plan.people.length > 1;
  const best = levers[0];

  if (needs && needs.covered < 1) {
    recs.push({
      id: "needs-short",
      advisor: "you",
      urgency: "now",
      title: "Your needs aren't fully funded yet",
      why: `Built-in costs and needs alone take ${moneyShort(needs.cumulativeNestEgg)} at freedom; today's path reaches ${moneyShort(r.projectedAtFreedom)}. Fix this before adding wants: save more, push the date, or move something from need to want.`,
      questions: ["Which needs are truly fixed, and which could be smaller or later?", "Would we rather work longer or spend less?"],
      leverId: "work-longer",
    });
  }

  if (r.gap > 0 && r.requiredMonthly !== null) {
    const extra = r.requiredMonthly - plan.savings.monthlyContribution;
    recs.push({
      id: "close-gap",
      advisor: "you",
      urgency: needs && needs.covered < 1 ? "now" : "soon",
      title: `Decide how to close the ${moneyShort(r.gap)} gap`,
      why:
        `Funding everything takes ${money(r.requiredMonthly)} a month, ${money(extra)} more than today. ` +
        (r.earliestFreedom !== null
          ? `At today's saving it funds in ${monthLabel(r.earliestFreedom)}, when ${lead.name} is ${ageLabel(ageAt(lead, r.earliestFreedom))}. `
          : "At today's saving it doesn't fund before 80. ") +
        (best ? `The single biggest move in this plan: ${best.lever.label.toLowerCase()} (${best.dFunded >= 0 ? "+" : ""}${Math.round(best.dFunded)} points funded).` : ""),
      questions: ["Which matters more to us: the date, or every goal on the list?", "Is there a mix (a bit later, a bit less travel) we'd both accept?"],
      leverId: best?.lever.id,
    });
  }

  const disagreements = couple
    ? plan.goals.filter((g) => {
        const [a, b] = g.votes;
        return a && b && a !== b;
      })
    : [];
  if (disagreements.length) {
    recs.push({
      id: "align",
      advisor: "you",
      urgency: "soon",
      title: `Talk through the ${disagreements.length === 1 ? "goal" : `${disagreements.length} goals`} you see differently`,
      why: `${disagreements.map((g) => g.name).join(", ")}. Different answers aren't a problem; an unspoken one is. Agree on the priority the plan should use.`,
      questions: [
        "What would we each give up to keep this?",
        "Is the difference about the goal itself, or about its size or timing?",
      ],
    });
  }

  if (r.odds.runs > 0 && r.odds.lasts < 0.8) {
    recs.push({
      id: "sequence",
      advisor: "planner",
      urgency: r.odds.needsLast < 0.8 ? "now" : "soon",
      title: "Protect against bad markets early in freedom",
      why: `In ${percent(1 - r.odds.lasts)} of simulated market histories the money runs out. Losses in the first years of withdrawals do the most damage, because you sell low to pay for life.`,
      questions: [
        "Should we hold one to two years of withdrawals in cash or short bonds at the freedom date?",
        "What spending would we cut, and by how much, after a bad year?",
        "How should our investment mix change in the five years around freedom?",
      ],
    });
  }

  // Health cover before Medicare.
  // Each person needs their own cover from the day they stop working until 65.
  const beforeMedicare = plan.people.filter((p) => p.retireAge < 65);
  if (beforeMedicare.length) {
    const hasHealth =
      plan.baseline.some((b) => b.id === "health-before-medicare" && b.enabled && b.amount > 0) ||
      plan.goals.some((g) => g.category === "health" && g.frequency === "recurring");
    recs.push({
      id: "health-bridge",
      advisor: "insurance",
      urgency: hasHealth ? "soon" : "now",
      title: hasHealth ? "Price health cover until Medicare" : "Add health cover until Medicare to the plan",
      why: `${beforeMedicare.map((p) => `${p.name} stops working at ${ageLabel(p.retireAge)}`).join(" and ")}, and Medicare starts at 65. ${hasHealth ? "Check the amount in the plan against real quotes." : "The plan has no health cost for those years."} Marketplace premium help depends on reported income, so how you draw money affects the price.`,
      questions: [
        "What would marketplace or private cover cost for us at our expected income?",
        "How much can we lower premiums by managing taxable income in those years?",
      ],
    });
    if (beforeMedicare.length && hasHealth) {
      recs.push({
        id: "aca-income",
        advisor: "tax",
        urgency: "later",
        title: "Coordinate withdrawals with health insurance subsidies",
        why: "Before 65, the income you report can change both your tax bill and your health premiums. Drawing from cash or after-tax accounts first can keep reported income low.",
        questions: ["Which accounts should we draw from before 65 to keep reported income low?"],
      });
    }
  }

  // Penalty-free access.
  const early = plan.people.filter((p) => ageAt(p, t.freedom) < 59.5);
  if (early.length) {
    const years = Math.max(...early.map((p) => 59.5 - ageAt(p, t.freedom)));
    const bridge = Math.max(0, years * (r.spendingAtFreedom - r.incomeAtFreedom));
    const reachable = reachableEarly(plan.savings);
    const short = reachable !== null && reachable < bridge;
    recs.push({
      id: "early-access",
      advisor: "tax",
      urgency: short ? "now" : "soon",
      title: short ? "Build the bridge to 59½" : "Plan how to reach your money before 59½",
      why:
        `${early.map((p) => p.name).join(" and ")} will be under 59½ at freedom, about ${Math.ceil(years)} ${Math.ceil(years) === 1 ? "year" : "years"} of spending, roughly ${moneyShort(bridge)}. Retirement accounts generally charge a 10% penalty before then, with exceptions.` +
        (reachable === null
          ? " Add your accounts on Money to see how much you can reach early."
          : short
            ? ` Brokerage and cash, reachable any time, come to ${moneyShort(reachable)} today.`
            : ` Brokerage and cash, reachable any time, already come to ${moneyShort(reachable)}.`),
      questions: [
        "How much should we hold in regular brokerage or cash to bridge to 59½?",
        "Do the rule of 55, a 457(b), or substantially equal periodic payments apply to us?",
      ],
    });
  }

  // Mostly taxed-on-withdrawal savings: the conversion window matters more.
  const mix = plan.savings.detail === "total" ? null : bucketTotals(plan.savings);
  const mixTotal = mix ? Object.values(mix).reduce((a, b) => a + b, 0) : 0;
  if (mix && mixTotal > 0 && mix["pre-tax"] / mixTotal >= 0.7) {
    recs.push({
      id: "pre-tax-heavy",
      advisor: "tax",
      urgency: "later",
      title: "Most of your savings will be taxed on the way out",
      why: `${percent(mix["pre-tax"] / mixTotal)} is in accounts taxed when you withdraw. A mix of Roth and brokerage gives you choices each year about how much taxable income to report, which helps with taxes and with health-insurance subsidies before 65.`,
      questions: ["Should new contributions go to Roth instead of traditional?", "How much should we convert to Roth before required withdrawals start?"],
    });
  }

  // Social Security timing.
  const ss = plan.income.filter((i) => i.kind === "social-security");
  if (ss.some((i) => i.kind === "social-security" && i.claimAge < 70)) {
    const ssLever = levers.find((l) => l.lever.id === "ss-70");
    recs.push({
      id: "ss-timing",
      advisor: "planner",
      urgency: "later",
      title: "Choose when each of you claims Social Security",
      why:
        "Waiting from 67 to 70 raises a benefit by 24% for life. " +
        (couple && ss.length > 1 ? "For a couple, the survivor keeps the larger of the two benefits, so delaying the higher earner's claim protects whoever lives longer. " : "") +
        (ssLever ? `In this plan, both claiming at 70 changes funding by ${ssLever.dFunded >= 0 ? "+" : ""}${Math.round(ssLever.dFunded)} points.` : ""),
      questions: ["Which of us should claim first, and when?", "How does our claiming order affect the survivor's income?"],
      leverId: "ss-70",
    });
  }

  // Roth conversion window between freedom and required withdrawals.
  const rmdAges = plan.people.map((p) => monthAtAge(p, p.birthYear >= 1960 ? 75 : 73));
  const windowYears = Math.max(0, (Math.min(...rmdAges) - t.freedom) / 12);
  if (windowYears >= 2) {
    recs.push({
      id: "roth-window",
      advisor: "tax",
      urgency: "later",
      title: `Use the ${Math.floor(windowYears)}-year low-tax window`,
      why: "Between freedom and required withdrawals your taxable income may be unusually low. Converting some traditional savings to Roth in those years can lower lifetime taxes and leave heirs tax-free money. Decisions works out each conversion level year by year.",
      questions: [
        "How much should we convert to Roth each year, and in which bracket should we stop?",
        "How do conversions interact with Medicare's income-related premiums two years later, and with health-insurance help before 65?",
      ],
    });
  }
  if (!plan.assumptions.withdrawalTaxAuto) {
    recs.push({
      id: "tax-rate",
      advisor: "tax",
      urgency: "later",
      title: "Check your own tax rate against the worked-out one",
      why: `The plan taxes every withdrawal at the ${percent(plan.assumptions.withdrawalTax)} you set, instead of working it out year by year from your accounts and income.`,
      questions: ["What blended rate should we expect, and how can we lower it?"],
    });
  }

  // Estate.
  if (plan.legacy.mode !== "spend") {
    recs.push({
      id: "estate-basics",
      advisor: "estate",
      urgency: "soon",
      title: plan.legacy.mode === "preserve" ? "Make the multi-generational intent legal" : "Make sure the legacy reaches who you intend",
      why: `The plan ${plan.legacy.mode === "preserve" ? `keeps ${moneyShort(r.requirement.nestEgg)} intact for the next generation` : `leaves ${moneyShort(plan.legacy.target)}`}. Without the documents, state law and old beneficiary forms decide.`,
      questions: [
        "Do we need a revocable living trust, or are wills enough?",
        "Are beneficiary designations on every retirement account and policy current?",
        "Most heirs must empty an inherited retirement account within 10 years. Which accounts are best to leave, and which to spend?",
        "Powers of attorney and health care directives for both of us: are they done?",
      ],
    });
  }

  const owned = (kind: string) => plan.assets.filter((a) => a.kind === kind && r.assets.find((x) => x.id === a.id && (x.leaves !== null || x.sale !== null)));
  const properties = owned("property");
  if (properties.length) {
    recs.push({
      id: "property-title",
      advisor: "estate",
      urgency: "later",
      title: properties.length > 1 ? "Decide how to own the other properties" : "Decide how to own the second property",
      why: `${properties.map((a) => assetLabel(a, plan)).join(", ")}. Real estate in another state can require a second probate there. How it's titled also decides who can use it and who inherits it.`,
      questions: [
        "Should the property be held in our trust, or in an LLC?",
        "If the family will share it across generations, what rules should govern use and costs?",
      ],
    });
    const rented = properties.some((a) => a.income > 0);
    recs.push({
      id: "property-liability",
      advisor: "insurance",
      urgency: "later",
      title: rented ? "Review liability cover for a rental" : "Review liability cover with two homes",
      why: rented ? "Tenants and a rental business add liability that a home policy doesn't cover." : "A second home, guests and rentals add liability that a home policy alone may not cover.",
      questions: ["Do we need an umbrella policy, and how large?", ...(rented ? ["Is the rental covered by a landlord policy, and should it sit in an LLC?"] : [])],
    });
    if (owned("home").length || plan.goals.some((g) => g.category === "home")) {
      recs.push({
        id: "domicile",
        advisor: "tax",
        urgency: "later",
        title: "Be deliberate about which state is home",
        why: "Splitting time between two states can raise the question of where you're taxed. States differ a lot on income and estate tax.",
        questions: ["What do we need to do, and document, to keep our domicile where we intend?"],
      });
    }
  }

  const businesses = owned("business");
  if (businesses.length) {
    const sold = businesses.some((a) => a.sale);
    recs.push({
      id: "business-succession",
      advisor: "estate",
      urgency: sold ? "soon" : "later",
      title: sold ? "Plan how the business changes hands" : "Decide what happens to the business",
      why: `${businesses.map((a) => assetLabel(a, plan)).join(", ")} is worth what someone will pay for it, and only when they do. ${sold ? "The plan counts on selling it, so the price and timing matter." : "The plan keeps it, so it passes on with everything else."}`,
      questions: [
        "What would a professional valuation say it's worth, and to whom?",
        "Do we have a buy-sell agreement, and is it funded?",
        "If one of us can't work, who runs it, and what's it worth then?",
      ],
    });
  }

  const taxedSales = r.assets.filter((a) => a.sale && a.sale.tax > 1_000);
  if (taxedSales.length) {
    const total = taxedSales.reduce((s, a) => s + a.sale!.tax, 0);
    recs.push({
      id: "sale-tax",
      advisor: "tax",
      urgency: "later",
      title: taxedSales.length > 1 ? "Plan the tax on what you'll sell" : `Plan the tax on selling ${taxedSales[0].label}`,
      why: `The plan expects about ${moneyShort(total)} of tax on the gain, in today's dollars, at a flat ${percent(plan.assumptions.gainsTax)}. Timing, structure and what you hold until death can change that a lot: heirs usually inherit at today's value, with no tax on the gain so far.`,
      questions: [
        "Is it better to sell, or to keep it and pass it on?",
        "Could an installment sale or a like-kind (1031) exchange spread or defer the tax?",
        "For a rental: how much depreciation will be taxed back when we sell?",
      ],
    });
  }

  const home = owned("home").find((a) => a.purchaseGoal === null);
  if (home) {
    const outlook = r.assets.find((a) => a.id === home.id);
    const downsizing = plan.assets.some((a) => a.replaces === home.id);
    recs.push({
      id: "home-decision",
      advisor: "you",
      urgency: "later",
      title: downsizing ? "Picture the next home together" : "Talk about whether you'd ever move",
      why: downsizing
        ? `The plan sells ${assetLabel(home, plan)} and buys a smaller home${outlook?.sale ? `, freeing about ${moneyShort(outlook.sale.net)} before the next home's price` : ""}. Where and what it is decides whether it works.`
        : `${assetLabel(home, plan)} is worth about ${moneyShort(outlook?.equityToday ?? 0)} to you today, after the loan. Staying put is a choice too; a smaller home later can free money for the rest of the plan.`,
      questions: [
        "Would we move closer to family, or somewhere easier to live in as we age?",
        "Does our state let us carry a property-tax cap or homestead benefit to the next home (Florida's \"portability\", for example)?",
        "Would we rather keep the home for the family, or spend what's in it?",
      ],
      leverId: downsizing ? undefined : "downsize",
    });
  }

  // Life cover: what happens to the other if one of you dies while still working.
  if (plan.people.length > 1) {
    plan.people.forEach((p, i) => {
      if (retireMonth(p) <= t.start) return;
      const other = plan.people[i === 0 ? 1 : 0];
      const covered = plan.policies.filter((x) => x.insured === i);
      if (p.workIncome <= 0) {
        recs.push({
          id: `life-cover-${i}`,
          advisor: "insurance",
          urgency: "later",
          title: `Check life cover on ${p.name}`,
          why: `${p.name} still works, but the plan doesn't know their take-home pay, so it can't tell what ${other.name} would lose. Add it on Money, then try the early-death check on What if.`,
          questions: ["How much cover do we have through work, and does it end when we leave?"],
        });
        return;
      }
      const age = Math.floor(ageAt(p, t.start)) + 1;
      const check = earlyDeathCheck(plan, { person: i as PersonIndex, age, spending: SURVIVOR_SPENDING, pay: p.workIncome });
      if (check.coverNeeded > 0) {
        recs.push({
          id: `life-cover-${i}`,
          advisor: "insurance",
          urgency: "soon",
          title: `Price term life cover on ${p.name}`,
          why: `If ${p.name} died at ${age}, ${other.name}'s plan would be ${percent(Math.min(check.survivor.fundedRatio, 9.99))} funded instead of ${percent(Math.min(check.base.fundedRatio, 9.99))}. About ${moneyShort(check.coverNeeded)} more cover until ${p.name} would stop working closes that gap.`,
          questions: [
            "How long should the term run: until we stop working, or until the plan is fully funded?",
            "Would two smaller policies with different end dates (a ladder) cost less?",
            "How much do we already have through work, and is it portable?",
          ],
        });
      } else if (covered.some((x) => x.kind === "term" && x.premium > 0)) {
        recs.push({
          id: `life-cover-${i}`,
          advisor: "insurance",
          urgency: "later",
          title: `Check whether ${p.name}'s term cover is still needed`,
          why: `The early-death check finds ${other.name} would be as well funded without more cover. Keep what you have while it protects something; drop or shrink it when it doesn't.`,
          questions: ["What does the cover we have actually protect, and until when?"],
        });
      }
    });
  }

  const borrowing = plan.assets.filter((a) => a.borrow && a.borrow.amount > 0);
  if (borrowing.length) {
    recs.push({
      id: "reverse-mortgage",
      advisor: "planner",
      urgency: "later",
      title: "Get independent advice before a reverse mortgage",
      why: `The plan draws on ${borrowing.map((a) => assetLabel(a, plan)).join(", ")}. Fees and interest are high, the balance grows every year, and it comes out of what the home leaves your heirs.`,
      questions: [
        "Is a reverse mortgage cheaper than downsizing or a home-equity line for what we need?",
        "What are the upfront fees and the rate, insurance included?",
        "What happens if one of us moves into care, or the other dies?",
      ],
    });
  }

  // Long-term care.
  const plansLong = plan.people.some((p) => p.lifeExpectancy >= 85);
  const ltc = plan.baseline.find((b) => b.id === "long-term-care" && b.enabled && b.amount > 0);
  if (plansLong) {
    recs.push({
      id: "ltc",
      advisor: "insurance",
      urgency: ltc ? "later" : "soon",
      title: "Decide how you'd pay for long-term care",
      why: ltc
        ? `The plan sets aside ${money(ltc.amount)} a year for ${ltc.years ?? 2} years of care for each of you from ${ltc.startAge ?? 85}. You can self-fund that from savings, or insure some of it.`
        : "The plan runs into your 90s but long-term care is switched off. Either turn the built-in cost back on, or price insurance for it.",
      questions: ["Self-fund, traditional long-term care policy, or a hybrid life policy: what fits us?"],
    });
  }

  const optimistic = ASSUMPTION_PRESETS.find((p) => p.id === "optimistic")!.values;
  if (plan.assumptions.returnBefore >= optimistic.returnBefore || plan.assumptions.returnAfter >= optimistic.returnAfter) {
    recs.push({
      id: "assumptions",
      advisor: "planner",
      urgency: "soon",
      title: "Test the plan on cautious returns",
      why: "Your return assumptions are at the optimistic end. Check that your needs still hold on cautious ones before relying on them.",
      questions: ["What return should we plan on for our actual mix?"],
    });
  }

  const feeLine = r.costs.find((c) => c.id === "fees");
  if (feeLine && plan.assumptions.fees >= 0.005) {
    recs.push({
      id: "fees",
      advisor: "planner",
      urgency: "soon",
      title: "Check what you pay for investing and advice",
      why: `At ${(plan.assumptions.fees * 100).toFixed(2)}% a year, fees take about ${moneyShort(feeLine.averageAnnual)} a year in freedom and add ${moneyShort(feeLine.nestEggShare)} to the nest egg you need. A flat-fee planner plus low-cost funds often costs far less than a percentage of assets.`,
      questions: ["What do we pay in total, in dollars, for funds and advice each year?", "Would a flat or hourly fee cover what we actually need?"],
      leverId: "lower-fees",
    });
  }

  return recs.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
}
