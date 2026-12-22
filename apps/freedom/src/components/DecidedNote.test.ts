import { describe, expect, it } from "vitest";
import { samplePlan } from "@kumiren/engine/plan";
import { decidedNoteText } from "./DecidedNote";

describe("decidedNoteText", () => {
  const plan = samplePlan();
  const record = { id: "r", key: "mix", date: "2026-06-01", question: "q", choice: "c", choiceLabel: "C", recommended: "c", reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: "", actions: [] };

  it("is silent until the decision has been made", () => {
    expect(decidedNoteText({ ...plan, decisions: [] }, "mix")).toBeNull();
    expect(decidedNoteText({ ...plan, decisions: [record] }, "guardrail")).toBeNull();
  });

  it("names the decision, who made it and when", () => {
    const text = decidedNoteText({ ...plan, decisions: [record] }, "mix")!;
    expect(text).toMatch(/^You both decided the stock mix on /);
    expect(text).toContain("Jun 1, 2026");
    expect(decidedNoteText({ ...plan, decisions: [{ ...record, agreed: [true] }] }, "mix")).toMatch(/^You decided/);
  });
});
