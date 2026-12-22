import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { project } from "@kumiren/engine";
import { samplePlan } from "@kumiren/engine/plan";
import { DRAFT_KEY, loadDraft, markDone, readDraft } from "./draft";
import { CHECKIN_FINISH, checkinItems, recordCheckin } from "./items";

const today = new Date(2026, 11, 1);
let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

/** The sample plan with its last review `monthsAgo` months back. */
function planReviewed(monthsAgo: number) {
  const plan = samplePlan();
  const date = new Date(today.getFullYear(), today.getMonth() - monthsAgo, today.getDate()).toISOString();
  const last = plan.reviews.history.at(-1);
  const history = last ? [...plan.reviews.history.slice(0, -1), { ...last, date }] : [{ id: "r1", date, kind: "check-in" as const, changes: [], notes: "", snapshot: { ...project(plan, { today, runs: 0, skipEarliest: true }), balance: 0 } as never }];
  return { ...plan, setupDone: true, reviews: { ...plan.reviews, cadenceMonths: 6 as const, history } };
}

describe("checkinItems", () => {
  it("is empty when no check-in is due or in progress", () => {
    expect(checkinItems(planReviewed(1), today)).toEqual([]);
    expect(store.has(DRAFT_KEY)).toBe(false);
  });

  it("lists the items, finish last, when due, without writing anything", () => {
    const items = checkinItems(planReviewed(7), today);
    expect(items.map((i) => i.id)).toEqual(["checkin-since", "checkin-balances", "checkin-life", "checkin-spending", "checkin-goals", "checkin-assumptions", CHECKIN_FINISH]);
    expect(items.every((i) => i.why.length > 0 && !i.done)).toBe(true);
    expect(store.has(DRAFT_KEY)).toBe(false);
  });

  it("keeps listing items once started, even if no longer due, and remembers what's done", () => {
    const plan = planReviewed(7);
    markDone(plan, "checkin-life");
    const again = checkinItems(plan, today);
    expect(again.find((i) => i.id === "checkin-life")?.done).toBe(true);
    expect(again.filter((i) => i.done)).toHaveLength(1);
    expect(readDraft(plan)?.done).toEqual(["checkin-life"]);
  });

  it("starts empty for a stale or foreign draft", () => {
    const plan = planReviewed(1);
    store.set(DRAFT_KEY, JSON.stringify({ at: Date.now(), historyLength: 99, done: [], before: plan }));
    expect(checkinItems(plan, today)).toEqual([]);
  });

  it("finishing records the review with the changes and notes, and ends the check-in", () => {
    const plan = planReviewed(7);
    const draft = loadDraft(plan);
    const edited = { ...plan, savings: { ...plan.savings, monthlyContribution: plan.savings.monthlyContribution + 500 } };
    const out = recordCheckin(edited, { ...draft, life: { health: { on: true, note: "knee surgery" } }, notes: "talk to planner" }, today);
    const rec = out.reviews.history.at(-1)!;
    expect(out.reviews.history).toHaveLength(plan.reviews.history.length + 1);
    expect(rec.kind).toBe("check-in");
    expect(rec.changes.length).toBeGreaterThan(0);
    // What they said yes to is a line of changes, never inside their own note.
    expect(rec.changes).toContain("You said: health changed. knee surgery.");
    expect(rec.notes).toBe("talk to planner");
    expect(checkinItems(out, today)).toEqual([]);
  });
});
