import { describe, expect, it } from "vitest";
import { blankPlan, samplePlan, type Plan } from "@kumiren/engine/plan";
import { clearOwnUnsaved, clearUnsaved, mergeChanges, offerUnsaved, readUnsaved, stashUnsaved, type Based } from "./unsaved";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

const base = (): Plan => ({ ...samplePlan(), synthetic: false });
const based = (plan: Plan, revision: string | null = '"v1"'): Based => ({ plan, revision });
const withSavings = (p: Plan, balance: number, monthlyContribution = p.savings.monthlyContribution): Plan => ({ ...p, savings: { ...p.savings, balance, monthlyContribution } });

describe("unsaved plan copy", () => {
  it("comes back as the plan that was kept, with when and the file it was made from", () => {
    const store = memory();
    const plan = base();
    stashUnsaved(plan, based(plan, '"v7"'), 1234, store);
    const back = readUnsaved(store);
    expect(back?.time).toBe(1234);
    expect(back?.plan.savings.balance).toBe(plan.savings.balance);
    expect(back?.base?.revision).toBe('"v7"');
    expect(back?.base?.plan.savings.balance).toBe(plan.savings.balance);
  });

  it("is gone once cleared, and unreadable copies are dropped rather than offered", () => {
    const store = memory();
    stashUnsaved(samplePlan(), based(samplePlan()), 1, store);
    clearUnsaved(store);
    expect(readUnsaved(store)).toBeNull();
    store.setItem("kumiren-unsaved-plan", "{not json");
    expect(readUnsaved(store)).toBeNull();
    expect(store.getItem("kumiren-unsaved-plan")).toBeNull();
  });

  it("is only removed by the page that wrote it when that page saves", () => {
    const store = memory();
    stashUnsaved(base(), based(base()), 1, store);
    clearOwnUnsaved(store);
    expect(readUnsaved(store)).toBeNull();
    // Written by another window (a different page identity): this page saving doesn't clear it.
    store.setItem("kumiren-unsaved-plan", JSON.stringify({ time: 1, plan: base(), base: based(base()), by: "another-window" }));
    clearOwnUnsaved(store);
    expect(readUnsaved(store)).not.toBeNull();
  });
});

describe("offering a copy that couldn't be saved", () => {
  it("puts it back whole only while the file is still the one it was made from", () => {
    const start = base();
    const typed = withSavings(start, start.savings.balance, 9_000);
    const offer = offerUnsaved({ plan: typed, time: 5, base: based(start) }, start, '"v1"');
    expect(offer).toMatchObject({ kind: "restore", plan: typed });
  });

  it("never puts back a copy whole when the file has been saved since, or its revision is unknown", () => {
    const start = base();
    const saved = withSavings(start, 1_450_000);
    const typed = withSavings(start, start.savings.balance, 9_000);
    expect(offerUnsaved({ plan: typed, time: 5, base: based(start) }, saved, '"v2"').kind).toBe("older");
    expect(offerUnsaved({ plan: typed, time: 5, base: based(start, null) }, start, null).kind).toBe("older");
    expect(offerUnsaved({ plan: typed, time: 5, base: null }, saved, '"v2"').kind).toBe("unsure");
  });

  it("puts the whole copy back when no saved plan exists, or the one on disk is the untouched sample or empty", () => {
    const start = base();
    const typed = withSavings(start, start.savings.balance, 9_000);
    // The file is gone: the page opened the sample, the file has no revision, the copy is of a plan that had one.
    const gone = offerUnsaved({ plan: typed, time: 5, base: based(start, '"v1"') }, samplePlan(), null);
    expect(gone).toMatchObject({ kind: "whole", plan: typed });
    // Also without the record of what the copy was made from.
    expect(offerUnsaved({ plan: typed, time: 5, base: null }, samplePlan(), null).kind).toBe("whole");
    // The file was reset to an empty plan.
    expect(offerUnsaved({ plan: typed, time: 5, base: based(start, '"v1"') }, blankPlan(new Date(2026, 5, 1)), '"v9"').kind).toBe("whole");
  });

  it("never offers the whole copy over a saved plan that has figures in it, or a copy that is itself empty", () => {
    const start = base();
    const saved = withSavings(start, 1_450_000);
    expect(offerUnsaved({ plan: start, time: 5, base: based(start, '"v1"') }, saved, '"v2"').kind).toBe("older");
    expect(offerUnsaved({ plan: blankPlan(new Date(2026, 5, 1)), time: 5, base: based(start, '"v1"') }, samplePlan(), null).kind).toBe("older");
  });

  it("a stale copy never reverts the fields it didn't change", () => {
    const start = base(); // what both windows opened: invested 1,400,000
    const saved = withSavings(start, 1_450_000); // the other window saved newer work
    const typed = withSavings(start, 1_400_000, 9_000); // this window only changed the monthly saving
    const offer = offerUnsaved({ plan: typed, time: 5, base: based(start) }, saved, '"v2"');
    if (offer.kind !== "older") throw new Error("expected an older copy");
    const result = offer.apply(saved);
    expect(result.savings.balance).toBe(1_450_000);
    expect(result.savings.monthlyContribution).toBe(9_000);
    // The words say only what applying changes in the saved plan.
    expect(offer.changes.length).toBeGreaterThan(0);
    expect(offer.changes.join(" ")).not.toContain("1,400,000");
  });

  it("offers nothing to apply when everything in the copy is already saved", () => {
    const start = base();
    const saved = withSavings(start, 1_450_000);
    const typed = withSavings(start, 1_400_000);
    const offer = offerUnsaved({ plan: typed, time: 5, base: based(start) }, saved, '"v2"');
    expect(offer).toMatchObject({ kind: "older", changes: [] });
  });
});

describe("applying what a stale copy changed", () => {
  it("keeps the saved plan's changes to the same list and adds, removes and edits by id", () => {
    const start = base();
    const [living, tampa, , , big] = start.goals;
    // The other window raised Big trips.
    const saved: Plan = { ...start, goals: start.goals.map((g) => (g.id === big.id ? { ...g, amount: 15_000 } : g)) };
    // This window renamed Everyday living, removed the Tampa goal and added one.
    const added = { ...living, id: "g-new", name: "A new goal" };
    const typed: Plan = {
      ...start,
      goals: [...start.goals.filter((g) => g.id !== tampa.id).map((g) => (g.id === living.id ? { ...g, name: "Living" } : g)), added],
    };
    const result = mergeChanges(start, typed, saved);
    expect(result.goals.find((g) => g.id === big.id)?.amount).toBe(15_000);
    expect(result.goals.find((g) => g.id === living.id)?.name).toBe("Living");
    expect(result.goals.some((g) => g.id === tampa.id)).toBe(false);
    expect(result.goals.at(-1)?.id).toBe("g-new");
    expect(result.goals).toHaveLength(start.goals.length);
  });

  it("where both changed the same value, the saved one stands", () => {
    const start = base();
    const result = mergeChanges(start, withSavings(start, 1_300_000), withSavings(start, 1_450_000));
    expect(result.savings.balance).toBe(1_450_000);
  });
});
