import { describe, expect, it } from "vitest";
import { cacheKey, fingerprint } from "./jobCache";

describe("job cache key", () => {
  const day = new Date(2026, 11, 2, 9).getTime();
  it("is the same for the same plan, day and build, whatever the hour", () => {
    expect(cacheKey('{"a":1}', day, "b1")).toBe(cacheKey('{"a":1}', day + 8 * 3_600_000, "b1"));
  });
  it("changes with the plan, the day or the build, so a kept answer is never used for another", () => {
    const base = cacheKey('{"a":1}', day, "b1");
    expect(cacheKey('{"a":2}', day, "b1")).not.toBe(base);
    expect(cacheKey('{"a":1}', day + 86_400_000, "b1")).not.toBe(base);
    expect(cacheKey('{"a":1}', day, "b2")).not.toBe(base);
  });
  it("tells plans that differ by one character apart", () => {
    const plan = JSON.stringify({ balance: 1_400_000, notes: "x".repeat(5000) });
    expect(fingerprint(plan)).not.toBe(fingerprint(plan.replace("1400000", "1400001")));
  });
});
