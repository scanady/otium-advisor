import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { advisorSnapshot, advisorView, compareMetrics, decisionMetrics, decisionsFor, heldUp, nextDecision, priceDecisions, recordDecision } from "./decisions";
import { applyDerived } from "./derive";
import { checkFigures } from "./figures";
import { advise, nextSteps } from "./guidance";
import { project } from "./engine";
import { samplePlan, type DecisionMetrics, type Plan } from "./plan";
import { applyImport, exportRows, readImport, toCsv } from "./transfer";

const today = new Date(2026, 10, 30);
const m = (o: Partial<DecisionMetrics>): DecisionMetrics => ({ fundedRatio: 1, lasts: 0.9, needsLast: 0.9, freedom: 24_300, legacy: 1_000_000, ...o });
const obj = { needsSafe: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };

const withAccounts = (plan: Plan, accounts: ReturnType<typeof newAccount>[]): Plan => setSavings(plan, (s) => ({ ...switchDetail(s, "accounts"), accounts }));

describe("the objective", () => {
  it("prefers needs safe over more funding, then the earlier date at equal funding", () => {
    expect(compareMetrics(m({ needsLast: 0.86, fundedRatio: 0.7 }), m({ needsLast: 0.8, fundedRatio: 1.2 }), obj)).toBeLessThan(0);
    expect(compareMetrics(m({ freedom: 24_400 }), m({ freedom: 24_300 }), obj)).toBeGreaterThan(0);
    // Funding past 100% doesn't beat an earlier date.
    expect(compareMetrics(m({ fundedRatio: 1.4, freedom: 24_400 }), m({ fundedRatio: 1.0, freedom: 24_300 }), obj)).toBeGreaterThan(0);
  });
});

describe("decisions", () => {
  it("doesn't treat a late-life health goal as cover until Medicare", () => {
    const base = samplePlan();
    const care = { ...base.goals[0], id: "g-ltc", name: "Long-term care", category: "health" as const, frequency: "recurring" as const, everyYears: 1, start: { type: "age" as const, person: 0 as const, age: 85 } };
    const d = decisionsFor({ ...base, goals: [...base.goals, care] }, today).find((x) => x.key === "health-bridge")!;
    expect(d.options.map((o) => o.id)).not.toContain("own-goal");
  });

  it("never recommends saving more than the household said it can", () => {
    const plan = { ...samplePlan(), objective: { needsSafe: 0.85, maxMonthlySaving: 10_000, maxMonthlySavingAuto: false } };
    const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
    const priced = priceDecisions(plan, today)["freedom-date"];
    const advice = d.advise(d.options.map((option) => ({ option, metrics: priced[option.id] })), plan.objective);
    expect(d.options.find((o) => o.id === "saving")?.ruledOut).toBeTruthy();
    expect(advice.recommended).not.toBe("saving");
    expect(d.options.some((o) => o.id === "stretch")).toBe(true);
  });

  it("holds the freedom date until goal priorities are agreed", () => {
    const { items } = advisorView(samplePlan(), null, null, today);
    const freedom = items.find((i) => i.decision.key === "freedom-date")!;
    expect(freedom.status.waitingOn.map((w) => w.key).every((k) => k.startsWith("goal-priority:"))).toBe(true);
    expect(freedom.status.waitingOn.length).toBeGreaterThan(0);
  });

  it("lets a decision that waits on another be recorded: gates only advise", () => {
    const plan = samplePlan();
    const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
    const { status } = advisorView(plan, null, null, today).items.find((i) => i.decision.key === "freedom-date")!;
    expect(heldUp(status)).toBe(true);
    const next = recordDecision(plan, d, d.options.find((o) => o.current)!, { agreed: [true, true], note: "", advice: { recommended: null, reason: "", flip: null }, metrics: null }, today);
    expect(next.decisions.map((r) => r.key)).toEqual(["freedom-date"]);
  });

  it("gives every option a short, stable id", () => {
    for (const d of decisionsFor(samplePlan(), today)) {
      const ids = d.options.map((o) => o.id);
      expect(new Set(ids).size, d.key).toBe(ids.length);
      for (const id of ids) expect(id, `${d.key}: ${id}`).toMatch(/^[A-Za-z0-9>-]{1,16}$/);
    }
  });

  it("never flags a decision for what recording it did", () => {
    const plan = samplePlan();
    // Whether the advisor was followed or not, applying the choice must leave nothing to look at again.
    for (const { decision: d, advice } of advisorView(plan, priceDecisions(plan, today), null, today).items) {
      const choice = d.options.find((o) => o.id === advice.recommended && o.apply && !o.current) ?? d.options.find((o) => o.apply && !o.current);
      if (!choice) continue;
      const next = recordDecision(plan, d, choice, { agreed: [true, true], note: "", advice, metrics: null }, today);
      // Only this decision's options need pricing on the new plan.
      const again = decisionsFor(next, today).find((x) => x.key === d.key);
      if (!again) continue;
      const base = decisionMetrics(next, today);
      const priced = { [d.key]: Object.fromEntries(again.options.map((o) => [o.id, o.apply ? decisionMetrics(o.apply(next), today) : base])) };
      const view = advisorView(next, priced, null, today).items.find((i) => i.decision.key === d.key);
      expect(view?.status.revisit ?? [], d.key).toEqual([]);
    }
  }, 120_000);

  it("compares a record only with a basis of its own version", () => {
    const plan = samplePlan();
    const d = decisionsFor(plan, today).find((x) => x.key === "social-security")!;
    const recorded = recordDecision(plan, d, d.options.find((o) => o.id === "70-70")!, { agreed: [true, true], note: "", advice: { recommended: "70-70", reason: "", flip: null }, metrics: null }, today);
    const richer = { ...recorded, income: recorded.income.map((i) => (i.kind === "social-security" ? { ...i, amount: i.amount * 1.5 } : i)) };
    const revisit = (p: Plan, basis: string) => advisorView({ ...p, decisions: p.decisions.map((r) => ({ ...r, basis })) }, null, null, today).items.find((i) => i.decision.key === "social-security")!.status.revisit;
    const stamped = recorded.decisions[0].basis;
    expect(stamped).toMatch(/^v1:/);
    expect(revisit(richer, stamped).length).toBeGreaterThan(0);
    // Written by another version of the basis: can't be compared, so it isn't flagged.
    expect(revisit(richer, stamped.replace(/^v1:/, "v7:"))).toEqual([]);
    // Written before versions existed: compared as the first version.
    expect(revisit(richer, stamped.replace(/^v1:/, "")).length).toBeGreaterThan(0);
    expect(revisit(recorded, stamped.replace(/^v1:/, ""))).toEqual([]);
  });

  it("counts only open, priced decisions, and keeps next steps to reminders plus decisions", () => {
    const plan = samplePlan();
    const snap = advisorSnapshot(plan, today);
    const all = decisionsFor(plan, today);
    expect(snap.open.length).toBe(all.length);
    expect(nextDecision(snap)?.key).toBe(snap.open.find((o) => !o.waiting)?.key);
    const steps = nextSteps(advise(plan, project(plan, { today }), today), snap.open, []);
    // A choice is a decision now, never also a reminder.
    const reminderIds = advise(plan, project(plan, { today }), today).map((r) => r.id);
    expect(reminderIds).not.toContain("ss-timing");
    expect(reminderIds).not.toContain("close-gap");
    expect(steps.filter((s) => s.decision).every((s) => s.id === `decision:${s.decision!.key}` || s.id === "needs-short")).toBe(true);
  });

  it("records a choice, applies it, and asks for another look when what it rested on changes", () => {
    let plan = samplePlan();
    const d = decisionsFor(plan, today).find((x) => x.key === "social-security")!;
    const choice = d.options.find((o) => o.id === "70-70")!;
    plan = recordDecision(plan, d, choice, { agreed: [true, true], note: "", advice: { recommended: "70-70", reason: "", flip: null }, metrics: null }, today);
    expect(plan.income.filter((i) => i.kind === "social-security").map((i) => (i.kind === "social-security" ? i.claimAge : 0))).toEqual([70, 70]);

    const status = (p: Plan) => advisorView(p, priceDecisions(p, today), null, today).items.find((i) => i.decision.key === "social-security")!.status;
    expect(status(plan).revisit).toEqual([]);

    const changed = { ...plan, income: plan.income.map((i) => (i.kind === "social-security" ? { ...i, amount: i.amount * 1.5 } : i)) };
    expect(status(changed).revisit.length).toBeGreaterThan(0);
  });
});

describe("checking the figures", () => {
  it("flags saving above the year's limit, allowing for catch-up", () => {
    // Alex is 50 at the end of 2026: 24,500 + 8,000 catch-up.
    const ok = withAccounts(samplePlan(), [{ ...newAccount("401k", 0, 100_000), monthlyContribution: 32_500 / 12 }]);
    const over = withAccounts(samplePlan(), [{ ...newAccount("401k", 0, 100_000), monthlyContribution: 3_000 }]);
    expect(checkFigures(ok, today).some((c) => c.id === "limit-deferral-0")).toBe(false);
    expect(checkFigures(over, today).find((c) => c.id === "limit-deferral-0")?.severity).toBe("fix");
  });

  it("won't accept a joint retirement account", () => {
    const plan = withAccounts(samplePlan(), [newAccount("roth-ira", "joint", 50_000)]);
    expect(checkFigures(plan, today).some((c) => c.severity === "fix" && c.id.startsWith("joint-"))).toBe(true);
  });

  it("treats a changed figure as your estimate, unless the edit says where it came from", () => {
    const acct = newAccount("brokerage", 0, 100_000);
    const base = { ...withAccounts(samplePlan(), [acct]), sources: { [`account:${acct.id}`]: { kind: "statement" as const, asOf: "2026-09-30" } } };
    const typed = applyDerived(base, setSavings(base, (s) => ({ ...s, accounts: s.accounts.map((a) => ({ ...a, balance: 120_000 })) })), today);
    expect(typed.sources[`account:${acct.id}`]).toEqual({ kind: "estimate", asOf: "2026-11-30" });

    const stated = setSavings(base, (s) => ({ ...s, accounts: s.accounts.map((a) => ({ ...a, balance: 120_000 })) }));
    const fromStatement = applyDerived(base, { ...stated, sources: { [`account:${acct.id}`]: { kind: "statement", asOf: "2026-11-15" } } }, today);
    expect(fromStatement.sources[`account:${acct.id}`]).toEqual({ kind: "statement", asOf: "2026-11-15" });

    const removed = applyDerived(base, setSavings(base, (s) => ({ ...s, accounts: [] })), today);
    expect(removed.sources).toEqual({});
  });
});

describe("import with sources", () => {
  it("round-trips Source and As of, and explains a bad date", () => {
    const acct = newAccount("401k", 0, 250_000);
    const plan = { ...withAccounts(samplePlan(), [acct]), sources: { [`account:${acct.id}`]: { kind: "statement" as const, asOf: "2026-10-31" } } };
    const preview = readImport(toCsv(exportRows(plan)), plan, today);
    expect(preview.problems).toEqual([]);
    const back = applyImport(plan, preview, "replace");
    const id = back.savings.accounts[0].id;
    expect(back.sources[`account:${id}`]).toEqual({ kind: "statement", asOf: "2026-10-31" });

    const bad = readImport("What,Owner,Type,Balance,Source,As of\nAccount,Alex,401(k),100,Statement,31/10/2026", plan, today);
    expect(bad.problems).toHaveLength(1);
    expect(bad.accounts).toHaveLength(0);
  });
});

describe("saving advice stays within pay", () => {
  it("rules out saving more than you take home", () => {
    const base = samplePlan();
    // Both still working, with known take-home pay far below what full funding needs.
    const plan = { ...base, people: base.people.map((p) => ({ ...p, workIncome: 40_000 })) };
    const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
    const saving = d.options.find((o) => o.id === "saving")!;
    expect(saving.ruledOut).toMatch(/more than you take home/);
    const priced = priceDecisions(plan, today)["freedom-date"];
    expect(d.advise(d.options.map((option) => ({ option, metrics: priced[option.id] })), plan.objective).recommended).not.toBe("saving");
  });
});
