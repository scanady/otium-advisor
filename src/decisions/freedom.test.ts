import { describe, expect, it } from "vitest";
import { syncTotals } from "../accounts";
import { applyDerived } from "../derive";
import { project, shiftRetirement } from "../engine";
import { listFigures } from "../figures";
import { chancePercent, estimate, savingNeeded } from "../format";
import { blankPlan, samplePlan, type DecisionMetrics, type Plan } from "../plan";
import { advisorView, decisionMetrics, decisionsFor, priceWithReach, recordDecision, type DecisionView } from ".";
import { meetsBars } from "./answer";
import { market, metrics } from "./metrics.fixture";
import { buildContext } from "./context";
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
  const { priced, reach } = priceWithReach(plan, today);
  const freedom = advisorView(plan, priced, null, today, reach).items.find((i) => i.decision.key === "freedom-date")!;
  return { priced, reach, freedom };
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
    const { priced, reach } = priceWithReach(plan, today);
    const freedom = advisorView(plan, priced, null, today, reach).items.find((i) => i.decision.key === "freedom-date")!;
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
    const freedom = decisionsIn(buildContext(plan, today, { shift: null, saving: null, trim })).find((d) => d.key === "freedom-date")!;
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
