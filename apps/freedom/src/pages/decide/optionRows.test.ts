import { describe, expect, it } from "vitest";
import type { Advice, Evaluated } from "../../decisions/types";
import { market, metrics } from "../../decisions/metrics.fixture";
import type { DecisionMetrics } from "@kumiren/engine/plan";
import { defaultPick, layoutOptions, SHOWN_OPTIONS } from "./optionRows";

const obj = { needsHold: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };
const short = (o: Partial<DecisionMetrics> = {}) => metrics({ coreOnPlan: 0.6, needsHold: 0.5, worse: market({ core: false }), ...o });
const ev = (id: string, m: DecisionMetrics, extra: object = {}): Evaluated => ({ option: { id, label: id, detail: "", ...extra }, metrics: m });
const advice = (shortfall: Advice["shortfall"], recommended: string | null = null): Advice => ({ recommended, reason: "", flip: null, shortfall });

describe("the options as listed when nothing meets both bars", () => {
  const pool = [ev("keep", short(), { current: true }), ev("a", short()), ev("b", short()), ev("c", short()), ev("best", short({ coreOnPlan: 0.8 })), ev("meets", metrics(), { reaches: true })];
  const shortfall = { core: 0.6, needs: 0.5, bar: 0.85, reaches: ["meets"], compromise: "best" };

  it("picks the best compromise rather than the plan as it stands", () => {
    const keep = pool[0].option;
    expect(defaultPick(advice(shortfall), keep, true)).toBe("best");
    expect(defaultPick(advice(undefined, "a"), keep, true)).toBe("a");
    expect(defaultPick(advice(undefined), keep, true)).toBe("keep");
    expect(defaultPick(advice(undefined), keep, false)).toBeNull();
  });

  it("always shows what meets the bars, the compromise (first among what falls short), the plan as it stands and the one picked", () => {
    const { groups, hidden } = layoutOptions({ pool, advice: advice(shortfall), objective: obj, picked: "best", expanded: false });
    expect(groups.map((g) => g.title)).toEqual(["What would meet both bars", "What falls short"]);
    expect(groups[0].rows.map((e) => e.option.id)).toEqual(["meets"]);
    expect(groups[1].rows.map((e) => e.option.id)).toEqual(["best", "keep"]);
    expect(hidden).toBe(pool.length - 3);
    // Picking something else keeps it in view too, and the count is of what is really out of sight.
    const other = layoutOptions({ pool, advice: advice(shortfall), objective: obj, picked: "c", expanded: false });
    expect(other.groups.flatMap((g) => g.rows).map((e) => e.option.id).sort()).toEqual(["best", "c", "keep", "meets"]);
    expect(other.hidden).toBe(pool.length - 4);
  });

  it("puts what is out of reach last and says so, when nothing within reach meets the bars", () => {
    const beyond = pool.map((e) => (e.option.id === "meets" ? { ...e, option: { ...e.option, ruledOut: "More than all the pay entered." } } : e));
    const { groups } = layoutOptions({ pool: beyond, advice: advice(shortfall), objective: obj, picked: "best", expanded: false });
    expect(groups.map((g) => g.rows.map((e) => e.option.id))).toEqual([["best", "keep"], ["meets"]]);
    expect(groups[1].title).toContain("out of reach");
  });

  it("never renders a heading with no rows, and lists everything once expanded", () => {
    const noneMeet = pool.slice(0, 5);
    const { groups } = layoutOptions({ pool: noneMeet, advice: advice({ ...shortfall, reaches: ["gone"] }), objective: obj, picked: "best", expanded: false });
    expect(groups.every((g) => g.rows.length > 0)).toBe(true);
    const all = layoutOptions({ pool, advice: advice(shortfall), objective: obj, picked: "best", expanded: true });
    expect(all.groups.flatMap((g) => g.rows)).toHaveLength(pool.length);
    expect(all.hidden).toBe(pool.length - 3);
    expect(SHOWN_OPTIONS).toBe(3);
  });
});

describe("spending less stays in sight", () => {
  it("lists one spending option beside the first three even when it ranks last", () => {
    const pool = [ev("keep", short(), { current: true }), ev("a", short()), ev("b", short()), ev("c", short()), ev("trim", short(), { lever: "spending" }), ev("trim-2", short(), { lever: "spending" })];
    const { groups, hidden } = layoutOptions({ pool, advice: advice(undefined, "a"), objective: obj, picked: "a", expanded: false });
    const ids = groups.flatMap((g) => g.rows.map((r) => r.option.id));
    expect(ids).toContain("trim");
    expect(ids).not.toContain("trim-2");
    expect(hidden).toBe(pool.length - ids.length);
  });
});
