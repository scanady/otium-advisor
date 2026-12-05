import { describe, expect, it } from "vitest";
import { samplePlan } from "../plan";
import { market, metrics } from "./metrics.fixture";
import { decisionsFor } from "./registry";
import { effectOf, exploreMoves, whatYouCanDo } from "./moves";

const today = new Date(2026, 11, 2);
const month = (year: number) => year * 12 + 3;
const item = (name: string) => ({ id: name, name, funded: 0 });

describe("what you can do now", () => {
  // No pay entered, so the only ceiling is three times what is saved now.
  const plan = { ...samplePlan(), people: samplePlan().people.map((x) => ({ ...x, workIncome: 0 })) };
  const date = decisionsFor(plan, today).find((d) => d.key === "freedom-date")!;
  const [keep, ...others] = [date.options.find((o) => o.current)!, ...date.options.filter((o) => o.apply && !o.current && !o.ruledOut)];
  const short = (year: number) => metrics({ worse: market({ needs: false, core: false, needsFrom: month(year), from: month(year) - 12, cuts: [item("Small trips")] }) });

  it("says what a move does in a worse market, in years", () => {
    const base = short(2041);
    expect(effectOf(base, short(2047))).toBe("needs short 2041 → 2047");
    expect(effectOf(base, metrics())).toBe("needs whole");
    const cutting = metrics({ worse: market({ cuts: [item("Small trips")], from: month(2040) }) });
    expect(effectOf(cutting, metrics({ worse: market({ cuts: [item("Small trips")], from: month(2046) }) }))).toBe("Small trips cut 2040 → 2046");
    expect(effectOf(cutting, metrics())).toBe("nothing cut");
  });

  it("names a goal left out after \"Leave out:\", whatever the goal is called", () => {
    const d = decisionsFor(plan, today).find((x) => x.key.startsWith("goal-priority:"))!;
    const id = d.key.slice("goal-priority:".length);
    const named = { ...plan, goals: plan.goals.map((g) => (g.id === id ? { ...g, name: "Replace a car" } : g)) };
    const priced = { [d.key]: Object.fromEntries(d.options.map((o) => [o.id, o.id === "skip" ? metrics() : short(2041)])) };
    expect(whatYouCanDo(named, priced, today)).toEqual([{ key: d.key, option: "skip", label: "Leave out: Replace a car", effect: "needs whole", itemId: "goals" }]);
  });

  it("offers no saving beyond reach: the limit the household set, else three times what is saved now", () => {
    const saving = date.options.find((o) => o.id === "saving")!;
    const to = saving.apply!(plan).savings.monthlyContribution;
    expect(to).toBeGreaterThan(plan.savings.monthlyContribution * 3);
    const priced = { "freedom-date": { [keep.id]: short(2041), saving: metrics() } };
    const ids = (p: typeof plan) => whatYouCanDo(p, priced, today).map((m) => m.option);
    expect(ids(plan)).not.toContain("saving");
    // A limit the household set is the ceiling, above or below.
    expect(ids({ ...plan, objective: { ...plan.objective, maxMonthlySaving: to + 1_000 } })).toContain("saving");
    expect(ids({ ...plan, objective: { ...plan.objective, maxMonthlySaving: to - 1_000 } })).not.toContain("saving");
  });

  it("lists the priced moves that help in a worse market, best first, one per decision, and never one that only shifts a month", () => {
    const [better, best, same] = others;
    const priced = { "freedom-date": { [keep.id]: short(2041), [better.id]: short(2044), [best.id]: metrics(), [same.id]: metrics({ worse: market({ needs: false, core: false, needsFrom: month(2041) + 5, from: month(2040) }) }) } };
    const roomy = { ...plan, objective: { ...plan.objective, maxMonthlySaving: 100_000 } };
    const moves = whatYouCanDo(roomy, priced, today);
    expect(moves).toEqual([{ key: "freedom-date", option: best.id, label: best.label.replace(/, keep [A-Z][a-z]{2} \d{4}$/, ""), effect: "needs whole", itemId: "freedom-date" }]);
    // Not priced yet: nothing to say.
    expect(whatYouCanDo(plan, null, today)).toEqual([]);
  });

  it("lists in Explore the same moves in the same order as Overview, then the levers no decision stands for", () => {
    const [better, best] = others;
    const priced = { "freedom-date": { [keep.id]: short(2041), [better.id]: short(2044), [best.id]: metrics() } };
    const roomy = { ...plan, objective: { ...plan.objective, maxMonthlySaving: 100_000 } };
    const lever = (id: string, dFunded: number) => ({ lever: { id, label: id, detail: "", advisor: "you" as const, apply: (p: typeof plan) => p }, metrics: {} as never, dFunded, dRequiredMonthly: null, dEarliest: null });
    const levers = [lever("work-longer", 9), lever("save-more", 8), lever("ss-70", 4), lever("lower-fees", 0.1), lever("trim-wants", 2)];
    const { picks, more } = exploreMoves(roomy, priced, today, levers, 5);
    const overview = whatYouCanDo(roomy, priced, today, 5);
    expect(overview.length).toBeGreaterThan(0);
    expect(picks.map(({ apply: _apply, ...m }) => m)).toEqual(overview);
    expect(picks.every((m) => typeof m.apply === "function")).toBe(true);
    // The freedom-date move stands for "work longer" and "save more"; tiny effects are left out.
    expect(more.map((l) => l.lever.id)).toEqual(["ss-70", "trim-wants"]);
    expect(exploreMoves(roomy, null, today, levers, 5).picks).toEqual([]);
  });
});
