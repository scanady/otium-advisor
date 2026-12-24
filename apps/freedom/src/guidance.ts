import { nameOf, oneOfYou, YouAll } from "@kumiren/engine/people";
import { ageAt, retireMonth, SURVIVOR_SPENDING, type Advisor, type Result } from "@kumiren/engine";
import { chancePercent, estimate, percent } from "@kumiren/engine/format";
import { assetLabel, type PersonIndex, type Plan } from "@kumiren/engine/plan";
import type { OpenDecision, Urgency } from "./decisions";
import type { FigureKind } from "./figures";
import { earlyDeath } from "./decisions/memo";

export interface AdvisorInfo {
  title: string;
  /** What they do for this household. */
  role: string;
  /** How to find a good one. */
  find: string;
}

/** The role's name for this household: "The two of you" becomes "You" when there is one person. Every other role is the same for everyone. */
export const advisorTitle = (who: Advisor, people: readonly unknown[]): string => (who === "you" ? YouAll(people) : ADVISORS[who].title);

export const ADVISORS: Record<Advisor, AdvisorInfo> = {
  you: {
    title: "The two of you",
    role: "Decisions only you can make: what freedom should hold, and what you'd trade for it.",
    find: "Set aside an hour with this plan open. Change one thing at a time and watch what moves.",
  },
  planner: {
    title: "Fee-only planner",
    role: "Pressure-tests this plan, the investment mix, Social Security timing and the order you draw on accounts.",
    find: "Look for a CFP® professional who is a fee-only fiduciary, paid a flat or hourly fee by you rather than commissions on products. Bring this plan; you're paying for judgment, not data entry.",
  },
  tax: {
    title: "Tax advisor",
    role: "Checks the plan's year-by-year tax against your real returns, and handles what it simplifies: state rules, Roth five-year rules, cost basis, health-insurance subsidies before 65.",
    find: "Look for a CPA or enrolled agent who does multi-year tax projections for the years after work, not only annual returns.",
  },
  estate: {
    title: "Estate attorney",
    role: "Makes sure what you leave actually reaches the people you mean it for, efficiently.",
    find: "Use an attorney licensed in the state where you're domiciled; ask how they handle property in other states.",
  },
  insurance: {
    title: "Insurance broker",
    role: "Covers the risks a portfolio can't absorb: health before Medicare, long-term care, liability.",
    find: "Prefer an independent broker who can quote several carriers, and compare against fee-only advice.",
  },
};

export const ADVISOR_ORDER: Advisor[] = ["you", "planner", "tax", "estate", "insurance"];

export interface Recommendation {
  id: string;
  advisor: Advisor;
  /** now: affects whether needs are funded. soon: before the freedom date. later: worth doing, not urgent. */
  urgency: Urgency;
  title: string;
  /** What the plan shows, in its own numbers: the item's headline. */
  finding: string;
  /** Why it matters, in one sentence. Absent for a decision, whose options say it. */
  matters?: string;
  /** What to do about it, said outright. Absent for a decision, whose recommendation is priced in place. */
  action?: string;
  /** What the two of you say once it's done, on the button that records it: "We've set up a cash reserve". Absent for a decision. */
  done?: string;
  /** Questions to take to the advisor (or to ask each other). */
  questions: string[];
  /** A What-if lever that tries this. */
  leverId?: string;
  /** The rule that raised it, in words: it is a rule of thumb, not an option priced on this plan. Absent for a decision. */
  rule?: string;
  /** What it can't see, said where it is made. */
  unseen?: string;
  /** Kinds of figure it rests on: unchecked ones are said beside it. */
  needs?: readonly FigureKind[];
  /** The decision this is about, to decide it on Decisions. Absent for a reminder that no decision settles. */
  decision?: { key: string; stage: OpenDecision["stage"]; recommended?: string | null };
}

const URGENCY_RANK: Record<Urgency, number> = { now: 0, soon: 1, later: 2 };

/**
 * Reminders and tasks from the plan and its projection: things to check, ask or arrange that no
 * decision settles. Choices live in decisions (see `nextSteps`). Nothing leaves the machine.
 */
export function advise(plan: Plan, r: Result, today: Date): Recommendation[] {
  const recs: Recommendation[] = [];
  const t = r.timeline;
  const needs = r.onPlan.layers.find((l) => l.layer === "needs");
  const markets = r.odds.markets;

  if (needs && needs.funded < 1) {
    recs.push({
      id: "needs-short",
      advisor: "you",
      urgency: "now",
      title: "Needs aren't funded yet",
      finding: `Needs alone cost ${estimate(needs.need)} at freedom; today's path reaches ${estimate(r.projectedAtFreedom)}.`,
      matters: "Needs are what the plan protects first: until they're covered, every want and wish is borrowed against them.",
      action: "Close the gap before adding wants: save more, push the date, or move something from need to want.",
      done: "We've changed the plan to fund needs",
      rule: "Raised because needs alone cost more than today's path reaches by freedom.",
      unseen: "It prices needs from your goals and the built-in costs; it can't see what you would really give up.",
      needs: ["savings", "pay", "social-security", "income", "asset", "spending"],
      questions: ["Which needs are truly fixed, and which could be smaller or later?", "Would we rather work longer or spend less?"],
      leverId: "work-longer",
      decision: { key: "freedom-date", stage: "freedom" },
    });
  }

  // The reminder is about a bad start, which only the core's share of market runs can show; what it says and how urgent it is are in the product's two figures:
  // the core funded on your plan (coverage), and needs lasting to the end in a share of market runs against the household's bar.
  // While the plan can't pay for needs even in steady markets, the shortfall is the problem, not a bad start.
  const needsOnPlan = r.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 1;
  if (markets && markets.coreHolds < 0.8 && needsOnPlan >= 0.995) {
    const bar = plan.objective.needsHold;
    const needsMet = markets.needsHold >= bar - 1e-9;
    const coreFunded = r.onPlan.coreCoverage >= 1 - 1e-9;
    recs.push({
      id: "sequence",
      advisor: "planner",
      urgency: !needsMet ? "now" : coreFunded ? "later" : "soon",
      title: "Protect against bad markets early in freedom",
      finding: needsMet
        ? `Needs last to the end in ${chancePercent(markets.needsHold)} of market runs, which meets your bar of ${chancePercent(bar)}. A bad start can still cut into wants or what you leave.`
        : `Needs last to the end in only ${chancePercent(markets.needsHold)} of market runs, short of your bar of ${chancePercent(bar)}.`,
      matters: "Losses in the first years of withdrawals do the most damage, because you sell low to pay for life.",
      action: "Hold one to two years of withdrawals in cash or short bonds at your freedom date, and agree now what you'd trim after a bad year.",
      done: "We've set up a cash reserve",
      rule: "Raised because in more than 1 in 5 market runs a bad start cuts into the core.",
      unseen: "The market runs replay your cash flows; they can't see a particular bad year, or how you would react to one.",
      needs: ["savings", "pay", "social-security", "income", "asset", "spending"],
      questions: [
        "Should we hold one to two years of withdrawals in cash or short bonds at the freedom date?",
        "What spending would we cut, and by how much, after a bad year?",
        "How should our investment mix change in the five years around freedom?",
      ],
    });
  }

  // Health cover before Medicare: each person needs their own from the day they stop working until 65,
  // so someone already 65 or older no longer counts.
  const beforeMedicare = plan.people.filter((p) => p.retireAge < 65 && ageAt(p, t.start) < 65);
  if (beforeMedicare.length) {
    const hasHealth =
      plan.baseline.some((b) => b.id === "health-before-medicare" && b.enabled && b.amount > 0) ||
      plan.goals.some((g) => g.category === "health" && g.frequency === "recurring");
    if (hasHealth) {
      recs.push({
        id: "aca-income",
        advisor: "tax",
        urgency: "later",
        title: "Coordinate withdrawals with health insurance subsidies",
        finding: "Before 65, the income you report sets both your tax bill and your health premiums.",
        matters: "Drawing from the wrong account first can cost you a subsidy worth thousands a year.",
        action: "Plan which accounts to draw from before 65, cash and after-tax first, to keep reported income low.",
        done: "We've planned the withdrawals",
        rule: "Raised because someone stops work before 65 and health costs are in the plan.",
        unseen: "Health-insurance subsidies aren't modelled, so what this could save isn't in the figures.",
        needs: ["spending", "savings"],
        questions: ["Which accounts should we draw from before 65 to keep reported income low?"],
      });
    }
  }

  if (!plan.assumptions.withdrawalTaxAuto) {
    recs.push({
      id: "tax-rate",
      advisor: "tax",
      urgency: "later",
      title: "Check your own tax rate against the worked-out one",
      finding: `Every withdrawal is taxed at the ${percent(plan.assumptions.withdrawalTax)} you set, not worked out year by year.`,
      matters: "A single rate can be well off in years with Social Security, required withdrawals or a sale.",
      action: "Compare your rate with the worked-out one, or switch back to letting the plan work it out.",
      done: "We've checked the tax rate",
      rule: "Raised because you set the tax rate yourself instead of letting the plan work it out.",
      unseen: "Your real returns, state rules and Roth rules beyond what the plan models.",
      needs: ["savings"],
      questions: ["What blended rate should we expect, and how can we lower it?"],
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
      finding: `${properties.map((a) => assetLabel(a, plan)).join(", ")} ${properties.length > 1 ? "are" : "is"} in the plan, and how it's owned isn't settled.`,
      matters: "Real estate in another state can need a second probate there, and its title decides who can use it and who inherits it.",
      action: "Decide with an estate attorney whether it sits in your trust or an LLC, and set rules for shared family use.",
      done: "We've decided how to own it",
      rule: "Raised because a second property is in the plan.",
      unseen: "Title, probate and state law aren't modelled; an attorney in the state decides.",
      needs: ["asset"],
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
      finding: rented ? "A rental is in the plan, and its liability cover isn't." : "Two homes are in the plan, and their liability cover isn't.",
      matters: rented ? "Tenants and a rental business add liability a home policy doesn't cover." : "A second home, guests and rentals add liability a home policy alone may not cover.",
      action: rented ? "Ask a broker about an umbrella policy and landlord cover." : "Ask a broker whether you need an umbrella policy, and how large.",
      done: "We've sorted the liability cover",
      rule: "Raised because a second property is in the plan.",
      unseen: "The limits of the policies you already have aren't entered, so it can't tell what is covered.",
      needs: ["asset"],
      questions: ["Do we need an umbrella policy, and how large?", ...(rented ? ["Is the rental covered by a landlord policy, and should it sit in an LLC?"] : [])],
    });
  }

  const businesses = owned("business");
  if (businesses.length) {
    const sold = businesses.some((a) => a.sale);
    recs.push({
      id: "business-succession",
      advisor: "estate",
      urgency: sold ? "soon" : "later",
      title: sold ? "Plan how the business changes hands" : "Decide what happens to the business",
      finding: sold
        ? `The plan counts on selling ${businesses.map((a) => assetLabel(a, plan)).join(", ")}, at a price no one has offered yet.`
        : `${businesses.map((a) => assetLabel(a, plan)).join(", ")} passes on with everything else, and no one has said how.`,
      matters: "A business is worth what someone will pay for it, and only when they do.",
      action: sold ? "Get a professional valuation and plan how and when it changes hands." : "Decide who runs it and who inherits it, with a buy-sell agreement if there are partners.",
      done: sold ? "We've planned the handover" : "We've decided what happens to it",
      rule: "Raised because a business is in the plan.",
      unseen: `A valuation, buy-sell terms and what happens if ${oneOfYou(plan.people)} can't work aren't modelled.`,
      needs: ["asset"],
      questions: [
        "What would a professional valuation say it's worth, and to whom?",
        "Do we have a buy-sell agreement, and is it funded?",
        plan.people.length > 1 ? "If one of us can't work, who runs it, and what's it worth then?" : "If I can't work, who runs it, and what's it worth then?",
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
      finding: `The plan expects about ${estimate(total)} of tax on the gain, at a flat ${percent(plan.assumptions.gainsTax)}.`,
      matters: "Timing, structure and what you hold until death can change that a lot: heirs usually inherit with no tax on the gain so far.",
      action: "Before selling, ask a tax advisor whether to sell, spread the sale, exchange it, or keep it and pass it on.",
      done: "We've planned the tax on the sale",
      rule: "Raised because a sale is expected to owe more than $1,000 of tax.",
      unseen: "Timing, structure and exchange rules aren't modelled; the plan uses one flat rate.",
      needs: ["asset"],
      questions: [
        "Is it better to sell, or to keep it and pass it on?",
        "Could an installment sale or a like-kind (1031) exchange spread or defer the tax?",
        "For a rental: how much depreciation will be taxed back when we sell?",
      ],
    });
  }

  // Life cover: what happens to the other if one of you dies while still working.
  if (plan.people.length > 1) {
    plan.people.forEach((person, i) => {
      if (retireMonth(person) <= t.start) return;
      const p = { ...person, name: nameOf(person, i) };
      const j = i === 0 ? 1 : 0;
      const other = { ...plan.people[j], name: nameOf(plan.people[j], j) };
      const covered = plan.policies.filter((x) => x.insured === i);
      if (p.workIncome <= 0) {
        recs.push({
          id: `life-cover-${i}`,
          advisor: "insurance",
          urgency: "later",
          title: `Check life insurance on ${p.name}`,
          finding: `${p.name} still works, but the plan doesn't know their take-home pay.`,
          matters: `Without it the plan can't tell what ${other.name} would lose if ${p.name} died early.`,
          action: `Add ${p.name}'s take-home pay on Money, then run the early-death check in Explore.`,
          done: "We've run the early-death check",
          rule: "Raised because they still work and no take-home pay is entered.",
          unseen: "Cover through work and what a policy really pays aren't seen unless you entered them.",
          needs: ["policy", "pay"],
          questions: ["How much cover do we have through work, and does it end when we leave?"],
        });
        return;
      }
      const age = Math.floor(ageAt(p, t.start)) + 1;
      const check = earlyDeath(plan, { person: i as PersonIndex, age, spending: SURVIVOR_SPENDING, pay: p.workIncome }, today);
      if (check.coverNeeded <= 0 && covered.some((x) => x.kind === "term" && x.premium > 0)) {
        recs.push({
          id: `life-cover-${i}`,
          advisor: "insurance",
          urgency: "later",
          title: `Check whether ${p.name}'s term life insurance is still needed`,
          finding: `The early-death check finds ${other.name} would be as well funded without more cover.`,
          matters: "Premiums on cover that protects nothing are money the plan could use.",
          action: "Keep the cover while it protects something; shrink or drop it when it doesn't.",
          done: "We've settled the term life insurance",
          rule: "Raised because the early-death check finds no more cover is needed.",
          unseen: "Cover through work and what a policy really pays aren't seen unless you entered them.",
          needs: ["policy", "pay"],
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
      finding: `The plan borrows against ${borrowing.map((a) => assetLabel(a, plan)).join(", ")}.`,
      matters: "Fees and interest are high, the balance grows every year, and it comes out of what the home leaves your heirs.",
      action: "Compare it with downsizing or a home-equity line with an independent planner before signing.",
      done: "We've had independent advice",
      rule: "Raised because the plan borrows against the home.",
      unseen: "Real fees, rates and your lender's terms aren't modelled beyond what you entered.",
      needs: ["asset"],
      questions: [
        "Is a reverse mortgage cheaper than downsizing or a home-equity line for what we need?",
        "What are the upfront fees and the rate, insurance included?",
        plan.people.length > 1 ? "What happens if one of us moves into care, or the other dies?" : "What happens if I move into care, or die?",
      ],
    });
  }

  return recs.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
}

/**
 * Next steps as a view over the decisions: every decision the plan calls for that is still open
 * (or worth another look), then the reminders, soonest first.
 */
export function nextSteps(reminders: Recommendation[], open: OpenDecision[]): Recommendation[] {
  const decisions = open
    .filter((o) => o.urgency !== null || o.revisit !== null)
    .map(
      (o): Recommendation => ({
        id: `decision:${o.key}`,
        advisor: o.advisor,
        urgency: o.revisit !== null ? "soon" : o.urgency!,
        title: o.revisit !== null ? `Look again: ${o.question}` : o.question,
        finding: o.revisit !== null ? `${o.revisit} ${o.why}` : o.why,
        questions: o.questions,
        leverId: o.leverId,
        decision: { key: o.key, stage: o.stage, recommended: o.recommended },
      }),
    );
  return [...decisions, ...reminders].sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
}
