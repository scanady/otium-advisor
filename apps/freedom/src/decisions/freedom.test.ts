import { describe, expect, it } from "vitest";
import { syncTotals } from "@kumiren/engine/accounts";
import { applyDerived } from "../derive";
import { project, shiftRetirement } from "@kumiren/engine";
import { listFigures } from "../figures";
import { HOUSEHOLDS } from "../fixtures/households";
import { chancePercent, estimate, savingNeeded } from "@kumiren/engine/format";
import { blankPlan, samplePlan, type DecisionMetrics, type Plan } from "@kumiren/engine/plan";
import { advisorView, decisionMetrics, decisionsFor, priceWithSearch, recordDecision, type DecisionView } from ".";
import { meetsBars } from "./answer";
import { market, metrics } from "./metrics.fixture";
import { buildContext } from "./context";
import { isSpendingOption, trimWants } from "./helpers";
import { withStopAges } from "./freedom";
import { MOST_TRIM } from "./reach";
import { decisionsIn } from "./registry";
import type { Evaluated, Option } from "./types";

const today = new Date(2026, 11, 1);

/** The sample with no pay entered: what you could save is not known, so no limit is derived from it. */
const unknownPay = (): Plan => {
  const p = samplePlan();
  return { ...p, people: p.people.map((x) => ({ ...x, workIncome: 0 })), objective: { ...p.objective, maxMonthlySaving: null, maxMonthlySavingAuto: true } };
};

/** The sample with a different balance: the saving that funds everything moves a little as saving moves, differently for each. */
const withBalance = (balance: number) => (): Plan => {
  const p = samplePlan();
  return { ...p, savings: { ...p.savings, balance } };
};

/** The sample with its savings held in accounts: a 401(k) taking pay and a match, and a brokerage account. The saving asked for lands in the 401(k), and the tax plan has to see it there. */
const inAccounts = (): Plan => {
  const p = samplePlan();
  const account = (id: string, kind: "401k" | "brokerage", owner: 0 | "joint", balance: number, monthlyContribution: number, employerMatch: number) => ({ id, name: "", provider: "", kind, owner, balance, monthlyContribution, employerMatch });
  const accounts = [account("k1", "401k", 0, 420_000, 1_500, 500), account("b1", "brokerage", "joint", 310_000, 0, 0)];
  return { ...p, savings: syncTotals({ ...p.savings, detail: "accounts", accounts }) };
};

describe.each([
  ["the sample", samplePlan],
  ["savings held in accounts", inAccounts],
  ["a smaller balance", withBalance(900_000)],
  ["a balance a little different", withBalance(1_234_567)],
  ["a larger balance", withBalance(2_100_000)],
])("decisions that apply an amount, on %s", (_, make) => {
  const plan = make();
  const decisions = decisionsFor(plan, today);
  const advice = { recommended: null, reason: "", flip: null };
  const take = (key: string, option: string) => {
    const d = decisions.find((x) => x.key === key)!;
    const o = d.options.find((x) => x.id === option)!;
    return { d, o, next: applyDerived(plan, recordDecision(plan, d, o, { agreed: [true, true], note: "", advice, metrics: null }, today), today) };
  };

  it("saving what the freedom option says leaves nothing short, and the label states exactly what it sets", () => {
    const { o, next } = take("freedom-date", "saving");
    const before = project(plan, { today, runs: 0 });
    expect(before.gap).toBeGreaterThan(0);
    // The saving needed on the outcome strip and the option that saves it are one figure.
    expect(o.label).toContain(savingNeeded(before.requiredMonthly!));
    const after = project(next, { today, runs: 0 });
    expect(after.gap).toBeLessThanOrEqual(0);
    expect(after.requiredMonthly ?? 0).toBeLessThanOrEqual(next.savings.monthlyContribution);
    expect(o.label).toContain(estimate(next.savings.monthlyContribution));
  });

  it("names the cover it enters exactly, rounded up", () => {
    const d = decisions.find((x) => x.key.startsWith("life-cover:"))!;
    const o = d.options.find((x) => x.id === "term")!;
    const added = o.apply!(plan).policies.at(-1)!;
    expect(added.benefit % 10_000).toBe(0);
    expect(o.label).toContain(estimate(added.benefit));
  });

  it("a figure a decision adds is recorded as set today, not left to be checked", () => {
    const d = decisions.find((x) => x.key.startsWith("life-cover:"))!;
    const { next } = take(d.key, "term");
    const added = listFigures(next).filter((f) => f.kind === "policy" && !listFigures(plan).some((g) => g.key === f.key));
    expect(added.length).toBe(1);
    expect(next.sources[added[0].key]).toEqual({ kind: "estimate", asOf: "2026-12-01" });
  });
});

/** The first-run couple of the review: both working to 60, $850,000 saved, $3,000 a month, $6,500 a month to live on. Nothing meets both bars. */
const firstRun = (): Plan => {
  const b = blankPlan(today);
  return applyDerived(
    b,
    {
      ...b,
      people: [
        { ...b.people[0], name: "Sam", birthYear: 1972, workIncome: 110_000 },
        { ...b.people[1], name: "Riley", birthYear: 1975, workIncome: 85_000 },
      ],
      savings: { ...b.savings, balance: 850_000, monthlyContribution: 3_000 },
      goals: [{ ...b.goals[0], amount: 6_500 * 12 }],
    },
    today,
  );
};

const advisorOn = (plan: Plan) => {
  const { priced, searched } = priceWithSearch(plan, today);
  const freedom = advisorView(plan, priced, null, today, searched).items.find((i) => i.decision.key === "freedom-date")!;
  return { priced, reach: searched.reach, sooner: searched.sooner, freedom };
};
const record = (plan: Plan, v: DecisionView, option: string) =>
  applyDerived(plan, recordDecision(plan, v.decision, v.decision.options.find((o) => o.id === option)!, { agreed: [true, true], note: "", advice: v.advice, metrics: null }, today), today);

describe("when nothing meets both bars", () => {
  const plan = firstRun();
  const { priced, reach, freedom } = advisorOn(plan);
  const at = (id: string) => priced["freedom-date"][id];

  it("says so, recommends nothing and offers the best compromise as one", () => {
    expect(freedom.decision.options.filter((o) => !o.reaches).some((o) => meetsBars(at(o.id), plan.objective))).toBe(false);
    expect(freedom.advice.recommended).toBeNull();
    expect(freedom.advice.reason).toContain(`Nothing here meets both bars`);
    expect(freedom.advice.reason).toContain(`at least ${chancePercent(plan.objective.needsHold)} of market runs`);
    const { compromise } = freedom.advice.shortfall!;
    expect(compromise).not.toBeNull();
    expect(freedom.decision.options.find((o) => o.id === compromise)!.reaches).toBeUndefined();
    const [c, k] = [at(compromise!), at("keep")];
    expect(c.coreOnPlan + c.needsHold).toBeGreaterThan(k.coreOnPlan + k.needsHold);
  });

  it("prices what would reach the bar, and each does reach it where one step less does not", () => {
    expect(reach).toMatchObject({ shift: expect.any(Number), saving: expect.any(Number) });
    // Trimming every goal enough to meet the bars would take more than the cap on this plan, so it is not offered.
    expect(reach!.trim).toBeNull();
    const ids = freedom.advice.shortfall!.reaches;
    expect(ids.sort()).toEqual(["safe-date", "safe-saving"]);
    for (const id of ids) {
      const o = freedom.decision.options.find((x) => x.id === id)!;
      expect(meetsBars(at(id), plan.objective), id).toBe(true);
      expect(o.detail, id).toMatch(/\S/);
    }
    // The least: one month, $50 or one point less falls short.
    const shorter = (p: Plan) => meetsBars(decisionMetrics(p, today), plan.objective);
    const date = freedom.decision.options.find((o) => o.id === "safe-date")!;
    expect(shorter(date.apply!(plan))).toBe(true);
    expect(shorter(shiftRetirement(plan, reach!.shift! - 1, today))).toBe(false);
  });

  it("does not call a derived figure something the household said", () => {
    expect(plan.objective.maxMonthlySavingAuto).toBe(true);
    const words = freedom.decision.options.flatMap((o) => [o.label, o.detail, o.ruledOut ?? "", o.caveat ?? ""]).join(" ");
    expect(words).not.toMatch(/you said/i);
    expect(freedom.decision.options.find((o) => o.id === "safe-saving")!.ruledOut).toContain("your pay suggests");
    const typed = { ...plan, objective: { ...plan.objective, maxMonthlySavingAuto: false, maxMonthlySaving: 6_000 } };
    const own = decisionsFor(typed, today).find((x) => x.key === "freedom-date")!.options.find((o) => o.id === "saving")!;
    expect(own.ruledOut).toContain("you set");
  });

  it("is not raised again for the next small step once a compromise is recorded", () => {
    const compromise = freedom.advice.shortfall!.compromise!;
    const next = record(plan, freedom, compromise);
    const again = advisorOn(next).freedom;
    expect(again.status.record?.choice).toBe(compromise);
    // The plan it left is still short of the bar, so a year more scores better but is not a different answer.
    expect(again.advice.shortfall).toBeDefined();
    expect(again.status.revisit).toEqual([]);
  });

  it("is raised again when what it rested on changes", () => {
    const next = record(plan, freedom, freedom.advice.shortfall!.compromise!);
    const changed = { ...next, people: next.people.map((p) => ({ ...p, retireAge: p.retireAge + 1 })) };
    expect(advisorOn(changed).freedom.status.revisit.join(" ")).toContain("Something it rested on has changed");
  });

  it("recommends again once the plan can reach the bar, and says so as the advisor changing its answer", () => {
    const next = record(plan, freedom, freedom.advice.shortfall!.compromise!);
    const richer = { ...next, savings: { ...next.savings, balance: next.savings.balance * 4 } };
    const v = advisorOn(richer).freedom;
    expect(v.advice.shortfall).toBeUndefined();
    expect(v.advice.recommended).not.toBeNull();
  });
});


describe("the amount a saving option names is the amount it applies", () => {
  const fromLabel = (label: string) => Number(/\$([\d,]+) a month/.exec(label)![1].replace(/,/g, ""));
  const cases: [string, () => Plan][] = [
    ["the first-run couple", firstRun],
    ["the sample", samplePlan],
    ["a small balance", () => ({ ...samplePlan(), savings: { ...samplePlan().savings, balance: 900_000 } })],
  ];
  it.each(cases)("on %s: the label, rounded as estimate shows it, is what is set, and it still funds everything", (_, make) => {
    const plan = make();
    const { freedom } = advisorOn(plan);
    for (const id of ["saving", "safe-saving", "stretch"]) {
      const o = freedom.decision.options.find((x) => x.id === id);
      if (!o) continue;
      const applied = applyDerived(plan, o.apply!(plan), today).savings.monthlyContribution;
      expect(fromLabel(o.label), id).toBe(applied);
      expect(o.label, id).toContain(estimate(applied));
      if (id === "saving") expect(project(applyDerived(plan, o.apply!(plan), today), { today, runs: 0 }).gap, id).toBeLessThanOrEqual(0);
    }
    // At least the funding saving was checked.
    expect(freedom.decision.options.some((o) => o.id === "saving")).toBe(true);
  });
});

describe("the freedom date, once the household already meets both bars", () => {
  const plan = unknownPay();
  const freedom = decisionsFor(plan, today).find((d) => d.key === "freedom-date")!;
  const obj = plan.objective;
  const fails = metrics({ coreOnPlan: 0.5, needsHold: 0.4 });
  /** Every option priced as short of the bars, except where `at` says otherwise. */
  const priced = (at: Record<string, DecisionMetrics>, flags: Record<string, Partial<Option>> = {}): Evaluated[] =>
    freedom.options.map((o) => ({ option: { ...o, ...flags[o.id] }, metrics: at[o.id] ?? fails }));

  it("keeps what it has, though a year later would fund more in a worse market", () => {
    const list = priced({ keep: metrics({ needsHold: 0.9 }), later: metrics({ needsHold: 0.97, worse: market({ funds: 9 }), freedom: 24_440 }) });
    const advice = freedom.advise(list, obj);
    expect(advice.recommended).toBe("keep");
    expect(advice.reason).toContain("already meets both bars");
    // What the alternative would add stays visible as the reason to choose it.
    expect(advice.flip).toContain("One year later");
  });

  it("suggests a sooner date or a lower saving that also meets both bars, never a later one", () => {
    const keep = metrics({ needsHold: 0.9, freedom: 24_400 });
    expect(freedom.advise(priced({ keep, date: metrics({ needsHold: 0.88, freedom: 24_300 }) }), obj).recommended).toBe("date");
    const less = priced({ keep, saving: metrics({ needsHold: 0.88, freedom: 24_400 }) }, { saving: { savesLess: true, needsCap: false } });
    expect(freedom.advise(less, obj).recommended).toBe("saving");
    const more = priced({ keep, saving: metrics({ needsHold: 0.95, freedom: 24_400 }) }, { saving: { savesLess: false, needsCap: false } });
    expect(freedom.advise(more, obj).recommended).toBe("keep");
  });
});

describe("saving more when the most you could save is not known", () => {
  const plan = unknownPay();
  const option = (p: Plan, id: string) => decisionsFor(p, today).find((d) => d.key === "freedom-date")!.options.find((o) => o.id === id)!;

  it("marks an option that needs more saving than today as waiting on that, and never recommends it", () => {
    expect(plan.objective.maxMonthlySaving).toBeNull();
    const saving = option(plan, "saving");
    expect(saving.needsCap).toBe(true);
    expect(saving.caveat).toBeUndefined();
    const { priced, searched } = priceWithSearch(plan, today);
    const freedom = advisorView(plan, priced, null, today, searched).items.find((i) => i.decision.key === "freedom-date")!;
    expect(freedom.advice.recommended).not.toBe("saving");
  });

  it("offers it as what would meet both bars, with nothing recommended, when it is the only thing that does", () => {
    const freedom = decisionsFor(plan, today).find((d) => d.key === "freedom-date")!;
    const at: Record<string, DecisionMetrics> = { saving: metrics({ needsHold: 0.9 }) };
    const list: Evaluated[] = freedom.options.map((o) => ({ option: o, metrics: at[o.id] ?? metrics({ coreOnPlan: 0.5, needsHold: 0.4 }) }));
    const advice = freedom.advise(list, plan.objective);
    expect(advice.recommended).toBeNull();
    expect(advice.shortfall!.reaches).toEqual(["saving"]);
  });

  it("applies the usual limit once it is said: too much is ruled out, enough is no longer waiting", () => {
    const set = (n: number): Plan => applyDerived(plan, { ...plan, objective: { ...plan.objective, maxMonthlySaving: n } }, today);
    const low = option(set(8_000), "saving");
    expect(low.ruledOut).toBeDefined();
    expect(low.needsCap).toBeFalsy();
    const high = option(set(1_000_000), "saving");
    expect(high.ruledOut).toBeUndefined();
    expect(high.needsCap).toBeFalsy();
  });
});

describe("cutting every goal to meet the bars", () => {
  const offered = (trim: number) => {
    const plan = samplePlan();
    const freedom = decisionsIn(buildContext(plan, today, { reach: { shift: null, saving: null, trim }, free: null, sooner: null })).find((d) => d.key === "freedom-date")!;
    return freedom.options.find((o) => o.id === "safe-trim");
  };

  it("is offered up to the cap and not past it", () => {
    expect(offered(MOST_TRIM)?.label).toContain(`${MOST_TRIM}%`);
    expect(offered(MOST_TRIM + 1)).toBeUndefined();
    expect(offered(96)).toBeUndefined();
  });
});

describe("withStopAges", () => {
  it("names each person's new stop age when more than one date moves, and nothing extra when one does", () => {
    const plan = samplePlan();
    const both = { ...plan, people: plan.people.map((p, i) => ({ ...p, name: ["Alex", "Jordan"][i], retireAge: i === 0 ? 60 : 62 })) };
    const moved = { ...both, people: both.people.map((p, i) => ({ ...p, retireAge: i === 0 ? 67 : 67.5 })) };
    expect(withStopAges("3 years later", both, moved)).toBe("3 years later; Alex works until 67, Jordan works until 67½.");
    const one = { ...both, people: both.people.map((p, i) => (i === 0 ? { ...p, retireAge: 61 } : p)) };
    expect(withStopAges("A year later", both, one)).toBe("A year later.");
  });
});

/** A household of the fixtures, set up as the app does. */
const household = (id: string): Plan => {
  const plan = HOUSEHOLDS.find((h) => h.id === id)!.plan(today);
  return applyDerived(plan, plan, today);
};

/**
 * The sample with this much saved, and no wishes: so "funds the core" and "funds everything" are the same thing, and
 * what the purchase costs is most of what the wants cost when Big trips is small.
 */
const savedAndWishless = (balance: number, bigTrips = 12_500) => (): Plan => {
  const p = samplePlan();
  return applyDerived(p, { ...p, savings: { ...p.savings, balance }, goals: p.goals.filter((g) => g.priority !== "wish").map((g) => (g.id === "g-big" ? { ...g, amount: bigTrips } : g)) }, today);
};

const freedomOf = (plan: Plan) => decisionsFor(plan, today).find((d) => d.key === "freedom-date")!;
const spendingOptions = (plan: Plan) => freedomOf(plan).options.filter((o) => isSpendingOption(o.id));
const steady = (plan: Plan) => project(applyDerived(plan, plan, today), { today, runs: 0, skipEarliest: true });
const needsOf = (plan: Plan) => plan.goals.filter((g) => g.priority === "need");

describe("spending less, when the core is short", () => {
  it("offers the least cut to wants that funds the core at the date and saving they have, and applying it funds the core without touching a need", () => {
    const plan = savedAndWishless(2_300_000)();
    const trim = spendingOptions(plan).find((o) => o.id === "trim-wants")!;
    expect(trim).toBeDefined();
    const pct = Number(/^Trim wants by (\d+)%, keep /.exec(trim.label)![1]);
    expect(pct % 5).toBe(0);
    const next = applyDerived(plan, trim.apply!(plan), today);
    const r = steady(next);
    expect(r.gap).toBeLessThanOrEqual(0);
    expect(r.onPlan.coreCoverage).toBeGreaterThanOrEqual(1);
    expect(needsOf(next)).toEqual(needsOf(plan));
    // The date and the saving stay what they were.
    expect(next.people).toEqual(plan.people);
    expect(next.savings.monthlyContribution).toBe(plan.savings.monthlyContribution);
    // One step less does not fund it.
    expect(steady(trimWants(plan, pct - 5)).onPlan.coreCoverage).toBeLessThan(1);
    // The goals it changes are named, with their new amounts.
    expect(trim.detail).toContain("Big trips from $25,000 a year to");
    expect(trim.detail).toContain("NC mountain retreat purchase from $650,000 to");
  });

  it("offers leaving the wants out only when no smaller cut funds the core, and says which goals go when there are only a few", () => {
    const plan = savedAndWishless(1_600_000)();
    const options = spendingOptions(plan);
    expect(options.map((o) => o.id)).toEqual(["leave-wants"]);
    const leave = options[0];
    // Three wants (the purchase, its upkeep and trips): "the wants" rather than a list.
    expect(leave.label).toMatch(/^Leave out the wants, keep /);
    const next = applyDerived(plan, leave.apply!(plan), today);
    expect(steady(next).gap).toBeLessThanOrEqual(0);
    expect(needsOf(next)).toEqual(needsOf(plan));
    expect(next.goals.some((g) => g.priority === "want")).toBe(false);
    expect(leave.caveat).toContain("all of what you planned for wants");
  });

  it("names the one want that does it alone when it is most of what wants cost", () => {
    const plan = savedAndWishless(2_100_000, 2_000)();
    const options = spendingOptions(plan);
    expect(options.map((o) => o.id)).toEqual(["trim-wants", "leave-goal"]);
    const goal = options.find((o) => o.id === "leave-goal")!;
    expect(goal.label).toMatch(/^Leave out NC mountain retreat purchase, keep /);
    const next = applyDerived(plan, goal.apply!(plan), today);
    expect(steady(next).onPlan.coreCoverage).toBeGreaterThanOrEqual(1);
    expect(next.goals.some((g) => g.id === "g-big")).toBe(true);
    expect(needsOf(next)).toEqual(needsOf(plan));
  });

  it("is no help to a need: with everything cut the core is short, the headline says what needs cost and what the plan can pay, and no cut is offered", () => {
    const plan = household("underfunded");
    const d = freedomOf(plan);
    expect(spendingOptions(plan)).toEqual([]);
    const said = /^Built-in costs and needs alone come to about \$([\d,]+) a year\. Even if the two of you kept working until the first of you is 80 .*, your plan could pay only about \$([\d,]+) of that/.exec(d.why);
    expect(said).not.toBeNull();
    const [cost, pays] = [said![1], said![2]].map((n) => Number(n.replace(/,/g, "")));
    expect(pays).toBeLessThan(cost);
    expect(d.why).toContain("needs are never cut");
    // A household whose needs can be paid is not told so.
    expect(freedomOf(savedAndWishless(2_300_000)()).why).not.toContain("Built-in costs and needs alone");
  });

  it("offers a funded plan nothing to spend less on", () => {
    for (const id of ["wellfunded", "retired", "legacy-core"]) {
      const plan = household(id);
      expect(steady(plan).onPlan.coreCoverage, id).toBeGreaterThanOrEqual(1);
      expect(spendingOptions(plan), id).toEqual([]);
    }
  });

  it("combines a moderate cut, the saving pay allows and the date that funds it, when that is clearly sooner than the date and the saving alone", () => {
    // Here nothing short of cutting every want funds the core at today's date and saving.
    const plan = household("sample");
    const options = freedomOf(plan).options;
    const combined = options.find((o) => o.id === "trim-stretch")!;
    expect(combined).toBeDefined();
    const pct = Number(/^Trim wants by (\d+)%, save \$([\d,]+) a month, freedom in /.exec(combined.label)![1]);
    expect(pct).toBeLessThanOrEqual(50);
    const next = applyDerived(plan, combined.apply!(plan), today);
    expect(steady(next).gap).toBeLessThanOrEqual(0);
    expect(needsOf(next)).toEqual(needsOf(plan));
    // Clearly sooner than the saving alone: at least a year for each of you.
    const stretch = applyDerived(plan, options.find((o) => o.id === "stretch")!.apply!(plan), today);
    expect(stretch.people[0].retireAge - next.people[0].retireAge).toBeGreaterThanOrEqual(1);
    expect(next.savings.monthlyContribution).toBe(stretch.savings.monthlyContribution);
    // The goals it cuts are named in what it says.
    expect(combined.detail).toContain("Big trips from");
  });

  it("does not combine when the saving alone keeps the date, or when the cut gains less than a year", () => {
    const plan = household("sample");
    const roomy = applyDerived(plan, { ...plan, people: plan.people.map((p) => ({ ...p, workIncome: 1_000_000 })), objective: { ...plan.objective, maxMonthlySaving: 1_000_000, maxMonthlySavingAuto: false } }, today);
    expect(freedomOf(roomy).options.some((o) => o.id === "saving" && !o.ruledOut)).toBe(true);
    expect(spendingOptions(roomy).some((o) => o.id === "trim-stretch")).toBe(false);
    // One want of $4,000 a year: even leaving it out moves the date by months, and the headline says wants aren't the gap.
    const small = household("single");
    const single = applyDerived(small, { ...small, goals: small.goals.map((g) => (g.id === "g-big" ? { ...g, amount: 2_000 } : g)) }, today);
    const d = freedomOf(single);
    expect(spendingOptions(single)).toEqual([]);
    expect(d.why).toMatch(/Wants are not where the gap is: leaving out every one would bring freedom only \d+ (yr|mo)/);
  });

  describe("the advisor", () => {
    const plan = household("sample");
    const d = freedomOf(plan);
    const combined = d.options.find((o) => o.id === "trim-stretch")!;
    const fails = metrics({ coreOnPlan: 0.5, needsHold: 0.4 });
    const list = (at: Record<string, DecisionMetrics>): Evaluated[] => d.options.map((o) => ({ option: o, metrics: at[o.id] ?? fails }));

    it("can suggest a spending option that meets both bars, and says what it costs in the household's own goals", () => {
      const advice = d.advise(list({ "trim-stretch": metrics() }), plan.objective);
      expect(combined.ruledOut).toBeUndefined();
      expect(advice.recommended).toBe("trim-stretch");
      expect(advice.reason).toContain("What it costs you in your goals: ");
      expect(advice.reason).toContain("Big trips from $25,000 a year to");
      expect(advice.reason).toContain("NC mountain retreat purchase from $650,000 to");
    });

    it("names the cost of the best compromise too when nothing meets both bars", () => {
      const advice = d.advise(list({ "trim-stretch": metrics({ needsHold: 0.7 }) }), plan.objective);
      expect(advice.recommended).toBeNull();
      expect(advice.shortfall!.compromise).toBe("trim-stretch");
      expect(advice.reason).toContain("The compromise costs you in your goals: NC mountain retreat purchase from");
    });

    it("says nothing of goals when the suggestion is not a spending option", () => {
      const advice = d.advise(list({ stretch: metrics() }), plan.objective);
      expect(advice.recommended).toBe("stretch");
      expect(advice.reason).not.toContain("costs you in your goals");
    });
  });
});
