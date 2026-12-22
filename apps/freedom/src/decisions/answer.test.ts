import { describe, expect, it } from "vitest";
import { samplePlan } from "@kumiren/engine/plan";
import { betterCell, cutsText, leaveClause, listNames, marketChange, needsCell, needsHeld, planCell, worseCell, worseGap } from "./answer";
import { buildContext } from "./context";
import { market, metrics } from "./metrics.fixture";
import { stampBasis, statusOf } from "./status";
import { decisionsFor } from "./registry";
import type { Evaluated } from "./types";

const today = new Date(2026, 10, 30);
const item = (name: string, funded = 0) => ({ id: name, name, funded });
const obj = { needsHold: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };

describe("the price columns, in goals", () => {
  it("says core ✓ when the core is funded and names the first cuts when it isn't", () => {
    expect(planCell(metrics({ wishesOnPlan: 0.4 }))).toMatchObject({ text: "core ✓", sub: "wishes 40% funded", tone: "good" });
    expect(planCell(metrics({ coreOnPlan: 0.9, planCuts: [item("Small trips"), item("Car"), item("Gifts")] }))).toMatchObject({ text: "cuts Small trips, Car and 1 more", sub: "core 90% funded", tone: "short" });
  });

  it("says needs aren't funded rather than naming goals nothing reaches", () => {
    expect(planCell(metrics({ coreOnPlan: 0.03, needsOnPlan: 0.4, planCuts: [item("Small trips")] }))).toMatchObject({ text: "needs not funded", sub: "core 3% funded", tone: "short" });
  });

  it("names what a worse market cuts by goal, and what you leave by its amount", () => {
    const leave = { amount: 1_400_000, planned: 2_000_000 };
    const cell = worseCell(metrics({ worse: market({ core: false, cuts: [item("Small trips"), { id: "@leave", name: "What you leave", funded: 0.7 }], leave }) }), obj);
    expect(cell).toMatchObject({ text: "cuts Small trips", sub: "leave $1.40M of the $2.00M you aim to leave", tone: "short" });
    expect(worseCell(metrics({ worse: market({ cuts: [item("Big trips")] }) }), obj)).toMatchObject({ text: "core ✓", sub: "cuts Big trips", tone: "good" });
  });

  it("says what you'd leave only against the aim, and only when it differs", () => {
    const aim = 2_000_000;
    const at = (amount: number) => market({ leave: { amount, planned: aim } });
    expect(leaveClause(at(1_400_000))).toBe("leave $1.40M of the $2.00M you aim to leave");
    expect(leaveClause(at(2_100_000))).toBeNull();
    expect(leaveClause(at(2_100_000), at(1_400_000))).toBe("leave the full $2.00M");
    expect(leaveClause(at(1_390_000), at(1_400_000))).toBeNull();
    expect(leaveClause(market())).toBeNull();
    expect(cutsText(market({ cuts: [item("Small trips")], leave: { amount: 1_400_000, planned: aim } }))).toBe("cuts Small trips; leave $1.40M of the $2.00M you aim to leave");
  });

  it("calls needs missed in the worse market a miss only when the household asked for more than the markets give", () => {
    const missed = market({ needs: false, core: false });
    expect(worseCell(metrics({ needsHold: 0.87, worse: missed }), obj).tone).toBe("plain");
    expect(worseCell(metrics({ needsHold: 0.8, worse: missed }), obj).tone).toBe("short");
  });

  it("lists what a better market adds, and what a market changes against another", () => {
    expect(betterCell(metrics({ better: market({ adds: [item("Big trips", 1), item("Second home", 1)] }) })).text).toBe("+ Big trips and Second home");
    expect(betterCell(metrics()).text).toBe("nothing more");
    const from = market({ cuts: [item("Small trips")] });
    const to = market({ cuts: [item("Car")] });
    expect(marketChange(from, to, "worse")).toEqual([{ text: "also cuts Car", good: false }, { text: "no longer cuts Small trips", good: true }]);
    expect(worseGap(market({ leave: { amount: 1_500_000, planned: 2_000_000 } }), market({ cuts: [item("Small trips")], leave: { amount: 1_300_000, planned: 2_000_000 } }))).toBe("keeps Small trips and $200,000 more of what you leave");
    expect(worseGap(market({ leave: { amount: 1_500_000, planned: 2_000_000 } }), market({ leave: { amount: 1_300_000, planned: 2_000_000 } }))).toBe("keeps $200,000 more of what you leave");
    expect(worseGap(market({ leave: { amount: 1_300_000, planned: 2_000_000 } }), market({ leave: { amount: 1_500_000, planned: 2_000_000 } }))).toBeNull();
    expect(worseGap(market(), market())).toBeNull();
    expect(listNames([item("A"), item("B"), item("C"), item("D")])).toBe("A, B and 2 more");
  });
});

describe("a decision recorded under the old rule", () => {
  const plan = samplePlan();
  const ctx = buildContext(plan, today);
  const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
  const priced = (id: string, m: ReturnType<typeof metrics>): Evaluated => ({ option: d.options.find((o) => o.id === id)!, metrics: m });
  // "later" meets both bars and "keep" doesn't: the advisor now chooses "later".
  const evaluated = [priced("keep", metrics({ coreOnPlan: 0.8, needsHold: 0.7 })), priced("later", metrics())];
  const advice = { recommended: "later", reason: "", flip: null };
  const recorded = (basis: string) => ({ ...plan, decisions: [{ id: "r", key: "freedom-date", date: "2026-06-01", question: "q", choice: "keep", choiceLabel: "Keep", recommended: "keep", reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis, actions: [] }] });
  const status = (basis: string) => statusOf({ ...ctx, plan: recorded(basis) }, d, [d], [], advice, evaluated);

  it("is worth another look when the advisor, on the two bars, would now choose differently, and says why it came back", () => {
    const old = status(stampBasis(d, ctx).replace(/^v\d+:/, "v1:"));
    expect(old.revisit).toEqual([expect.stringContaining('would now choose "One year later')]);
    expect(old.revisit[0]).toContain("on the new answer");
    expect(status(stampBasis(d, ctx)).revisit[0]).not.toContain("on the new answer");
  });
});

describe("the needs column is the bar itself", () => {

  it("says the share of market runs in which needs last, against the household's bar", () => {
    expect(needsCell(metrics({ needsHold: 0.93 }), obj)).toMatchObject({ text: "✓ 93% of runs", tone: "good" });
    expect(needsCell(metrics({ needsHold: 0.2 }), obj)).toMatchObject({ text: "✗ 20% of runs", tone: "plain" });
  });

  it("gives the same verdict as the bar whatever the one worse market did, so it never contradicts the heading", () => {
    // Needs missed in the single worse run, yet they last in 93% of runs: the bar is met.
    const meets = metrics({ needsHold: 0.93, worse: market({ needs: false, core: false }) });
    expect(needsCell(meets, obj).text.startsWith("✓")).toBe(needsHeld(meets, obj));
    expect(needsCell(meets, obj).text.startsWith("✓")).toBe(true);
    const misses = metrics({ needsHold: 0.5, worse: market() });
    expect(needsCell(misses, obj).text.startsWith("✓")).toBe(needsHeld(misses, obj));
  });
});
