import { describe, expect, it } from "vitest";
import { samplePlan } from "./plan";
import { clearUnsaved, readUnsaved, stashUnsaved } from "./unsaved";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe("unsaved plan copy", () => {
  it("comes back as the plan that was kept, with when", () => {
    const store = memory();
    const plan = { ...samplePlan(), synthetic: false };
    stashUnsaved(plan, 1234, store);
    const back = readUnsaved(store);
    expect(back?.time).toBe(1234);
    expect(back?.plan.savings.balance).toBe(plan.savings.balance);
  });

  it("is gone once cleared, and unreadable copies are dropped rather than offered", () => {
    const store = memory();
    stashUnsaved(samplePlan(), 1, store);
    clearUnsaved(store);
    expect(readUnsaved(store)).toBeNull();
    store.setItem("otium-unsaved-plan", "{not json");
    expect(readUnsaved(store)).toBeNull();
    expect(store.getItem("otium-unsaved-plan")).toBeNull();
  });
});
