import { describe, expect, it } from "vitest";
import { suggestedMaxSaving } from "../derive";
import { confirmedSaving, confirmSaving, samplePlan, unconfirmedSaving } from "@kumiren/engine/plan";
import { decisionsFor, recordDecision } from ".";
import { withMonthlySaving } from "./helpers";

const today = new Date(2026, 0, 15);

describe("a saving that is only agreed", () => {
  it("does not raise the ceiling it was agreed under, and typing the saving clears it", () => {
    const plan = samplePlan();
    const ceiling = suggestedMaxSaving(plan, today)!;
    const to = plan.savings.monthlyContribution + 1000;
    const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
    const o = { ...d.options[0], apply: (p: typeof plan) => withMonthlySaving(p, to) };
    const next = recordDecision(plan, d, o, { agreed: [true, true], note: "", advice: { recommended: null, reason: "" } as never, metrics: null }, today);
    expect(next.savings.monthlyContribution).toBeCloseTo(to);
    expect(unconfirmedSaving(next)).toBeCloseTo(1000);
    expect(suggestedMaxSaving(next, today)).toBe(ceiling);
    const said = confirmSaving(next);
    expect(confirmedSaving(said)).toBeCloseTo(to);
  });
});
