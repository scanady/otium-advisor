import { describe, expect, it } from "vitest";
import { checkFigures, compareReturn, listFigures, materiality } from "./figures";
import { isoDay } from "@kumiren/engine/days";
import { HOUSEHOLDS } from "./fixtures/households";
import type { Plan } from "@kumiren/engine/plan";

const today = new Date(2026, 11, 5);
const household = (id: string): Plan => HOUSEHOLDS.find((h) => h.id === id)!.plan(today);
const find = (plan: Plan, id: string, material?: Map<string, number>) => checkFigures(plan, today, material).find((c) => c.id === id);

/** The single household with its one benefit, pay and birth year set. */
const withBenefit = (amount: number, pay: number, birthYear = 1976, source?: Plan["sources"][string]): Plan => {
  const plan = household("single");
  const ss = plan.income.find((i) => i.kind === "social-security")!;
  return {
    ...plan,
    people: [{ ...plan.people[0], workIncome: pay, birthYear }],
    income: plan.income.map((i) => (i === ss ? { ...i, amount } : i)),
    sources: source ? { ...plan.sources, [`income:${ss.id}`]: source } : plan.sources,
  };
};
const ssKey = (plan: Plan) => `income:${plan.income.find((i) => i.kind === "social-security")!.id}`;

describe("Social Security against the statement", () => {
  it("fixes a benefit above the most anyone gets, a check below it", () => {
    expect(find(withBenefit(60_000, 95_000), "ss-max-0")?.severity).toBe("fix");
    expect(find(withBenefit(45_000, 95_000), "ss-max-0")).toBeUndefined();
  });

  it("checks a benefit that is too much of the pay entered, and names where to find it", () => {
    const c = find(withBenefit(30_000, 40_000), "ss-high-0");
    expect(c).toMatchObject({ severity: "check", kind: "social-security", verify: true });
    expect(c?.detail).toContain("75%");
    expect(c?.detail).toContain("ssa.gov, my Social Security");
    // Half of take-home is within what a benefit can be.
    expect(find(withBenefit(20_000, 40_000), "ss-high-0")).toBeUndefined();
    // With no pay entered there is nothing to compare it with.
    expect(find(withBenefit(30_000, 0), "ss-high-0")).toBeUndefined();
  });

  it("checks a zero benefit for someone earning within ten years of 62, and not for someone far off", () => {
    expect(find(withBenefit(0, 95_000, 1972), "ss-zero-0")?.severity).toBe("check");
    expect(find(withBenefit(0, 95_000, 1990), "ss-zero-0")).toBeUndefined();
    expect(find(withBenefit(0, 0, 1972), "ss-zero-0")).toBeUndefined();
  });

  it("checks a benefit last confirmed over two years ago, once, even where it moves the answer", () => {
    const old = withBenefit(36_000, 95_000, 1976, { kind: "statement", asOf: "2024-06-01" });
    expect(find(old, "ss-old-0")?.severity).toBe("check");
    const checks = checkFigures(old, today, new Map([[ssKey(old), 8]]));
    expect(checks.filter((c) => c.figure === ssKey(old))).toHaveLength(1);
    const recent = withBenefit(36_000, 95_000, 1976, { kind: "statement", asOf: "2025-06-01" });
    expect(find(recent, "ss-old-0")).toBeUndefined();
  });

  it("takes a figure checked against its statement as right", () => {
    const vouched = withBenefit(30_000, 40_000, 1976, { kind: "statement", asOf: isoDay(today) });
    expect(find(vouched, "ss-high-0")).toBeUndefined();
    // An estimate typed today is not a statement.
    expect(find(withBenefit(30_000, 40_000, 1976, { kind: "estimate", asOf: isoDay(today) }), "ss-high-0")).toBeDefined();
  });

  it("raises one row per person", () => {
    const plan = household("sample");
    const rows = checkFigures({ ...plan, people: plan.people.map((p) => ({ ...p, workIncome: 30_000 })) }, today).filter((c) => c.id.startsWith("ss-high"));
    expect(rows.map((c) => c.id)).toEqual(["ss-high-0", "ss-high-1"]);
  });
});

describe("last year's return against the plan", () => {
  const entered = (id: string, tax: number, income: number, extra: Partial<Plan> = {}): Plan => {
    const plan = household(id);
    return { ...plan, ...extra, tax: { ...plan.tax, lastYearTax: tax, lastYearIncome: income } };
  };

  it("asks for nothing and says nothing until both figures are given", () => {
    const plan = household("single");
    expect(listFigures(plan).some((f) => f.key === "return")).toBe(false);
    expect(find(plan, "return")).toBeUndefined();
    expect(find({ ...plan, tax: { ...plan.tax, lastYearTax: 20_000 } }, "return")).toBeUndefined();
    expect(compareReturn(entered("single", 20_000, 0), today)).toBeNull();
  });

  it("shows the two rates side by side, with no flag, when they can both be right", () => {
    const plan = entered("single", 20_000, 100_000);
    const cmp = compareReturn(plan, today)!;
    expect(cmp.paid).toBeCloseTo(0.2);
    expect(cmp.flag).toBeNull();
    const row = find(plan, "return")!;
    expect(row.severity).toBe("note");
    expect(row.detail).toContain("20% of your income");
    expect(row.detail).toContain("payroll taxes are in neither");
  });

  it("flags a freedom rate above last year's on a lower income", () => {
    // $2,000 on $300,000 is under 1%; the plan's first freedom years have lower income and pay far more.
    const plan = entered("single", 2_000, 300_000);
    const row = find(plan, "return")!;
    expect(row.severity).toBe("check");
    expect(row.detail).toContain("on a lower income");
    // Saying it matches the return (a statement) lowers it to a note.
    expect(find({ ...plan, sources: { ...plan.sources, return: { kind: "statement", asOf: isoDay(today) } } }, "return")?.severity).toBe("note");
    // It is no contradiction when freedom income is as high as last year's.
    expect(compareReturn(entered("single", 2_000, 100_000), today)?.flag).toBeNull();
  });

  it("flags a rate under 2% beside large pre-tax withdrawals, and not a worked-out one that is fine", () => {
    const plan = household("single");
    const low = { ...plan, assumptions: { ...plan.assumptions, withdrawalTaxAuto: false, withdrawalTax: 0.01 }, tax: { ...plan.tax, lastYearTax: 20_000, lastYearIncome: 100_000 } };
    expect(compareReturn(low, today)?.flag).toContain("Your own rate sends 1%");
    expect(compareReturn(entered("single", 20_000, 100_000), today)?.flag).toBeNull();
  });

  it("is a figure with a source but moves no answer", () => {
    const plan = entered("single", 20_000, 100_000);
    const fig = listFigures(plan).find((f) => f.key === "return")!;
    expect(fig.kind).toBe("tax");
    expect(materiality(plan, [fig], today).get("return")).toBe(0);
  });
});
