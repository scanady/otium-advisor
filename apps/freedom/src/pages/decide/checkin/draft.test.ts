import { afterEach, describe, expect, it, vi } from "vitest";
import { project } from "@kumiren/engine";
import { samplePlan } from "@kumiren/engine/plan";
import { DRAFT_KEY, loadDraft } from "./draft";

afterEach(() => vi.unstubAllGlobals());

describe("loadDraft", () => {
  it("brings a snapshot saved before newer plan fields up to the current shape", () => {
    const plan = samplePlan();
    // As an older version wrote it: no per-kind cost growth.
    const { costGrowth: _gone, ...assumptions } = plan.assumptions;
    const old = { ...plan, assumptions };
    const store = new Map([
      [DRAFT_KEY, JSON.stringify({ at: Date.now(), historyLength: plan.reviews.history.length, done: ["checkin-life"], before: old, life: {}, notes: "", sameOk: false })],
    ]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: () => {}, removeItem: () => {} });
    const d = loadDraft(plan);
    expect(d.done).toEqual(["checkin-life"]);
    expect(d.before.assumptions.costGrowth).toBeDefined();
    expect(Number.isFinite(project(d.before, { today: new Date(2026, 11, 1), runs: 0, skipEarliest: true }).fundedRatio)).toBe(true);
  });
});
