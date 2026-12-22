import { describe, expect, it } from "vitest";
import { limitsFor } from "./limits.ts";

describe("yearly limits", () => {
  it("carries the SSA's 2027 maximum benefit at full retirement age", () => {
    // SSA 2027 COLA fact sheet: $4,188 a month, up from $4,152 in 2026.
    expect(limitsFor(2026).socialSecurityMaxAtFullAge).toBe(4_152);
    expect(limitsFor(2027)).toMatchObject({ socialSecurityMaxAtFullAge: 4_188, stale: false });
  });

  it("uses the latest known year, marked stale, for a year not in the table", () => {
    expect(limitsFor(2040)).toMatchObject({ year: 2027, deferral: 25_500, stale: true });
    expect(limitsFor(2026).stale).toBe(false);
  });
});
