import { expect, it } from "vitest";
import { moveOldStorageKeys } from "./storageKeys";

function memory(entries: Record<string, string>): Storage {
  const m = new Map(Object.entries(entries));
  return { get length() { return m.size; }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

it("carries a half-finished check-in and other browser settings over from both earlier names, once", () => {
  const s = memory({ "haus-checkin-draft": '{"step":3}', "nexus-amount-period": "month", "haus-amount-period": "year", "otium-setup-step": "4", "haus-setup-step": "2" });
  moveOldStorageKeys(s);
  expect(s.getItem("otium-checkin-draft")).toBe('{"step":3}');
  // The more recent name wins over the older one.
  expect(s.getItem("otium-amount-period")).toBe("month");
  // A value already under the new name wins.
  expect(s.getItem("otium-setup-step")).toBe("4");
  expect(Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k) => !k?.startsWith("otium-"))).toEqual([]);
});
