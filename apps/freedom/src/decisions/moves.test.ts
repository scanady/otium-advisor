import { describe, expect, it } from "vitest";
import { project } from "@kumiren/engine";
import { planShortYear } from "../narrative";
import { applyDerived } from "../derive";
import { samplePlan } from "@kumiren/engine/plan";
import { market, metrics } from "./metrics.fixture";
import { decisionsFor } from "./registry";
import { effectOf, exploreMoves, gainOf, isGain, whatYouCanDo } from "./moves";

const today = new Date(2026, 11, 2);
const month = (year: number) => year * 12 + 3;
const item = (name: string) => ({ id: name, name, funded: 0 });

describe("what you can do now", () => {
  // No pay entered, so the only ceiling is three times what is saved now.
  const plan = { ...samplePlan(), people: samplePlan().people.map((x) => ({ ...x, workIncome: 0 })) };
  const date = decisionsFor(plan, today).find((d) => d.key === "freedom-date")!;
  const [keep, ...others] = [date.options.find((o) => o.current)!, ...date.options.filter((o) => o.apply && !o.current && !o.ruledOut)];
  const short = (year: number) => metrics({ worse: market({ needs: false, core: false, needsFrom: month(year), from: month(year) - 12, cuts: [item("Small trips")] }) });

  it("says what a move does in a worse market in plain words, with one event: the year the money runs out", () => {
    const base = short(2041);
    expect(effectOf(base, short(2047))).toBe("the money runs out in 2047, not 2041");
    expect(effectOf(base, metrics())).toBe("needs last to the end");
    const cutting = metrics({ worse: market({ cuts: [item("Small trips")], from: month(2040) }) });
    expect(effectOf(cutting, metrics({ worse: market({ cuts: [item("Small trips")], from: month(2046) }) }))).toBe("cuts start with Small trips in 2046, not 2040");
    expect(effectOf(cutting, metrics())).toBe("nothing is cut");
  });

  it("does not phrase a shift of a year or less as a gain, and exposes the size of a gain for a caller to weigh", () => {
    const base = short(2041);
    expect(effectOf(base, short(2042))).toBe("the money barely changes: out in 2042, not 2041");
    expect(effectOf(base, short(2041))).toBe("the money still runs out in 2041");
    const cutting = metrics({ worse: market({ cuts: [item("Small trips")], from: month(2040) }) });
    expect(effectOf(cutting, metrics({ worse: market({ cuts: [item("Small trips")], from: month(2041) }) }))).toBe("cuts still start with Small trips in 2041");
    expect(gainOf(base, short(2042))).toEqual({ years: 1, points: 0 });
    expect(isGain(gainOf(base, short(2042)))).toBe(false);
    expect(gainOf(base, short(2047)).years).toBe(6);
    expect(isGain(gainOf(base, short(2047)))).toBe(true);
    // Nothing falls short any more: unbounded years. A few points more of the core funded is a gain on its own.
    expect(gainOf(base, metrics()).years).toBe(Infinity);
    expect(isGain({ years: 0, points: 0.4 })).toBe(false);
    expect(isGain(gainOf(short(2041), metrics({ ...short(2041), coreOnPlan: 0.9 })))).toBe(false);
    expect(isGain(gainOf(metrics({ ...short(2041), coreOnPlan: 0.5 }), metrics({ ...short(2041), coreOnPlan: 0.9 })))).toBe(true);
  });

  it("names a goal left out after \"Leave out:\", whatever the goal is called", () => {
    const d = decisionsFor(plan, today).find((x) => x.key.startsWith("goal-priority:"))!;
    const id = d.key.slice("goal-priority:".length);
    const named = { ...plan, goals: plan.goals.map((g) => (g.id === id ? { ...g, name: "Replace a car" } : g)) };
    const priced = { [d.key]: Object.fromEntries(d.options.map((o) => [o.id, o.id === "skip" ? metrics() : short(2041)])) };
    expect(whatYouCanDo(named, priced, today)).toEqual([{ key: d.key, option: "skip", label: "Leave out: Replace a car", effect: "needs last to the end", onPlan: null, gain: { years: Infinity, points: 0 }, itemId: "goals" }]);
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
    expect(moves).toEqual([{ key: "freedom-date", option: best.id, label: best.label.replace(/, keep [A-Z][a-z]{2} \d{4}$/, ""), effect: "needs last to the end", onPlan: null, gain: { years: Infinity, points: 0 }, itemId: "freedom-date" }]);
    // Not priced yet: nothing to say.
    expect(whatYouCanDo(plan, null, today)).toEqual([]);
  });

  it("tells a plan that runs short in the year the page states, not in a worse market's", () => {
    // Little saved and little coming in: the steady path itself runs out.
    const poor = { ...plan, savings: { ...plan.savings, balance: 50_000, monthlyContribution: 100 }, objective: { ...plan.objective, maxMonthlySaving: 100_000 } };
    const stated = planShortYear(project(poor, { today, runs: 0, skipEarliest: true }));
    expect(stated).not.toBeNull();
    const opts = decisionsFor(poor, today).find((d) => d.key === "freedom-date")!.options;
    const now = opts.find((o) => o.current)!;
    const to = opts.find((o) => o.apply && !o.current && !o.ruledOut)!;
    const priced = { "freedom-date": { [now.id]: { ...short(2012), needsOnPlan: 0.4 }, [to.id]: metrics() } };
    const [move] = whatYouCanDo(poor, priced, today);
    expect(move.effect).toBe("needs last to the end");
    expect(move.onPlan).toContain(String(stated));
    expect(move.onPlan).not.toContain("2012");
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
    expect(picks.map(({ apply: _apply, facts: _facts, ...m }) => m)).toEqual(overview);
    expect(picks.every((m) => typeof m.apply === "function")).toBe(true);
    expect(picks[0].facts).toEqual({ freedom: metrics().freedom, core: metrics().coreOnPlan, needsHold: metrics().needsHold });
    // The freedom-date move stands for "work longer" and "save more"; tiny effects are left out.
    expect(more.map((l) => l.lever.id)).toEqual(["ss-70", "trim-wants"]);
    expect(exploreMoves(roomy, null, today, levers, 5).picks).toEqual([]);
  });
});

describe("spending less as a move", () => {
  // The sample with more saved and no wishes: cutting wants by 60% funds the core at the date they have.
  const base = samplePlan();
  const plan = applyDerived(base, { ...base, savings: { ...base.savings, balance: 2_300_000 }, goals: base.goals.filter((g) => g.priority !== "wish") }, today);
  const options = decisionsFor(plan, today).find((d) => d.key === "freedom-date")!.options;
  const keep = options.find((o) => o.current)!;
  const trim = options.find((o) => o.id === "trim-wants")!;
  const date = options.find((o) => o.id === "date")!;
  const short = (core: number) => metrics({ coreOnPlan: core, needsOnPlan: 1, worse: market({ core: false, cuts: [item("Big trips")], from: month(2040) }) });

  it("is among the moves for a plan whose core is short, though a worse market's first cut shows no difference", () => {
    expect(trim.label).toMatch(/^Trim wants by \d+%, keep /);
    // In a worse market it does what the plan does (same first cut, same year); on your plan it funds the core.
    const priced = { "freedom-date": { [keep.id]: short(0.73), [trim.id]: short(1), [date.id]: metrics() } };
    const moves = whatYouCanDo(plan, priced, today);
    expect(moves.map((m) => m.option)).toEqual([date.id, trim.id]);
    const spend = moves.find((m) => m.option === trim.id)!;
    expect(spend.label).toBe(trim.label.replace(/, keep [A-Z][a-z]{2} \d{4}$/, ""));
    expect(spend.label).not.toMatch(/keep/);
    expect(spend.itemId).toBe("freedom-date");
    expect(spend.gain.points).toBeCloseTo(27, 5);
    expect(isGain(spend.gain)).toBe(true);
    expect(spend.effect).toBe("cuts still start with Big trips in 2040; on your plan the core goes from 73% to 100% funded");
    // It stays among them in Explore, in the same order, and applying it funds the core.
    const { picks } = exploreMoves(plan, priced, today, [], 3);
    expect(picks.map((m) => m.option)).toEqual([date.id, trim.id]);
    const next = applyDerived(plan, picks[1].apply(plan), today);
    expect(project(next, { today, runs: 0, skipEarliest: true }).onPlan.coreCoverage).toBeGreaterThanOrEqual(1);
  });

  it("never takes the place of the best move when only one is asked for, and is left out when it gains nothing", () => {
    const priced = { "freedom-date": { [keep.id]: short(0.73), [trim.id]: short(1), [date.id]: metrics() } };
    expect(whatYouCanDo(plan, priced, today, 1).map((m) => m.option)).toEqual([date.id]);
    const flat = { "freedom-date": { [keep.id]: short(0.73), [trim.id]: short(0.73), [date.id]: metrics() } };
    expect(whatYouCanDo(plan, flat, today).map((m) => m.option)).toEqual([date.id]);
  });
});
