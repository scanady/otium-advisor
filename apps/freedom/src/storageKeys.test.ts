import { expect, it } from "vitest";
import { moveOldStorageKeys } from "./storageKeys";

function memory(entries: Record<string, string>): Storage {
  const m = new Map(Object.entries(entries));
  return { get length() { return m.size; }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

it("keeps drafts and recovery data without replacing newer preferences", () => {
  const s = memory({
    "otium-draft-overview-plan-it": "draft",
    "otium-unsaved-plan": "recovery",
    "otium-theme": "dark",
    "kumiren-theme": "light",
    "otium-checkin-draft": "recent",
    "nexus-checkin-draft": "older",
  });
  moveOldStorageKeys(s);
  expect(s.getItem("kumiren-draft-overview-plan-it")).toBe("draft");
  expect(s.getItem("kumiren-unsaved-plan")).toBe("recovery");
  expect(s.getItem("kumiren-theme")).toBe("light");
  expect(s.getItem("kumiren-checkin-draft")).toBe("recent");
  expect(s.length).toBe(4);
});

it("carries a half-finished check-in and other browser settings over from older versions, once", () => {
  const s = memory({ "haus-checkin-draft": '{"step":3}', "nexus-amount-period": "month", "haus-amount-period": "year", "kumiren-setup-step": "4", "haus-setup-step": "2" });
  moveOldStorageKeys(s);
  expect(s.getItem("kumiren-checkin-draft")).toBe('{"step":3}');
  // The more recent name wins over the older one.
  expect(s.getItem("kumiren-amount-period")).toBe("month");
  // A value already under the new name wins.
  expect(s.getItem("kumiren-setup-step")).toBe("4");
  expect(Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k) => !k?.startsWith("kumiren-"))).toEqual([]);
});
