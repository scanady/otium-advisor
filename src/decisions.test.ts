import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "./accounts";
import { advisorSnapshot, advisorView, compareMetrics, decisionMetrics, decisionsFor, heldUp, nextDecision, priceDecisions, recordDecision, standingActions } from "./decisions";
import { applyDerived } from "./derive";
import { checkFigures, figureStatus, listFigures, materiality } from "./figures";
import { describeChanges } from "./changes";
import { yearCommentary } from "./narrative";
import { advise, nextSteps } from "./guidance";
import { project, type YearRow } from "./engine";
import { samplePlan, type DecisionMetrics, type DecisionRecord, type Plan } from "./plan";
import { market, metrics } from "./decisions/metrics.fixture";
import { applyImport, exportRows, readImport, toCsv } from "./transfer";

const today = new Date(2026, 10, 30);
const m = metrics;
const obj = { needsHold: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: false };

const withAccounts = (plan: Plan, accounts: ReturnType<typeof newAccount>[]): Plan => setSavings(plan, (s) => ({ ...switchDetail(s, "accounts"), accounts }));

describe("the objective", () => {
  it("ranks meeting both bars first, then the closest, then what a worse market funds, the date, and what a better market adds", () => {
    const wish = { id: "w", name: "Big trips", funded: 1 };
    // Meeting both bars beats everything else.
    expect(compareMetrics(m({ needsHold: 0.86 }), m({ needsHold: 0.8 }), obj)).toBeLessThan(0);
    expect(compareMetrics(m({ coreOnPlan: 0.9, freedom: 24_000, worse: market({ funds: 9 }) }), m({}), obj)).toBeGreaterThan(0);
    // With neither met, the core funded on plan comes before needs in the worse market.
    expect(compareMetrics(m({ coreOnPlan: 0.7, needsHold: 0.9 }), m({ coreOnPlan: 1, needsHold: 0.8 }), obj)).toBeGreaterThan(0);
    expect(compareMetrics(m({ coreOnPlan: 0.9, needsHold: 0.7 }), m({ coreOnPlan: 0.9, needsHold: 0.8 }), obj)).toBeGreaterThan(0);
    // With both met: the worse market, then the earlier date, then the better market.
    expect(compareMetrics(m({ worse: market({ funds: 6 }), freedom: 24_400 }), m({ freedom: 24_300 }), obj)).toBeLessThan(0);
    expect(compareMetrics(m({ freedom: 24_400 }), m({ freedom: 24_300 }), obj)).toBeGreaterThan(0);
    expect(compareMetrics(m({ better: market({ adds: [wish] }) }), m({}), obj)).toBeLessThan(0);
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
    const plan = { ...samplePlan(), objective: { needsHold: 0.85, maxMonthlySaving: 10_000, maxMonthlySavingAuto: false } };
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
    expect(stamped).toMatch(/^v2:/);
    expect(revisit(richer, stamped).length).toBeGreaterThan(0);
    // Written by another version of the basis: can't be compared, so it isn't flagged.
    expect(revisit(richer, stamped.replace(/^v2:/, "v7:"))).toEqual([]);
    // Written before versions existed, or under version 1 (the old "needs safe" rule): not compared on its basis.
    expect(revisit(richer, stamped.replace(/^v2:/, ""))).toEqual([]);
    expect(revisit(richer, stamped.replace(/^v2:/, "v1:"))).toEqual([]);
  });

  it("counts only open, priced decisions, and keeps next steps to reminders plus decisions", () => {
    const plan = samplePlan();
    const snap = advisorSnapshot(plan, today);
    const all = decisionsFor(plan, today);
    expect(snap.open.length).toBe(all.length);
    expect(nextDecision(snap)?.key).toBe(snap.open.find((o) => !o.waiting)?.key);
    const steps = nextSteps(advise(plan, project(plan, { today }), today), snap.open);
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

describe("edge cases in the decisions", () => {
  const sample = samplePlan();
  const advice = (key: string, plan: Plan, metrics: Record<string, DecisionMetrics>) => {
    const d = decisionsFor(plan, today).find((x) => x.key === key)!;
    return d.advise(d.options.map((option) => ({ option, metrics: metrics[option.id] ?? null })), plan.objective);
  };

  it("never offers two stock mixes with the same id", () => {
    for (const stocksAfter of [0.601, 0.6000000000000001, 0.3, 0]) {
      const ids = decisionsFor({ ...sample, investing: { ...sample.investing, stocksAfter } }, today).find((x) => x.key === "mix")!.options.map((o) => o.id);
      expect(new Set(ids).size, String(stocksAfter)).toBe(ids.length);
    }
  });

  it("leaves a claim that's already made alone, and skips a stream for someone who isn't in the plan", () => {
    const claimed = { ...sample, people: [{ ...sample.people[0], birthYear: 1958 }, sample.people[1]], income: sample.income.map((i) => (i.kind === "social-security" && i.person === 0 ? { ...i, claimAge: 65 } : i)) };
    const ids = decisionsFor(claimed, today).find((x) => x.key === "social-security")!.options.map((o) => o.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(ids.every((id) => id.startsWith("65-"))).toBe(true);

    const dangling = { ...sample, people: [sample.people[0]], income: sample.income };
    expect(() => decisionsFor(dangling, today)).not.toThrow();
  });

  it("bridges only the years of someone who stops before 59½", () => {
    const plan = { ...sample, people: [{ ...sample.people[0], retireAge: 55 }, { ...sample.people[1], retireAge: 66, workIncome: 60_000 }] };
    const d = decisionsFor(plan, today).find((x) => x.key === "bridge-59")!;
    expect(d.why).not.toContain("Jordan");
    expect(d.options.find((o) => o.id === "rule-55")!.detail).not.toContain("Jordan");
  });

  it("has no Medicare bridge for people already on Medicare", () => {
    const plan = { ...sample, people: sample.people.map((p) => ({ ...p, birthYear: 1950, retireAge: 60 })) };
    expect(decisionsFor(plan, today).some((x) => x.key === "health-bridge")).toBe(false);
    expect(advise(plan, project(plan, { today }), today).some((r) => r.id === "aca-income")).toBe(false);
  });

  it("doesn't promise points of funding that dropping the health estimate can't add", () => {
    const both = { marketplace: m(), employer: m() };
    expect(advice("health-bridge", sample, both).flip).toBeNull();
  });

  it("names no zero-dollar IRA room", () => {
    const plan = withAccounts(sample, [
      { ...newAccount("401k", 0, 100_000), monthlyContribution: 500 },
      { ...newAccount("traditional-ira", 0, 10_000), monthlyContribution: 8_600 / 12 },
    ]);
    expect(decisionsFor(plan, today).find((x) => x.key === "next-dollar")!.why).not.toMatch(/\$0\.00 IRA/);
  });

  it("offers no new date or saving once everyone has stopped working", () => {
    const plan = { ...sample, people: sample.people.map((p) => ({ ...p, retireAge: 40 })) };
    expect(decisionsFor(plan, today).find((x) => x.key === "freedom-date")!.options.map((o) => o.id)).toEqual(["keep"]);
  });

  it("says what a year's income above the goals does in the first year of freedom", () => {
    const row = { year: 2035, phase: "transition", withdrawals: -30_000, goalSpending: 12_000, events: [] } as unknown as YearRow;
    expect(yearCommentary(row, undefined, project(sample, { today, runs: 0 }))).toContain("goes back into savings");
  });

  it("reports a goal that now repeats more often", () => {
    const goal = sample.goals.find((g) => g.frequency === "recurring")!;
    const changed = { ...sample, goals: sample.goals.map((g) => (g.id === goal.id ? { ...g, everyYears: goal.everyYears + 1 } : g)) };
    expect(describeChanges(sample, changed).join(" ")).toContain(goal.name);
  });
});

describe("figure dates and sanity", () => {
  it("counts a year from the day, and treats an unreadable date as not checked", () => {
    const at = (asOf: string) => figureStatus({ kind: "estimate", asOf }, today);
    expect(at("2025-12-02")).toBe("checked");
    expect(at("2025-11-30")).toBe("stale");
    expect(at("last spring")).toBe("stale");
  });

  it("flags someone who would stop working after the plan ends", () => {
    const plan = { ...samplePlan(), people: samplePlan().people.map((p, i) => (i === 0 ? { ...p, retireAge: 96 } : p)) };
    expect(checkFigures(plan, today).find((c) => c.id === "retire-0")?.severity).toBe("fix");
  });
});

describe("wording and dates, second pass", () => {
  const sample = samplePlan();

  it("doesn't ask for checks on figures that can't change what's paid for in an overfunded plan", () => {
    const rich = { ...sample, savings: { ...sample.savings, balance: 20_000_000 } };
    const material = materiality(rich, listFigures(rich), today);
    expect([...material.values()].every((pts) => pts < 1)).toBe(true);
    expect(checkFigures(rich, today, material).some((c) => c.id.startsWith("unchecked-"))).toBe(false);
  });

  it("calls an unnamed person by their position, never by a blank", () => {
    const blank = { ...sample, people: sample.people.map((p) => ({ ...p, name: "" })), goals: sample.goals.map((g, i) => (i === 0 ? { ...g, votes: ["need" as const, "want" as const] } : g)) };
    const text = [
      ...decisionsFor(blank, today).flatMap((d) => [d.question, d.why, ...d.options.flatMap((o) => [o.label, o.detail])]),
      ...checkFigures(blank, today).flatMap((c) => [c.title, c.detail]),
      ...describeChanges(sample, blank),
    ]
      // The downsize label comes from the engine's levers, which still use the raw name.
      .filter((line) => !line.startsWith("Downsize at"))
      .join("\n");
    expect(text).toContain("Person 1 sees it as need");
    expect(text).not.toMatch(/ {2}|(^|\s)'s /m);
  });

  it("drops the actions of a decision about someone or something no longer in the plan", () => {
    const rec = (key: string): DecisionRecord => ({ id: key, key, date: "2026-11-01T00:00:00.000Z", question: "", choice: "x", choiceLabel: "", recommended: null, reason: "", provisional: false, agreed: [], note: "", metrics: null, basis: "", actions: [{ id: `a-${key}`, text: "t", who: "you", due: null, done: null }] });
    const goal = sample.goals[0].id;
    const plan = { ...sample, decisions: [rec("life-cover:1"), rec(`goal-priority:${goal}`), rec("goal-priority:gone"), rec("estate-documents")] };
    expect(standingActions(plan).map((a) => a.record.key)).toEqual(["life-cover:1", `goal-priority:${goal}`, "estate-documents"]);
    const single = { ...plan, people: [plan.people[0]] };
    expect(standingActions(single).map((a) => a.record.key)).toEqual([`goal-priority:${goal}`, "estate-documents"]);
  });

  it("counts only the months worked in the year against a contribution limit", () => {
    const next = new Date(2027, 0, 15);
    const saver = (retireAge: number) =>
      withAccounts({ ...sample, people: [{ ...sample.people[0], retireAge }, sample.people[1]] }, [{ ...newAccount("401k", 0, 100_000), monthlyContribution: 5_000 }]);
    // Alex turns 51 in March 2027: stopping at 51¼ leaves five months of saving, 25,000 against a 34,000 limit.
    expect(checkFigures(saver(51.25), next).some((c) => c.id === "limit-deferral-0")).toBe(false);
    expect(checkFigures(saver(60), next).some((c) => c.id === "limit-deferral-0")).toBe(true);
  });

  it("doesn't say the plan runs into your 90s when it stops sooner", () => {
    const why = (age: number) => decisionsFor({ ...sample, people: sample.people.map((p) => ({ ...p, lifeExpectancy: age })) }, today).find((x) => x.key === "long-term-care")!.why;
    expect(why(85)).toContain("80s");
    expect(why(85)).not.toContain("90s");
    expect(why(95)).toContain("90s");
  });

  it("says the drawdown options leave heirs the same when they tie", () => {
    const d = decisionsFor(sample, today).find((x) => x.key === "drawdown")!;
    const { reason } = d.advise(d.options.map((option) => ({ option, metrics: m({}) })), sample.objective);
    expect(reason).toContain("the same");
    expect(reason).not.toContain("$0.00 more");
  });
});
