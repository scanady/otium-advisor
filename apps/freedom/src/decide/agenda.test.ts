import { describe, expect, it } from "vitest";
import { advisorView, decisionMetrics, decisionsFor, priceDecisions, recordDecision } from "../decisions";
import { applyDerived } from "../derive";
import { project } from "@kumiren/engine";
import { listFigures, materiality } from "../figures";
import { advise } from "../guidance";
import { HOUSEHOLDS } from "../fixtures/households";
import { blankPlan, samplePlan, type DecisionMetrics, type Plan } from "@kumiren/engine/plan";
import { GOALS_ID } from "../decisions";
import { buildAgenda, FIGURES_ID, moveOn, MAX_NOW, nextAfter, NOTHING_PARKED, resolveItem, URGENCY_LABEL, type Agenda, type CheckinStep, type Finished, type Parked } from "./agenda";
import { putAsked, putHandled, putLater } from "./parking";
import { stableView } from "./stableView";

const today = new Date(2026, 11, 1);

function agendaOf(plan: Plan, extra: { parked?: Parked; checkin?: CheckinStep[]; held?: string[]; finished?: Finished[]; raised?: Record<string, string>; standing?: DecisionMetrics; runs?: number } = {}) {
  const view = advisorView(plan, null, materiality(plan, listFigures(plan), today), today);
  const reminders = advise(plan, project(plan, { today, runs: extra.runs ?? 0 }), today);
  return { view, agenda: buildAgenda({ plan, view, reminders, levers: [], checkin: extra.checkin ?? [], parked: extra.parked ?? NOTHING_PARKED, held: extra.held, finished: extra.finished, raised: extra.raised, today, standing: extra.standing }) };
}

const household = (id: string) => HOUSEHOLDS.find((h) => h.id === id)!.plan(today);

describe("agenda", () => {
  const plan = samplePlan();
  const { agenda, view } = agendaOf(plan);
  const ids = (xs: { id: string }[]) => xs.map((i) => i.id);

  it("puts the few that matter in Now, and the rest in Later", () => {
    // The few it calls for, and what they are best after (the goals) coming with them.
    expect(agenda.now.filter((i) => i.kind !== "figure").length).toBeLessThanOrEqual(MAX_NOW + 1);
    expect(agenda.now.length).toBeGreaterThan(0);
    expect(agenda.later.length).toBeGreaterThan(agenda.now.length);
    expect(agenda.count).toBe(agenda.now.length);
    expect(agenda.first).toBe(agenda.now[0]);
  });

  it("puts what an item rests on before it, and says so on the item", () => {
    const order = ids(agenda.now);
    const date = agenda.byId.get("freedom-date")!;
    expect(date.group).toBe("now");
    for (const b of date.bestAfter) {
      const at = order.indexOf(b.id);
      if (at >= 0) expect(at).toBeLessThan(order.indexOf("freedom-date"));
    }
    expect(date.bestAfter.map((b) => b.id)).toEqual([GOALS_ID]);
    expect(agenda.byId.get("social-security")!.bestAfter.map((b) => b.id)).toContain("freedom-date");
  });

  it("gathers every figure check into one item that comes before what rests on it, and is never named as something to wait for", () => {
    const figures = agenda.byId.get(FIGURES_ID)!;
    expect(figures.kind).toBe("figure");
    expect(figures.title).toMatch(/^Check the figures the plan rests on \(\d+\)$/);
    expect(figures.checks!.length).toBeGreaterThan(1);
    expect(agenda.items.filter((i) => i.kind === "figure")).toHaveLength(1);
    expect(ids(agenda.now).indexOf(FIGURES_ID)).toBe(0);
    expect(agenda.items.every((i) => !i.bestAfter.some((b) => b.id === FIGURES_ID))).toBe(true);
    expect(figures.holdsUp).toBeGreaterThan(0);
  });

  it("gathers the goals the two of you see differently into one item, found by any of their keys", () => {
    const goals = agenda.byId.get(GOALS_ID)!;
    expect(goals.views!.length).toBeGreaterThan(1);
    expect(goals.title).toBe(`Agree what each goal is (${goals.views!.length})`);
    expect(agenda.items.some((i) => i.id.startsWith("goal-priority:"))).toBe(false);
    expect(resolveItem(agenda, goals.members![0])).toBe(goals);
    expect(resolveItem(agenda, "goals")).toBe(goals);
  });

  it("opens by counting what Now holds and naming its first item in plain words", () => {
    const n = agenda.now.length;
    expect(agenda.framing).toMatch(new RegExp(`^(One thing matters|\\w+ things matter) most right now\\. Start with `));
    expect(agenda.framing).not.toMatch(/[“”"]/);
    const word = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][n] ?? String(n);
    expect(agenda.framing.startsWith(word)).toBe(true);
    expect(agenda.framing).toContain(agenda.now[0].lead);
    expect(agenda.framing).toMatch(/Start with [^:]+: [^;]+\.$/);
  });

  it("never leaves an item in Now best after something left in Later", () => {
    for (const i of agenda.now) for (const b of i.bestAfter) expect(agenda.byId.get(b.id)!.group).not.toBe("later");
    const date = ids(agenda.now);
    expect(date.indexOf(GOALS_ID)).toBeGreaterThanOrEqual(0);
    expect(date.indexOf(GOALS_ID)).toBeLessThan(date.indexOf("freedom-date"));
    // Set aside on purpose, it is no longer something to wait for.
    const aside = agendaOf(plan, { parked: putLater(NOTHING_PARKED, GOALS_ID, today) }).agenda;
    expect(aside.byId.get("freedom-date")!.bestAfter.some((b) => b.id === GOALS_ID)).toBe(false);
    // What joins a held Now comes ahead of the first thing resting on it.
    const held = agendaOf(plan, { held: ["freedom-date", "estate-documents"] }).agenda;
    expect(ids(held.now).indexOf(GOALS_ID)).toBeLessThan(ids(held.now).indexOf("freedom-date"));
  });

  it("sets aside what the household moves to Later or hands on, without losing it", () => {
    const id = agenda.now.find((i) => i.kind === "decision")!.id;
    const later = agendaOf(plan, { parked: putLater(NOTHING_PARKED, id, today) }).agenda;
    expect(later.byId.get(id)).toMatchObject({ group: "later", state: "later" });
    expect(later.now.some((i) => i.id === id)).toBe(false);
    const asked = agendaOf(plan, { parked: putAsked(NOTHING_PARKED, id, "planner") }).agenda.byId.get(id)!;
    expect(asked).toMatchObject({ group: "later", state: "asked", asked: "planner" });
  });

  it("drops a figure check set aside from the figures item", () => {
    const check = agenda.byId.get(FIGURES_ID)!.checks![0];
    const after = agendaOf(plan, { parked: putLater(NOTHING_PARKED, check.id, today) }).agenda.byId.get(FIGURES_ID)!;
    expect(after.checks!.some((c) => c.id === check.id)).toBe(false);
  });

  it("keeps what was in Now there, and adds what joins at the end", () => {
    const held = ["life-cover:1", "estate-documents"];
    const after = agendaOf(plan, { held }).agenda;
    expect(ids(after.now).filter((id) => held.includes(id))).toEqual(held);
    // Everything that was in Now stays even when the cap would have left it out.
    const crowded = agendaOf(plan, { held: [...ids(agenda.now), "home", "outlook"] }).agenda;
    expect(ids(crowded.now).filter((id) => ids(agenda.now).includes(id))).toEqual(ids(agenda.now));
    expect(ids(crowded.now)).toEqual(expect.arrayContaining(["home", "outlook"]));
    // What is dealt with leaves, though held.
    const done = agendaOf(plan, { held: ["estate-documents"], parked: putLater(NOTHING_PARKED, "estate-documents", today) }).agenda;
    expect(done.now.some((i) => i.id === "estate-documents")).toBe(false);
  });

  it("keeps a decision, with its to-dos and revisit date, in Decided", () => {
    const v = view.items.find((x) => x.decision.key === "estate-documents")!;
    const option = v.decision.options.find((o) => o.actions?.length) ?? v.decision.options[0];
    const recorded = recordDecision(plan, v.decision, option, { agreed: [true, true], note: "", advice: v.advice, metrics: null }, today);
    const item = agendaOf(recorded).agenda.byId.get("estate-documents")!;
    expect(item).toMatchObject({ group: "decided", state: "decided" });
    expect(item.decidedOn).not.toBeNull();
    expect(item.todos).toBe(option.actions?.length ?? 0);
    expect(item.revisitOn === null || item.revisitOn > item.decidedOn!).toBe(true);
  });

  it("keeps the figures in Now after deciding, while a decision made still rests on figures nobody has checked", () => {
    expect(agenda.now.map((i) => i.id)).toContain(FIGURES_ID);
    // Everything decided without checking one figure: nothing open rests on them any more, yet the decisions do.
    const decidedAll = view.items.reduce(
      (p, v) => recordDecision(p, v.decision, { ...v.decision.options[0], apply: undefined }, { agreed: [true, true], note: "", advice: v.advice, metrics: null }, today),
      plan,
    );
    const after = agendaOf(decidedAll).agenda;
    expect(after.byId.get("freedom-date")!.group).toBe("decided");
    expect(after.byId.get(FIGURES_ID)).toMatchObject({ group: "now", state: "open" });
    // Until they are set aside on purpose.
    const check = after.byId.get(FIGURES_ID)!.checks!;
    const parked = check.reduce((q, c) => putLater(q, c.id, today), NOTHING_PARKED);
    expect(agendaOf(decidedAll, { parked }).agenda.byId.get(FIGURES_ID)?.group).not.toBe("now");
  });

  it("shows what was finished this session in Decided, and a handled reminder", () => {
    const withDone = agendaOf(plan, { finished: [{ id: "gone", title: "Check the figures the plan rests on", kind: "figure" }] }).agenda;
    expect(withDone.decided.map((i) => i.id)).toContain("gone");
    expect(withDone.byId.get("gone")).toMatchObject({ group: "decided", state: "done" });
    // Not while the same thing is open again.
    expect(agendaOf(plan, { finished: [{ id: FIGURES_ID, title: "x", kind: "figure" }] }).agenda.decided.some((i) => i.id === FIGURES_ID)).toBe(false);
    const reminder = agenda.later.find((i) => i.kind === "reminder")!;
    const after = agendaOf(plan, { parked: putHandled(NOTHING_PARKED, reminder.id, today) }).agenda;
    expect(after.decided.map((i) => i.id)).toContain(reminder.id);
    expect(after.later.map((i) => i.id)).not.toContain(reminder.id);
  });

  it("heads Now with the check-in when one is due", () => {
    const steps: CheckinStep[] = [
      { id: "checkin-since", title: "Since last time", why: "…", done: true },
      { id: "checkin-balances", title: "Update your balances", why: "…", done: false },
      { id: "checkin-finish", title: "Finish this check-in", why: "…", done: false },
    ];
    const a = agendaOf(plan, { checkin: steps }).agenda;
    expect(ids(a.items).slice(0, 3)).toEqual(["checkin-since", "checkin-balances", "checkin-finish"]);
    expect(a.checkin.every((i) => i.checkin && i.group === "now")).toBe(true);
    expect(a.count).toBe(2 + a.now.length);
    expect(a.first!.id).toBe("checkin-balances");
    expect(a.framing).toMatch(/^Your check-in is due/);
    expect(nextAfter(a, "checkin-balances")!.id).toBe("checkin-finish");
  });

  it("opens an item by its id, or a stage by its first item", () => {
    expect(resolveItem(agenda, "freedom-date")!.id).toBe("freedom-date");
    expect(resolveItem(agenda, "withdrawals")!.stage).toBe("withdrawals");
    expect(resolveItem(agenda, "nothing-here")).toBeNull();
    expect(resolveItem(agenda, undefined)).toBeNull();
  });

  it("moves on to the next item, saying why it comes next, from the agenda as it became", () => {
    const from = agenda.byId.get("freedom-date")!;
    const next = nextAfter(agenda, from.id)!;
    expect(next.id).not.toBe(from.id);
    const { text } = moveOn(agenda, from, "decided");
    expect(text).toContain(`Decided: ${from.label}.`);
    expect(text).toContain(next.label);
    // Wrapping round, and from something opened out of Later, it is Now that comes next.
    expect(nextAfter(agenda, agenda.now.at(-1)!.id)).toBe(agenda.now[0]);
    expect(nextAfter(agenda, agenda.later[0].id)).toBe(agenda.now[0]);
    const social = agenda.byId.get("social-security")!;
    expect(moveOn({ ...agenda, checkin: [], now: [], later: [social] }, from, "later").next).toBeNull();
    expect(moveOn({ ...agenda, checkin: [], now: [], later: [social] }, from, "later").text).toContain("Nothing else is in Now");
    expect(moveOn({ ...agenda, checkin: [], now: [], later: [] }, from, "later").text).toContain("last thing");
    expect(moveOn(agenda, from, "decided", agenda, "Save $17,200 a month").text).toContain("You chose: Save $17,200 a month.");
    // After it is decided it has left Now; "next" is still what followed it, and it must be somewhere in Now or Later.
    const decided: Agenda = { ...agenda, now: agenda.now.filter((i) => i.id !== from.id), later: agenda.later };
    const after = moveOn(decided, from, "decided", agenda);
    expect(after.next!.id).toBe(next.id);
    expect(decided.now.map((i) => i.id)).toContain(after.next!.id);
  });

  it("never names as next something that isn't in Now, such as the second of two like decisions", () => {
    // One life cover decision per person: one is in Now and the other waits in Later. The fixture was built on a plan that
    // leaves $2M, so it says so rather than relying on a new plan's default (now Spend it all).
    const b = blankPlan(today);
    const couple = applyDerived(b, { ...b, legacy: { mode: "preserve", target: 2_000_000, countAssets: true }, people: [{ ...b.people[0], name: "Sam", birthYear: 1972, workIncome: 110_000 }, { ...b.people[1], name: "Riley", birthYear: 1975, workIncome: 85_000 }], savings: { ...b.savings, balance: 850_000, monthlyContribution: 3_000 }, goals: [{ ...b.goals[0], amount: 78_000 }] }, today);
    const { agenda: bare } = agendaOf(couple);
    const cover = bare.items.filter((i) => i.id.startsWith("life-cover:"));
    expect(cover.map((i) => i.group).sort()).toEqual(["later", "now"]);
    for (const i of bare.items) {
      const next = nextAfter(bare, i.id);
      expect(next === null || next.group === "now", `${i.id} → ${next?.id}`).toBe(true);
    }
  });

  it("puts nothing on the table for a blank plan", () => {
    const blank = blankPlan(today);
    const { agenda: none } = agendaOf(blank);
    expect(none).toMatchObject({ items: [], now: [], later: [], decided: [], count: 0, first: null });
    expect(nextAfter(none, "freedom-date")).toBeNull();
  });
});

describe("moves raised by a check-in", () => {
  it("go in Now with their reason, and a decision already made is open again", () => {
    const plan = samplePlan();
    const why = "Your invested total is under the warning line.";
    const raised = agendaOf(plan, { raised: { "freedom-date": why } }).agenda;
    const date = raised.byId.get("freedom-date")!;
    expect(date).toMatchObject({ group: "now", urgency: "now", state: "revisit" });
    expect(date.why).toContain(why);
    expect(raised.now.map((i) => i.id)).toContain("freedom-date");

    // Decided before: it comes back, rather than staying among the decided.
    const d = decisionsFor(plan, today).find((x) => x.key === "freedom-date")!;
    const decided = recordDecision(plan, d, { ...d.options[0], apply: undefined }, { agreed: [true, true], note: "", advice: { recommended: null, reason: "", flip: null }, metrics: null }, today);
    expect(agendaOf(decided).agenda.byId.get("freedom-date")!.group).toBe("decided");
    expect(agendaOf(decided, { raised: { "freedom-date": why } }).agenda.byId.get("freedom-date")!.group).toBe("now");
  });
});

describe("a decision just recorded", () => {
  it("is not flagged for another look by the plan change it made itself", { timeout: 60_000 }, () => {
    const plan = samplePlan();
    const priced = priceDecisions(plan, today);
    const material = [...materiality(plan, listFigures(plan), today)];
    const before = stableView(plan, { plan, priced, searched: { reach: null, free: null, sooner: null }, material }, new Map(), today);
    const v = before.view.items.find((i) => i.decision.key === "freedom-date")!;
    const option = v.decision.options.find((o) => o.id === v.advice.recommended)!;
    expect(option.apply).toBeDefined();
    const next = recordDecision(plan, v.decision, option, { agreed: [true, true], note: "", advice: v.advice, metrics: priced["freedom-date"][option.id] }, today);

    // The prices still belong to the plan before the decision: they are not read against the plan it made.
    const meanwhile = stableView(next, { plan, priced, searched: { reach: null, free: null, sooner: null }, material }, before.said, today);
    const during = meanwhile.view.items.find((i) => i.decision.key === "freedom-date")!;
    expect(during.status.record).not.toBeNull();
    expect(during.status.revisit).toEqual([]);
    const a = buildAgenda({ plan: next, view: meanwhile.view, reminders: [], levers: [], checkin: [], parked: NOTHING_PARKED });
    expect(a.byId.get("freedom-date")).toMatchObject({ group: "decided", state: "decided" });

    // And once they are worked out for the new plan, it isn't flagged either.
    const settled = stableView(next, { plan: next, priced: priceDecisions(next, today), searched: { reach: null, free: null, sooner: null }, material }, meanwhile.said, today);
    expect(settled.view.items.find((i) => i.decision.key === "freedom-date")!.status.revisit).toEqual([]);
  });

  it("is not flagged when the advisor, on the plan it produced, only prefers a slightly better further move", { timeout: 120_000 }, () => {
    // Goals agreed as suggested, then the freedom date "it all funds": the new plan sits on that date, so what is on offer now
    // is a further year, a little better on paper. That isn't the advisor changing its mind about what was chosen.
    let plan = samplePlan();
    const view = (p: Plan) => advisorView(p, priceDecisions(p, today), materiality(p, listFigures(p), today), today);
    const take = (p: Plan, key: string, pick?: string) => {
      const v = view(p).items.find((i) => i.decision.key === key)!;
      const option = v.decision.options.find((o) => o.id === (pick ?? v.advice.recommended))!;
      return applyDerived(p, recordDecision(p, v.decision, option, { agreed: [true, true], note: "", advice: v.advice, metrics: null }, today), today);
    };
    for (const key of view(plan).items.map((i) => i.decision.key).filter((k) => k.startsWith("goal-priority:"))) plan = take(plan, key);
    plan = take(plan, "freedom-date", "date");

    const after = view(plan).items.find((i) => i.decision.key === "freedom-date")!;
    expect(after.advice.recommended).not.toBe(after.decision.options.find((o) => o.current)!.id);
    expect(after.status.revisit).toEqual([]);
    const a = buildAgenda({ plan, view: { checks: [], items: view(plan).items }, reminders: [], levers: [], checkin: [], parked: NOTHING_PARKED });
    expect(a.byId.get("freedom-date")).toMatchObject({ group: "decided", state: "decided" });
  });
});

describe("what comes first", () => {
  const plan = samplePlan();
  // How the sample stands as it is: 53% of the core funded on the plan, which is below the bar.
  const short = decisionMetrics(plan, today, 100);
  const meets: DecisionMetrics = { ...short, coreOnPlan: 1, needsHold: 1 };
  const ids = (a: Agenda) => a.now.map((i) => i.id);

  it("leads Now with the freedom date and saving while the core isn't funded, whatever else is tagged urgent", () => {
    expect(short.coreOnPlan).toBeLessThan(1);
    const unpriced = agendaOf(plan).agenda;
    expect(unpriced.now[0].id).not.toBe("freedom-date");
    const a = agendaOf(plan, { standing: short }).agenda;
    expect(a.now[0]).toMatchObject({ id: "freedom-date", urgency: "now" });
    expect(a.first).toBe(a.now[0]);
    expect(a.now.length).toBeLessThanOrEqual(MAX_NOW + 2);
    expect(a.framing).toMatch(/^\w+ things? matters? most right now\. Start with your freedom date: your core is \d+% funded on your plan, and the date and saving are what close the gap\.$/);
    // Whatever order Now was kept in before.
    expect(agendaOf(plan, { standing: short, held: ["life-cover:1", "estate-documents", GOALS_ID] }).agenda.first!.id).toBe("freedom-date");
  });

  it("keeps today's order when the plan is funded and meets the household's bar", () => {
    const a = agendaOf(plan, { standing: meets }).agenda;
    expect(ids(a)).toEqual(ids(agendaOf(plan).agenda));
    expect(a.framing).not.toContain("close the gap");
  });

  it("leads with it when needs miss the household's bar, though the core is funded", () => {
    const a = agendaOf(plan, { standing: { ...short, coreOnPlan: 1, needsHold: 0.5 } }).agenda;
    expect(a.first!.id).toBe("freedom-date");
    expect(a.framing).toContain("Start with your freedom date: needs last to the end in 50% of market runs, short of your bar of 85%, and the date and saving are what close the gap.");
  });

  it("does not bring it back to Now when it was set aside on purpose", () => {
    const a = agendaOf(plan, { standing: short, parked: putLater(NOTHING_PARKED, "freedom-date", today) }).agenda;
    expect(a.byId.get("freedom-date")!.group).toBe("later");
    expect(a.first!.id).not.toBe("freedom-date");
  });
});

describe("urgency once freedom has begun", () => {
  const sampleMetrics = decisionMetrics(samplePlan(), today, 100);

  it("is never 'before freedom': now where the plan is short, else worth doing", () => {
    const retired = household("retired");
    expect(agendaOf(samplePlan()).agenda.items.some((i) => URGENCY_LABEL[i.urgency] === "Act before freedom")).toBe(true);
    for (const [standing, tag] of [[{ ...sampleMetrics, coreOnPlan: 1, needsHold: 1 }, "later"], [sampleMetrics, "now"]] as const) {
      const a = agendaOf(retired, { standing }).agenda;
      const all = [...a.items, ...a.decided];
      expect(all.length).toBeGreaterThan(0);
      expect(all.map((i) => URGENCY_LABEL[i.urgency])).not.toContain("Act before freedom");
      expect(all.filter((i) => i.urgency !== "now" && i.urgency !== "later")).toEqual([]);
      // What was tagged "before freedom" takes the tag that is true.
      expect(all.some((i) => i.urgency === tag)).toBe(true);
    }
  });
});

describe("one person, not two", () => {
  const said = (a: Agenda) =>
    [a.framing, ...[...a.items, ...a.decided].flatMap((i) => [i.title, i.label, i.lead, i.question, i.who, ...i.questions])].filter(Boolean);

  it("never says 'the two of you' to a household of one, and names the role 'You'", () => {
    const alone = household("single");
    expect(alone.people).toHaveLength(1);
    const a = agendaOf(alone, { runs: 100 }).agenda;
    expect(said(a).filter((s) => /two of you|both of you/i.test(s))).toEqual([]);
    expect(a.items.filter((i) => i.advisor === "you").map((i) => i.who)).toSatisfy((who: string[]) => who.length > 0 && who.every((w) => w === "You"));
    // Two people still get the couple's wording.
    expect(agendaOf(samplePlan()).agenda.items.find((i) => i.advisor === "you")!.who).toBe("The two of you");
  });

  it("asks a household of one what happens if it moves into care or dies, not 'the other'", () => {
    const alone = household("single");
    // Borrowing against the home brings the reverse-mortgage reminder, whose last question assumed a second person.
    const withAssets: Plan = { ...alone, assets: alone.assets.map((a) => ({ ...a, borrow: { when: { type: "age", person: 0, age: 75 }, amount: 40_000, payout: "yearly", years: 10, rate: 0.06 } })) };
    const recs = advise(withAssets, project(withAssets, { today, runs: 0 }), today);
    const texts = recs.flatMap((r) => [r.finding, r.matters, r.action, r.unseen, r.rule, ...r.questions]).filter(Boolean) as string[];
    expect(recs.some((r) => r.id === "reverse-mortgage")).toBe(true);
    expect(texts.filter((t) => /one of you|one of us|the other dies|two of you/i.test(t))).toEqual([]);
  });
});

describe("the bad-markets reminder", () => {
  it("is said with the product's chance, against the household's bar, and is not urgent when the core is funded and needs meet the bar", () => {
    const plan = household("wellfunded");
    const r = project(plan, { today, runs: 200 });
    const sequence = advise(plan, r, today).find((x) => x.id === "sequence");
    expect(sequence).toBeDefined();
    expect(r.onPlan.coreCoverage).toBeGreaterThanOrEqual(1);
    expect(sequence!.finding).toMatch(/^Needs last to the end in \d+% of market runs, which meets your bar of 85%\./);
    expect(sequence!.finding).not.toMatch(/core lasts/i);
    expect(sequence!.urgency).toBe("later");

    // Short of the bar: said as short, and urgent.
    const raised = advise({ ...plan, objective: { ...plan.objective, needsHold: 0.999 } }, r, today).find((x) => x.id === "sequence")!;
    expect(raised.finding).toMatch(/^Needs last to the end in only \d+% of market runs, short of your bar of 100%\.$/);
    expect(raised.urgency).toBe("now");
  });
});
