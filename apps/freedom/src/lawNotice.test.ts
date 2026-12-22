import { describe, expect, it } from "vitest";
import { lawNotice } from "./lawNotice";
import { samplePlan } from "@kumiren/engine/plan";
import { TAX_LAW } from "@kumiren/engine/tax";

const inYear = (y: number) => new Date(y, 5, 15);
const withState = (code: string) => {
  const plan = samplePlan();
  return { tax: { ...plan.tax, homes: [{ state: code, from: null }] } };
};

describe("which year's law the plan uses", () => {
  it("says which year while the rules cover the year it is, with sources", () => {
    const n = lawNotice(inYear(TAX_LAW.year));
    expect(n.stale).toBe(false);
    expect(n.federal.text).toBe(`Uses ${TAX_LAW.year} federal rules, held level in today's dollars.`);
    expect(n.federal.sources).toEqual(expect.arrayContaining(TAX_LAW.sources));
  });

  it("says the rules are out of date once the year is past them", () => {
    const n = lawNotice(inYear(TAX_LAW.year + 2));
    expect(n.stale).toBe(true);
    expect(n.federal.text).toBe(`These rules are from ${TAX_LAW.year}; this is ${TAX_LAW.year + 2}. Brackets and Medicare premiums have changed since: treat tax figures as approximate and update Kumiren.`);
  });

  it("dates a state's rules the same way, and gives a state without full rules no date", () => {
    expect(lawNotice(inYear(2026), withState("NC")).states[0]).toMatchObject({ stale: false, text: "North Carolina's rules are for 2026." });
    const later = lawNotice(inYear(2029), withState("NC")).states[0];
    expect(later.stale).toBe(true);
    expect(later.text).toContain("North Carolina's rules are from 2026; this is 2029.");
    expect(lawNotice(inYear(2040), withState("other")).states).toEqual([]);
  });
});
