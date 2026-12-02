import { describe, expect, it } from "vitest";
import { applyDerived } from "../derive";
import { project } from "../engine";
import { listFigures } from "../figures";
import { money } from "../format";
import { samplePlan, type Plan } from "../plan";
import { decisionsFor, recordDecision } from ".";

const today = new Date(2026, 11, 1);

/** The sample with a different balance: the saving that funds everything moves a little as saving moves, differently for each. */
const withBalance = (balance: number) => (): Plan => {
  const p = samplePlan();
  return { ...p, savings: { ...p.savings, balance } };
};

describe.each([
  ["the sample", samplePlan],
  ["a smaller balance", withBalance(900_000)],
  ["a balance a little different", withBalance(1_234_567)],
  ["a larger balance", withBalance(2_100_000)],
])("decisions that apply an amount, on %s", (_, make) => {
  const plan = make();  const decisions = decisionsFor(plan, today);
  const advice = { recommended: null, reason: "", flip: null };
  const take = (key: string, option: string) => {
    const d = decisions.find((x) => x.key === key)!;
    const o = d.options.find((x) => x.id === option)!;
    return { d, o, next: applyDerived(plan, recordDecision(plan, d, o, { agreed: [true, true], note: "", advice, metrics: null }, today), today) };
  };

  it("saving what the freedom option says leaves nothing short, and the label states exactly what it sets", () => {
    const { o, next } = take("freedom-date", "saving");
    expect(project(plan, { today, runs: 0 }).gap).toBeGreaterThan(0);
    const after = project(next, { today, runs: 0 });
    expect(after.gap).toBeLessThanOrEqual(0);
    expect(after.requiredMonthly ?? 0).toBeLessThanOrEqual(next.savings.monthlyContribution);
    expect(o.label).toContain(money(next.savings.monthlyContribution));
  });

  it("names the cover it enters exactly, rounded up", () => {
    const d = decisions.find((x) => x.key.startsWith("life-cover:"))!;
    const o = d.options.find((x) => x.id === "term")!;
    const added = o.apply!(plan).policies.at(-1)!;
    expect(added.benefit % 10_000).toBe(0);
    expect(o.label).toContain(money(added.benefit));
  });

  it("a figure a decision adds is recorded as set today, not left to be checked", () => {
    const d = decisions.find((x) => x.key.startsWith("life-cover:"))!;
    const { next } = take(d.key, "term");
    const added = listFigures(next).filter((f) => f.kind === "policy" && !listFigures(plan).some((g) => g.key === f.key));
    expect(added.length).toBe(1);
    expect(next.sources[added[0].key]).toEqual({ kind: "estimate", asOf: "2026-12-01" });
  });
});
