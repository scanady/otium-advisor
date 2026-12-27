import { describe, expect, it } from "vitest";
import { normalizePlan, samplePlan, unconfirmedSaving, type Account, type ActionItem, type DecisionRecord, type Plan } from "@kumiren/engine/plan";
import { HOUSEHOLDS } from "../fixtures/households";
import { decisionsFor, recordDecision, stepsOf, undoDecision } from ".";
import { confirmStep, isLate, kindOf, setStep, type Step } from "@kumiren/engine/decisionSteps";

const TODAY = new Date(2026, 11, 26, 12);
const DAY = "2026-12-26";
const plan = (more: Partial<Plan> = {}): Plan => ({ ...samplePlan(), synthetic: false, setupDone: true, ...more });
const action = (id: string, text: string, more: Partial<ActionItem> = {}): ActionItem => ({ id, text, who: "you", due: null, done: null, ...more });
const decided = (key: string, actions: ActionItem[], more: Record<string, unknown> = {}) => ({ id: `r-${key}`, key, date: "2026-12-01T12:00:00.000Z", question: "Q", choice: "x", choiceLabel: "X", recommended: null, reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: "", actions, applied: { changes: ["It changed"], revert: [] }, ...more }) as unknown as DecisionRecord;
const withSteps = (p: Plan, key: string, ...actions: ActionItem[]): Plan => ({ ...p, decisions: [...p.decisions, decided(key, actions)] });
const step = (p: Plan, id = "a", today = TODAY): Step => stepsOf(p, today).find((x) => x.id === id)!;

describe("steps to carry out what was decided", () => {
  it("knows how to do, date and prove every step the advisor can write", () => {
    const seen = new Set<string>();
    for (const h of HOUSEHOLDS) {
      const p = h.plan(TODAY);
      for (const d of decisionsFor(p, TODAY)) for (const o of d.options) {
        if (!o.actions?.length) continue;
        for (const a of o.actions) {
          expect(kindOf(a.text), a.text).toBeDefined();
          seen.add(kindOf(a.text)!.id);
        }
        const after = recordDecision(p, d, o, { agreed: [true, true], note: "", advice: { recommended: null, reason: "", flip: null }, metrics: null }, TODAY);
        for (const s of stepsOf(after, TODAY).filter((x) => x.record.key === d.key)) {
          expect(s.due, s.text).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          if (h.id !== "long-names") expect(s.title.length, s.title).toBeLessThan(56);
          expect([s.title, ...s.how, s.proof, s.did].join(" "), s.text).not.toMatch(/undefined|null|NaN|\$0\b/);
          expect(s.how.length).toBeGreaterThan(0);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(12);
  }, 60_000);

  it("counts saving as done only once that much is seen going in, and keeps what fell short", () => {
    const base = plan();
    const from = base.savings.monthlyContribution;
    const agreed = withSteps({ ...base, savings: { ...base.savings, monthlyContribution: from + 1_000, confirmedContribution: from } }, "freedom-date", action("a", `Raise saving to $${from + 1_000} a month: payroll contributions`));
    expect(step(agreed)).toMatchObject({ state: "open", counted: true, by: "both" });
    // A tick alone never does it.
    expect(step(setStep(agreed, "a", { done: DAY })).state).toBe("check");
    const part = confirmStep(agreed, step(agreed), TODAY, from + 400);
    expect(unconfirmedSaving(part)).toBe(600);
    expect(step(part)).toMatchObject({ state: "open", counted: true });
    const all = confirmStep(part, step(part), TODAY, from + 1_000);
    expect(unconfirmedSaving(all)).toBe(0);
    expect(step(all)).toMatchObject({ state: "done", counted: false });
    // Deciding to save nothing is confirmed by seeing nothing go in.
    const none = withSteps({ ...base, savings: { ...base.savings, monthlyContribution: 0, confirmedContribution: from } }, "freedom-date", action("a", "Lower saving to $0 a month"));
    expect(step(confirmStep(none, step(none), TODAY, 0)).state).toBe("done");
  });

  it("doesn't take cover for real until there is a premium, or cash until it is held", () => {
    const bought = plan({ policies: [{ id: "t", name: "", insured: 1, kind: "term", benefit: 500_000, premium: 0, ends: null }] });
    const p = withSteps(bought, "life-cover:1", action("a", "Enter the premium on Money → Protection once you've chosen a policy"));
    expect(step(setStep(p, "a", { done: DAY }))).toMatchObject({ state: "check", note: expect.stringMatching(/no premium/) });
    const inForce = confirmStep(p, step(p), TODAY, 900);
    expect(inForce.policies[0].premium).toBe(900);
    expect(step(inForce).state).toBe("done");

    const cash = (balance: number) => plan({ savings: { ...plan().savings, detail: "accounts", accounts: [{ id: "c", name: "", provider: "", kind: "cash", owner: "joint", balance, monthlyContribution: 0, employerMatch: 0 } as Account], balance } });
    const need = action("a", "Bring cash and savings accounts up to $42,500");
    expect(step(withSteps(cash(10_000), "emergency-cash", need)).state).toBe("open");
    expect(step(withSteps(cash(42_500), "emergency-cash", need)).state).toBe("done");
    expect(step(withSteps(cash(900_000), "emergency-cash", action("a", "Bring cash and savings accounts up to $1.2M"))).state).toBe("open");
  });

  it("brings a yearly step round again, and never on a year already done", () => {
    const born = new Date(2026, 0, 1).getFullYear() - 70;
    const free = plan({ people: plan().people.map((x) => ({ ...x, birthYear: born, retireAge: 65 })) });
    const p = withSteps(free, "drawdown", action("a", "Each December from freedom, convert pre-tax savings to Roth up to the top of the 22% bracket"));
    expect(step(p)).toMatchObject({ due: "2026-12-31", state: "open", yearly: true, counted: false });
    const done = confirmStep(p, step(p), TODAY);
    expect(step(done)).toMatchObject({ due: "2027-12-31", state: "later" });
    expect(step(done, "a", new Date(2027, 10, 1)).state).toBe("open");
    // Before freedom there is nothing to convert yet.
    expect(step(withSteps(plan(), "drawdown", action("a", "Each December from freedom, convert pre-tax savings to Roth"))).due! > "2030").toBe(true);
  });

  it("dates a Social Security claim three months before each one's age", () => {
    const p = plan();
    const d = decisionsFor(p, TODAY).find((x) => x.key === "social-security")!;
    const o = d.options.find((x) => !x.current && (x.actions?.length ?? 0) > 1)!;
    const after = recordDecision(p, d, o, { agreed: [true, true], note: "", advice: { recommended: null, reason: "", flip: null }, metrics: null }, TODAY);
    const steps = stepsOf(after, TODAY);
    expect(steps.map((x) => x.by).sort()).toEqual([0, 1]);
    for (const x of steps) {
      const who = after.people[x.by as 0 | 1], ss = after.income.find((i) => i.kind === "social-security" && i.person === x.by) as { claimAge: number };
      expect(Math.abs(Number(x.due!.slice(0, 4)) - (who.birthYear + ss.claimAge))).toBeLessThanOrEqual(1);
      expect(x.state).toBe("later");
    }
    // Recorded before each had a step of its own.
    expect(step(withSteps(p, "social-security", action("a", "Note the claiming plan: Alex at 70, Jordan at 67. Claim about three months before each date at ssa.gov"))).due).toMatch(/^20/);
  });

  it("keeps sent apart from done, calls late only what is due, and survives saving and undoing", () => {
    const p = withSteps(plan(), "health-65", action("a", "Get the retiree health terms and cost in writing from the employer", { due: "2026-12-01" }));
    expect(isLate(step(p), DAY)).toBe(true);
    const sent = setStep(p, "a", { asked: DAY, by: 1 });
    expect(step(sent)).toMatchObject({ state: "asked", by: 1 });
    const again = normalizePlan(JSON.parse(JSON.stringify(sent)));
    expect(step(again)).toMatchObject({ state: "asked", by: 1 });
    expect(normalizePlan(JSON.parse(JSON.stringify(setStep(p, "a", { by: "nobody" as never })))).decisions.at(-1)!.actions[0]).not.toHaveProperty("by");
    expect(stepsOf(undoDecision(again, "r-health-65").plan, TODAY)).toEqual([]);
    expect(isLate(step(confirmStep(sent, step(sent), TODAY)), DAY)).toBe(false);
  });
});
