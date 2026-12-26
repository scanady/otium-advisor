import { describe, expect, it } from "vitest";
import { emptyEstate, emptyWill, normalizeEstate, type Estate, type Relative } from "./estate.ts";
import { advise, factorsOf, roleOf, rolesFor, termOf, termsFor, upkeepFund } from "./estateAdvice.ts";
import { placeOf, placesFor } from "./rules/placing.ts";
import { answered, deathsOf, dueOn, guideAfter, LAST, startAsks } from "./estateAfter.ts";
import { AFTER, live, livesTo, usualLife, type Life, type Outcome } from "./estateLife.ts";
import { answerOf, asides, beforeYes, compare, letterTopics, questionsFor } from "./estateNext.ts";
import { confirmed, stepsFor } from "./estateSteps.ts";
import { COMPANY, emptyEstatePlan, situationOf, type Design, type EstatePlan, type Role } from "./estatePlan.ts";
import { earlyDeathCheck, project } from "./engine.ts";
import { splitPlan, type Household, type Raw } from "./household.ts";
import { normalizePlan, samplePlan } from "./plan.ts";

const YEAR = 2026;
const rel = (id: string, relation: Relative["relation"], age: number | null, more: Partial<Relative> = {}): Relative => ({ id, name: id, relation, birthYear: age === null ? null : YEAR - age, parent: null, benefits: false, ...more });
const account = (id: string, kind: "401k" | "traditional-ira" | "cash" | "brokerage", owner: string, balance: number) => ({ id, name: id, provider: "", kind, owner, balance });
const asset = (id: string, kind: "home" | "property" | "business", owner: string, value: number, state = "FL") => ({ id, name: id, kind, owner, state, value, basis: 0, loan: null });

/** Sam and Riley: two grown children, a home in Florida, a retreat in North Carolina. */
const couple = (more: Partial<Household> = {}): Household => ({
  version: 1, synthetic: false, state: "FL", sources: {},
  people: [{ id: "sam", name: "Sam", birthYear: YEAR - 58, birthMonth: 1 }, { id: "riley", name: "Riley", birthYear: YEAR - 56, birthMonth: 1 }],
  savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [account("k", "401k", "sam", 900_000), account("ira", "traditional-ira", "riley", 400_000), account("b", "brokerage", "joint", 350_000), account("c", "cash", "joint", 80_000)] },
  assets: [asset("house", "home", "joint", 500_000), asset("retreat", "property", "joint", 450_000, "NC")],
  policies: [{ id: "life", name: "life", insured: "sam", kind: "permanent", benefit: 500_000, premium: 0 }],
  ...more,
});
const family = [rel("Maya", "child", 27), rel("Owen", "child", 22), rel("Dana", "sibling", 54)];
const estate = (plan: Partial<EstatePlan> = {}, relatives = family, married: boolean | null = true): Estate => ({ ...emptyEstate(), married, relatives, plan: { ...emptyEstatePlan(), ...plan } });
const keep = { matters: { riley: ["keep" as const] } };
const ask = (h: Household, e: Estate) => advise(situationOf(h, e, YEAR), e);
const run = (h: Household, e: Estate, d: Design, life: Partial<Life> = {}, tried = {}) => { const s = situationOf(h, e, YEAR); return live(s, e, d, { ...usualLife(s), ...life }, tried); };

describe("will or trust, and which", () => {
  it("follows what the money should do", () => {
    expect(ask(couple(), estate({ aim: "last" }))).toMatchObject({ design: "long", sure: "clear" });
    expect(ask(couple(), estate({ aim: "start" }))).toMatchObject({ design: "stage" });
    expect(ask(couple(), estate({ aim: "finish" }))).toMatchObject({ design: "will" });
    expect(ask(couple(), estate())).toBeNull();
    expect(ask(couple(), estate({ aim: "last" }, []))).toBeNull();
  });

  it("finds what needs a trust even when they want to be done, and says so", () => {
    const needs = (plan: Partial<EstatePlan>, relatives = family) => ask(couple(), estate({ aim: "finish", ...plan }, relatives))!;
    expect(needs(keep).design).toBe("stage");
    expect(needs({ blended: true }).design).toBe("stage");
    expect(needs({}, [rel("Kid", "child", 9)]).why.join()).toContain("Kid is under 18");
    expect(needs({}, [rel("Kit", "child", 40, { benefits: true })]).design).toBe("stage");
    // Property elsewhere counts, but not on its own: two that count do.
    const alone = needs({});
    expect([alone.design, alone.sure]).toEqual(["will", "close"]);
    expect(alone.why.join()).toContain("North Carolina");
    expect(needs({ matters: { sam: ["court"] } }).design).toBe("stage");
  });

  it("won't carry on what is too small to, wait for people already grown, or hold what goes to charity", () => {
    const small = couple({ savings: { ...couple().savings, accounts: [account("c", "cash", "joint", 100_000)] }, assets: [], policies: [] });
    expect(ask(small, estate({ aim: "last" }))).toMatchObject({ design: "stage", sure: "close" });
    expect(ask(small, estate({ aim: "start" }, [rel("Ann", "child", 41)]))!.design).toBe("will");
    expect(ask(couple(), estate({ aim: "last", heirs: { first: ["Fund"], backup: [] } }, [rel("Fund", "charity", null)]))!.design).toBe("will");
  });

  it("says how old they'd be, calls a trust a close call for someone who wants it simple, and raises estate tax only near the limit", () => {
    const long = ask(couple(), estate({ aim: "last", matters: { sam: ["simple"] } }))!;
    expect(long.why.join()).toContain("Maya would be about 61 and Owen would be about 56");
    expect(long.sure).toBe("close");
    expect(asides(situationOf(couple(), estate({ aim: "last" }), YEAR), estate({ aim: "last" }), "long").at(-1)).toMatch(/^Not a reason/);
    const rich = couple({ assets: [asset("house", "home", "joint", 28_000_000)] });
    expect(asides(situationOf(rich, estate({ aim: "last" }), YEAR), estate({ aim: "last" }), "long").at(-1)).toMatch(/^Ask about federal estate tax/);
    // Under the limit today, and over it by the end of a long life.
    const whole = JSON.parse(JSON.stringify({ ...samplePlan(), synthetic: false, setupDone: true })) as Raw;
    const { household, freedom } = splitPlan({ ...whole, savings: { ...(whole.savings as Raw), balance: 18_000_000 } });
    const e = estate({ aim: "last" });
    expect(asides(situationOf(household as unknown as Household, e, YEAR, freedom, new Date(YEAR, 5, 1)), e, "long").at(-1)).toMatch(/could become one/);
  });

  it("tells a couple who aren't married what the law leaves a partner", () => {
    expect(ask(couple(), estate({ aim: "finish" }, family, false))!.why.join()).toContain("aren't married");
    expect(ask(couple(), estate({ aim: "finish" }))!.why.join()).not.toContain("married");
  });

  it("doesn't call two places elsewhere different states when it can't know", () => {
    const h = couple({ state: "other", assets: [asset("cabin", "property", "joint", 9, "other"), asset("lot", "property", "joint", 9, "")] });
    expect(factorsOf(situationOf(h, estate(), YEAR), estate())).toEqual([]);
  });
});

describe("what goes in, who runs it and the terms", () => {
  const places = (h: Household, e: Estate) => { const s = situationOf(h, e, YEAR); return Object.fromEntries(s.things.map((t) => [t.key.split(":")[1], placeOf(t, s, e).place])); };

  it("never suggests moving retirement money, and leaves a married couple's Florida home for later", () => {
    expect(places(couple(), estate())).toEqual({ k: "form", ira: "form", b: "in", c: "form", house: "later", retreat: "in", life: "form" });
    expect(places(couple(), estate({}, family, false)).house).toBe("in");
    const s = situationOf(couple(), estate(), YEAR);
    expect(placesFor(s.things.find((t) => t.key === "account:k")!, s).find((o) => o.place === "in")).toMatchObject({ warn: true });
  });

  it("warns before a married couple in Florida moves an account they own together, and suggests it only when part must lock", () => {
    const options = (h: Household, plan: Partial<EstatePlan> = {}, married = true) => { const s = situationOf(h, estate(plan, family, married), YEAR); return placesFor(s.things.find((t) => t.key === "account:b")!, s); };
    const locked = options(couple());
    expect(locked[0]).toMatchObject({ place: "in" });
    expect(locked[0].why).toMatch(/ask your attorney before you move it.*courts disagree/);
    const free = options(couple(), { terms: { first: "all" } });
    expect(free[0]).toMatchObject({ place: "form" });
    expect(free.find((o) => o.place === "in")).toMatchObject({ warn: true });
    // Nothing to lose: another state, not married, or one person's own.
    const own = couple({ savings: { ...couple().savings, accounts: [account("b", "brokerage", "sam", 350_000)] } });
    for (const o of [options(couple({ state: "NC" })), options(couple(), {}, false), options(own)]) expect(o[0].why).toMatch(/^Change the owner's name/);
  });

  it("tells them to ask before moving it, on the list and in the attorney's questions", () => {
    const s = situationOf(couple(), estate(), YEAR);
    const todo = (e: Estate) => { const x = situationOf(couple(), e, YEAR); return stepsFor(x, couple(), e, "long").flatMap((g) => g.steps).find((t) => t.id === "move-account:b")!.why; };
    expect(todo(estate())).toMatch(/^Ask the attorney first/);
    expect(todo(estate({ places: { "account:b": "form" } }))).toMatch(/A new form, not a transfer/);
    expect(questionsFor(s, estate(), "long").join(" ")).toMatch(/protection from what only one of us owes/);
    expect(questionsFor(s, estate(), "will").join(" ")).not.toMatch(/only one of us owes/);
  });

  it("puts one person's cash in, since nobody else could reach it", () => {
    const h = couple({ people: [couple().people[0]], savings: { ...couple().savings, accounts: [account("c", "cash", "sam", 9)] }, assets: [], policies: [] });
    expect(places(h, estate({}, family, null))).toEqual({ c: "in" });
  });

  it("suggests someone who doesn't inherit, a company to follow in a long trust, and never who raises a child", () => {
    const who = (relatives: Relative[], d: Design, plan: Partial<EstatePlan> = {}) => { const e = estate(plan, relatives); const s = situationOf(couple(), e, YEAR); return Object.fromEntries(rolesFor(s, e, d).map((r) => [r.role, roleOf(r, e)])); };
    expect(who(family, "long")).toMatchObject({ first: "Dana", next: COMPANY, ill: "Dana", health: null });
    expect(who(family, "stage").next).toBe("Maya");
    expect(who([rel("Owen", "child", 22)], "long")).toMatchObject({ first: COMPANY });
    expect(who([rel("Kid", "child", 5), rel("Dana", "sibling", 54)], "stage")).toMatchObject({ guardian: null, guardianNext: null });
    // A child of unknown age may be too young to be in charge of anything.
    expect(who([rel("Max", "child", null)], "stage")).toMatchObject({ first: COMPANY, ill: null });
    // Whoever is chosen first is never also the backup.
    expect(who(family, "stage", { roles: { first: "Maya", next: "Maya" } })).toMatchObject({ first: "Maya", next: "Dana" });
  });

  it("asks only the terms the plan needs", () => {
    const ids = (d: Design, plan: Partial<EstatePlan> = {}, h = couple()) => { const e = estate(plan); return termsFor(situationOf(h, e, YEAR), e, d).map((t) => t.id); };
    expect(ids("will")).toEqual([]);
    expect(ids("long", keep)).toEqual(["first", "gift", "pay", "extra", "purpose", "invest", "replace", "keepFor", "sell", "proceeds", "child", "end", "fix"]);
    expect(ids("stage")).toEqual(["first", "gift", "ages", "purpose", "child", "fix"]);
    expect(ids("long", { ...keep, places: { "asset:retreat": "out" } })).not.toContain("sell");
    expect(ids("stage", {}, couple({ people: [couple().people[0]] }))).not.toContain("gift");
  });

  it("lets them say nothing about what it's for, unless someone decides their own payments", () => {
    const purpose = (d: Design, terms: EstatePlan["terms"] = {}) => { const e = estate({ terms }); return termsFor(situationOf(couple(), e, YEAR), e, d).find((t) => t.id === "purpose"); };
    expect(purpose("long")!.suggested).toBe("open");
    expect(purpose("stage")!.suggested).toBe("hems");
    expect(purpose("long", { extra: "own" })).toBeUndefined();
  });

  it("keeps a figure tried on What if as one of the choices", () => {
    const e = estate({ terms: { gift: "15" } });
    const gift = termsFor(situationOf(couple(), e, YEAR), e, "long").find((t) => t.id === "gift")!;
    expect(termOf(gift, e)).toMatchObject({ value: "15", label: "15% of the savings" });
  });
});

describe("a life on each plan", () => {
  const still = { growth: 0, draw: 0 };

  it("neither makes nor loses money", () => {
    for (const d of ["will", "stage", "long"] as const)
      for (const plan of [{}, keep, { ...keep, terms: { gift: "30" } }, { terms: { first: "all" } }]) {
        const r = run(couple(), estate({ ...plan, roles: { first: "Dana" } }), d, { ...still, y1: 0, y2: 0 });
        expect(r.gift + r.passed + r.tax + r.fund + (r.kept ? 450_000 : 0), `${d} ${JSON.stringify(plan)}`).toBeCloseTo(3_180_000, 0);
        expect(r.gets.reduce((a, x) => a + x.amount, 0)).toBeCloseTo(r.passed, 0);
      }
  });

  it("locks only the share of whoever died, the place first", () => {
    // Sam's half of the retreat and investments, and his insurance: 225 + 175 + 500.
    const sam = run(couple(), estate(keep), "long", { ...still, y1: 0, y2: 5, first: "sam" });
    expect([sam.locked, sam.free, sam.placeSafe]).toEqual([900_000, 2_280_000, 1]);
    // Riley's half alone is worth less than the retreat, so some of it isn't covered.
    const riley = run(couple(), estate(keep), "long", { ...still, y1: 0, y2: 5, first: "riley" });
    expect(riley.locked).toBe(400_000);
    expect(riley.placeSafe).toBeCloseTo(400 / 450);
    expect(run(couple(), estate({ terms: { first: "all" } }), "long", { ...still, y1: 0 }).locked).toBe(0);
  });

  it("shows what a new marriage could take on each plan", () => {
    const again = { ...still, y1: 0, y2: 5, again: true };
    const will = run(couple(), estate(keep), "will", again);
    expect([will.passed, will.lostAgain, will.placeLost]).toEqual([0, 3_180_000, true]);
    const long = run(couple(), estate(keep), "long", again);
    expect(long.lostAgain).toBe(2_280_000);
    expect(long.kept).toBe(true);
  });

  it("protects from a divorce only what is still in trust", () => {
    const split = { ...still, split: true };
    expect(run(couple(), estate(), "long", split).lostSplit).toBe(0);
    // Long lives: the ages are past, so a trust that finishes has nothing left to protect.
    expect(run(couple(), estate(), "stage", split).inTrust).toBe(0);
    expect(run(couple(), estate(), "stage", split).lostSplit).toBeGreaterThan(0);
    // Both die now: Owen, 22, has nothing in his own hands yet.
    expect(run(couple(), estate(), "stage", { ...still, y1: 0, y2: 0 }).inTrust).toBeGreaterThan(0);
  });

  it("counts a trust someone can empty as theirs, and one that only pays on request like any other", () => {
    const split = { ...still, split: true };
    const alone = run(couple(), estate({ terms: { extra: "alone" } }), "long", split);
    expect(alone.lostSplit).toBeGreaterThan(0);
    expect(run(couple(), estate({ terms: { pay: "none" } }), "long")).toEqual(run(couple(), estate(), "long"));
  });

  it("holds the share of someone on benefits in every trust, and hands a charity its share at once", () => {
    const e = estate({}, [rel("Kit", "child", 40, { benefits: true }), rel("Fund", "charity", null)]);
    const r = run(couple(), { ...e, plan: { ...e.plan, heirs: { first: ["Kit", "Fund"], firstShares: [75, 25], backup: [] } } }, "stage", { ...still, y1: 0, y2: 0 });
    // Kit's share is after the income tax a charity doesn't owe.
        expect(r.inTrust / (r.passed + r.tax)).toBeCloseTo(0.75 - r.tax / (r.passed + r.tax));
    expect(r.gets.find((g) => g.id === "Fund")!.amount).toBeCloseTo(3_180_000 * 0.25);
  });

  it("says when savings run out, and that giving early brings it nearer", () => {
    expect(run(couple(), estate(), "long").ranOut).toBeNull();
    const tight = { draw: 100_000, growth: 0.02, y1: 10, y2: 34 };
    const none = run(couple(), estate(), "long", tight);
    const early = run(couple(), estate(), "long", tight, { gift: 30 });
    expect(early.ranOut).not.toBeNull();
    expect(early.ranOut!).toBeLessThan(none.ranOut ?? 99);
    expect(early.years.every((y) => y.own >= 0 && y.locked >= 0)).toBe(true);
  });

  it("sets aside enough to keep the place for the years asked", () => {
    for (const keepFor of [0, 10, 30]) expect(run(couple(), estate(keep), "long", {}, { keepFor }).fundYears).toBe(Math.min(AFTER, keepFor));
    expect(upkeepFund(14_000, 30, 0.03)).toBeCloseTo(274_406, 0);
    expect(upkeepFund(10, 5, 0)).toBe(50);
  });

  it("works for one person, and for someone whose age isn't known", () => {
    const h = couple({ people: [couple().people[0]], assets: [], policies: [], savings: { ...couple().savings, accounts: [account("b", "brokerage", "sam", 100)] } });
    const r = run(h, estate({}, [rel("Ann", "child", null)], null), "stage", still);
    expect([r.locked, r.gift, Math.round(r.passed), r.inTrust]).toEqual([0, 0, 100, 0]);
  });

  it("has nothing to say about nothing, without a wrong number", () => {
    const h = couple({ assets: [], policies: [], savings: { ...couple().savings, accounts: [] } });
    for (const d of ["will", "stage", "long"] as const) expect(JSON.stringify(run(h, estate({}, []), d, { again: true, split: true, care: true }))).not.toMatch(/NaN|Infinity/);
  });
});

describe("life cover and heirs' tax", () => {
  it("doesn't count cover that has ended by then, or what inflation takes from it", () => {
    const h = couple({ policies: [{ id: "life", name: "life", insured: "sam", kind: "term", benefit: 500_000, premium: 0, ends: { type: "year", year: YEAR + 10 } }] });
    const locked = (y1: number) => run(h, estate(), "long", { growth: 0, draw: 0, y1, y2: y1 + 5, first: "sam" }).locked;
    expect(locked(0) - locked(12)).toBeCloseTo(500_000, 0);
    expect(locked(9) - locked(12)).toBeCloseTo(500_000 / 1.03 ** 9, 0);
  });

  it("takes income tax from retirement accounts and not from anything else", () => {
    const now = { growth: 0, draw: 0, y1: 0, y2: 0 };
    const all = run(couple(), estate(), "will", now);
    // Two people emptying $650,000 each over ten years, on top of $100,000 of their own: about 24%.
    expect(all.tax / 1_300_000).toBeCloseTo(0.238, 2);
    const none = couple({ savings: { ...couple().savings, accounts: [account("b", "brokerage", "joint", 350_000)] } });
    expect(run(none, estate(), "will", now).tax).toBe(0);
  });
});

describe("beside a freedom plan", () => {
  const today = new Date(YEAR, 5, 1);
  const raw = () => JSON.parse(JSON.stringify({ ...samplePlan(), synthetic: false, setupDone: true })) as Raw;
  const kids = [rel("Sky", "child", 17), rel("Kit", "child", 21)];
  const joined = (more: Raw = {}, plan: Partial<EstatePlan> = {}) => {
    const whole = { ...raw(), ...more };
    const { household, freedom } = splitPlan(whole);
    const e = estate({ matters: { "person-1": ["keep"] }, ...plan }, kids);
    const s = situationOf(household as unknown as Household, e, YEAR, freedom, today);
    return { s, e, whole, go: (life: Partial<Life> = {}, tried = {}, d: Design = "long") => live(s, e, d, { ...usualLife(s), ...life }, tried) };
  };

  it("gives the freedom app's own answer for the life it plans", () => {
    const { whole, go } = joined();
    const kumiren = project(normalizePlan(whole), { today, runs: 0, skipEarliest: true });
    const r = go();
    expect(r.core).toBeCloseTo(kumiren.onPlan.coreCoverage, 1);
    expect(r.ranOut! + YEAR).toBeCloseTo(kumiren.depletion! / 12, -0.4);
  });

  it("gives the freedom app's own answer when one of them dies early", () => {
    const { s, whole, go } = joined();
    const plan = normalizePlan(whole);
    const age = 60;
    const start = YEAR * 12 + 5;
    const y1 = Math.round((plan.people[0].birthYear * 12 + plan.people[0].birthMonth - 1 + age * 12 - start) / 12);
    const theirs = earlyDeathCheck(plan, { person: 0, age, spending: 0.7, pay: plan.people[0].workIncome }, today).survivor;
    expect(go({ first: s.people[0].id, y1 }).core).toBeCloseTo(theirs.onPlan.coreCoverage, 1);
  });

  it("plans for a place they mean to buy, and doesn't count it before they do", () => {
    const { s, go } = joined();
    expect(s.place).toMatchObject({ label: "NC mountain retreat", value: 650_000 });
    expect(s.total).toBe(s.things.reduce((a, t) => a + t.value, 0));
    expect(s.upkeep).toBe(16_000);
    expect(go({ y1: 0, y2: 0 })).toMatchObject({ place: 0, kept: false, core: null });
    expect(go().place).toBe(650_000);
  });

  it("shows what giving something early does to whoever is left", () => {
    const { go } = joined();
    const early = { first: "person-1", y1: 1 };
    const none = go(early);
    const gave = go(early, { gift: 30 });
    expect(gave.gift).toBeGreaterThan(100_000);
    expect(gave.core!).toBeLessThan(none.core!);
    expect(go({ ...early, spend: 0.7 }).core!).toBeGreaterThan(none.core!);
    expect(go({ ...early, spend: 0.7, care: true }).savings).toBeLessThan(go({ ...early, spend: 0.7 }).savings);
  });

  it("isn't used until it's set up, and one that doesn't fit is left out rather than guessed at", () => {
    expect(joined({ setupDone: false }).s).toMatchObject({ money: { own: false }, planned: [] });
    const { household, freedom } = splitPlan(raw());
    const short = { ...household, people: (household.people as Raw[]).slice(0, 1) } as unknown as Household;
    expect(situationOf(short, estate(), YEAR, freedom, today).money?.own).toBe(false);
  });

  it("never gives a wrong number, whatever the life", () => {
    const { go } = joined();
    for (const y1 of [0, 1, 9, 30]) for (const gap of [0, 1, 25]) for (const d of ["will", "stage", "long"] as const) {
      const r = go({ y1, y2: y1 + gap, care: true, again: true, split: true }, { gift: 20 }, d);
      expect(JSON.stringify(r), `${y1} ${gap} ${d}`).not.toMatch(/NaN|Infinity/);
      expect(r.years.every((y) => y.own >= -1 && y.locked >= -1 && y.trust >= 0 && y.hands >= 0)).toBe(true);
    }
  });
});

describe("after a death", () => {
  const steps = (plan: Partial<EstatePlan>, d: Design, after: string, relatives = family, h = couple(), married: boolean | null = true, signed = true) => {
    let e = estate({ design: d, ...plan }, relatives, married);
    // Signed, and everything moved where the plan puts it: each step confirmed in turn, as they would.
    if (signed) for (let round = 0; round < 3; round++) for (const x of stepsFor(situationOf(h, e, YEAR), h, e, d).flatMap((g2) => g2.steps)) if (x.record && x.state !== "done" && x.state !== "wait") e = confirmed(e, x, "2026-12-01", situationOf(h, e, YEAR), d);
    const g = guideAfter(situationOf(h, e, YEAR), e, d, after);
    return { ...g, all: Object.fromEntries(g.stages.flatMap((x) => x.steps).map((x) => [x.id, x])) };
  };

  it("counts deadlines to the right day", () => {
    const day = (d: Date | null) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
    expect(day(dueOn({ words: "", months: 9 }, "2026-05-31"))).toBe("2027-2-28");
    expect(day(dueOn({ words: "", months: 24 }, "2028-02-29"))).toBe("2030-2-28");
    expect(day(dueOn({ words: "", days: 10 }, "2026-12-25"))).toBe("2027-1-4");
    expect(day(dueOn({ words: "", april: true }, "2026-01-02"))).toBe("2027-4-15");
    expect(dueOn({ words: "By December 31" }, "2026-01-02")).toBeNull();
  });

  it("speaks to whoever is left, about what the one who died owned", () => {
    const g = steps(keep, "long", "sam");
    expect(g.reader).toBe("Riley");
    expect(g.all.insurance.why).toMatch(/^Life\./);
    expect(g.all.accounts.why).toMatch(/treat them as your own/);
    expect(g.all.trust.why).toMatch(/Sam's part locks now.*goes in the locked part first/);
    // Riley's own account, and what they own together, need nothing done to them.
    expect(g.all.accounts.why).not.toMatch(/\bira\b/i);
    expect(g.all.court).toBeUndefined();
    expect(steps(keep, "long", "riley").all.insurance).toBeUndefined();
  });

  it("tells whoever is in charge what to do once both have died", () => {
    const g = steps(keep, "long", LAST);
    expect(g.reader).toBe("Dana");
    expect(g.all.accounts.why).toMatch(/tenth year/);
    expect(g.all.trust.text).toBe("Dana takes over the trust");
    expect(g.all).not.toHaveProperty("rights");
    // Everything is in the trust or paid to it, until they leave the everyday account out of both.
    expect(g.all).not.toHaveProperty("court");
    expect(steps({ ...keep, places: { "account:c": "out" } }, "long", LAST).all.court.why).toMatch(/^C isn't covered/);
    const wills = steps({}, "will", LAST);
    expect(wills.all).not.toHaveProperty("trust");
    expect(wills.all.court.why).toMatch(/North Carolina needs its own/);
    expect(steps({}, "will", LAST, [...family, rel("Kit", "child", 9)]).all).toHaveProperty("children");
  });

  it("ends a health savings account for anyone but a husband or wife, and never offers ten years for it", () => {
    const h = couple({ savings: { ...couple().savings, accounts: [account("h", "hsa" as "401k", "sam", 40_000)] } });
    expect(steps(keep, "long", "sam", family, h).all.hsa).toMatchObject({ text: "Move Sam's health savings account to your name" });
    for (const g of [steps(keep, "long", LAST, family, h), steps(keep, "long", "sam", family, h, false)]) {
      expect(g.all.hsa.why).toMatch(/income tax on it that year/);
      expect(g.all).not.toHaveProperty("accounts");
    }
  });

  it("finishes filling the trust: whoever is left moves the home in, then what both owned is collected", () => {
    expect(steps(keep, "long", "sam").all["move-in"].text).toMatch(/House|house/);
    expect(steps(keep, "long", "sam").all).not.toHaveProperty("collect");
    expect(steps(keep, "long", LAST).all.collect.text).toBe("Ask for c to be paid to the trust");
    expect(steps(keep, "long", LAST).all).not.toHaveProperty("move-in");
    // Wills have no trust to fill, and what isn't signed is never mentioned.
    for (const g of [steps({}, "will", "sam"), steps(keep, "long", "sam", family, couple(), true, false)]) for (const id of ["collect", "move-in"]) expect(g.all).not.toHaveProperty(id);
  });

  it("says what is lost by moving first, by filing nothing, and by not having been married", () => {
    const order = steps(keep, "long", "sam").stages.flatMap((x) => x.steps).map((x) => x.id);
    for (const id of ["insurance", "accounts"]) expect(order.indexOf("refuse")).toBeLessThan(order.indexOf(id));
    // Part of the trust locks: the return matters even when no tax is due. Nothing locks: Florida still wants its notice.
    expect(steps(keep, "long", "sam").all["estate-tax"].why).toMatch(/no new tax value/);
    const open = steps({ ...keep, terms: { first: "all" } }, "long", "sam").all;
    expect(open["estate-tax"].why).not.toMatch(/locked/);
    expect(open).toHaveProperty("court-notice");
    expect(open).not.toHaveProperty("notice");
    expect(steps(keep, "long", "sam").all).not.toHaveProperty("court-notice");
    // Half of a home two unmarried people own may belong to someone else.
    expect(steps(keep, "long", "sam", family, couple(), false).all.shared.why).toMatch(/Sam's half is yours only if/);
    expect(steps(keep, "long", "sam").all).not.toHaveProperty("shared");
    // A husband's or wife's medical bills, in North Carolina only.
    expect(steps(keep, "long", "sam", family, couple({ state: "NC" })).all.fraud.why).toMatch(/medical bills/);
    expect(steps(keep, "long", "sam").all.fraud.why).not.toMatch(/medical bills/);
  });

  it("gives a husband's or wife's rights only to one, and each state's own rules", () => {
    const g = steps(keep, "long", "sam", family, couple(), false);
    expect(g.all).not.toHaveProperty("rights");
    expect(g.all).not.toHaveProperty("benefits");
    expect(g.all.accounts.why).toMatch(/tenth year/);
    expect(g.all["income-tax"].why).not.toMatch(/together/);
    expect(steps(keep, "long", "sam").all.will.due).toMatchObject({ days: 10 });
    expect(steps(keep, "long", "sam", family, couple({ state: "NC" })).all.rights.why).toContain("$60,000");
    const other = steps(keep, "long", "sam", family, couple({ state: "OH" }));
    expect(other.all.will.due).toBeUndefined();
    expect(other.all).not.toHaveProperty("rights");
  });

  it("asks who to call and where things are, about what this plan holds and who it names", () => {
    const asks = (h: Household, d: Design) => { const e = estate(keep, family); return startAsks(situationOf(h, e, YEAR), e, d); };
    const [people, papers] = asks(couple(), "long").map((g) => g.asks);
    expect([...people, ...papers].filter((a) => a.first).map((a) => a.id)).toEqual(["call", "attorney", "originals"]);
    const dana = people.find((a) => a.id === "job:Dana")!;
    expect(dana).toMatchObject({ label: "Dana", kind: "phone" });
    expect(papers.map((a) => a.id)).toEqual(expect.arrayContaining(["policies", "deeds"]));
    const bare = asks(couple({ assets: [], policies: [] }), "will")[1].asks.map((a) => a.id);
    expect(bare).not.toContain("policies");
    expect(bare).not.toContain("deeds");
    // Someone already named needs only a number; a number alone doesn't say who the attorney is.
    expect(answered(dana, { "job:Dana": { what: "", phone: "555" } })).toBe(true);
    expect(answered(people.find((a) => a.id === "attorney")!, { attorney: { what: " ", phone: "555" } })).toBe(false);
  });

  it("keeps the answers, and drops the number of someone no longer listed", () => {
    const start = { attorney: { what: "Pat Lee", phone: "555" }, "job:Dana": { what: "", phone: "556" }, "job:Gone": { what: "", phone: "557" }, tax: { what: "", phone: "" }, money: "x" };
    const saved = normalizeEstate({ ...estate(), plan: { ...emptyEstatePlan(), start } }, couple());
    expect(saved.plan.start).toEqual({ attorney: { what: "Pat Lee", phone: "555" }, "job:Dana": { what: "", phone: "556" } });
  });

  it("goes by the papers there are until the plan is signed", () => {
    const now = (document: "trust" | "will" | "none" | null, after = "sam") => {
      const e: Estate = { ...estate({ ...keep, design: "long" }), wills: document ? { sam: { ...emptyWill(), document } } : {} };
      const g = guideAfter(situationOf(couple(), e, YEAR), e, "long", after);
      return { ...g, text: JSON.stringify(g.stages), all: Object.fromEntries(g.stages.flatMap((x) => x.steps).map((x) => [x.id, x])) };
    };
    for (const document of ["trust", "will", "none", null] as const) for (const after of ["sam", LAST]) {
      const g = now(document, after);
      // Nothing the unsigned plan says: who runs it, what locks, whose trust.
      expect(g.text, `${document} ${after}`).not.toMatch(/Dana|locks now, and has|their own trust|Maya and Owen/);
    }
    expect(now("trust").all.trust.text).toBe("Ask the attorney what the trust does now");
    expect(now("will").all).not.toHaveProperty("trust");
    expect(now("none").all.attorney.why).toMatch(/state law/);
    expect(now(null).all.will.text).toBe("Look for Sam's will or trust");
  });

  it("is there for someone who never made a plan", () => {
    const e = estate({}, []);
    const g = guideAfter(situationOf(couple(), e, YEAR), e, "will", "sam");
    expect(g.stages[0].steps.length).toBeGreaterThan(2);
    expect(JSON.stringify(g.stages)).toMatch(/Social Security/);
  });

  it("reads as written for every household", () => {
    const one = couple({ people: [couple().people[0]], assets: [], policies: [], savings: { ...couple().savings, accounts: [account("k", "401k", "sam", 900_000)] } });
    for (const h of [couple(), one, couple({ assets: [], policies: [], savings: { ...couple().savings, accounts: [] } })]) for (const d of ["will", "stage", "long"] as const) for (const people of [family, []]) {
      const s = situationOf(h, estate({}, people), YEAR);
      for (const after of deathsOf(s)) {
        const g = guideAfter(s, estate({}, people), d, after);
        const ids = g.stages.flatMap((x) => x.steps).map((x) => x.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(JSON.stringify(g.stages)).not.toMatch(/undefined|NaN|null|  |\. \.|: \.|"\. /);
      }
    }
  });
});

describe("what could mislead", () => {
  const helpedFamily = [rel("Maya", "child", 27), rel("Ellis", "child", 30, { benefits: true }), rel("Dana", "sibling", 54)];
  const rowsOf = (plan: Partial<EstatePlan>, relatives = family, h = couple()) => { const e = estate(plan, relatives); return Object.fromEntries(compare(situationOf(h, e, YEAR), e).map((r) => [r.about, r.says])); };

  it("never says a will protects anything from a divorce, even with nothing left", () => {
    const poor = couple({ assets: [], policies: [], savings: { ...couple().savings, accounts: [account("c", "cash", "joint", 0)] } });
    const row = Object.entries(rowsOf({ aim: "last" })).find(([k]) => /divorces/.test(k))![1];
    expect(row.will.mark).toBe("costs");
    expect(row.long.mark).toBe("good");
    expect(Object.keys(rowsOf({ aim: "last" }, family, poor)).join()).not.toMatch(/divorces/);
    const alone = Object.entries(rowsOf({ aim: "last", terms: { extra: "alone" } })).find(([k]) => /divorces/.test(k))![1];
    expect(alone.long.mark).toBe("costs");
  });

  it("never pays someone on SSI or Medicaid like the others", () => {
    const rows = rowsOf({ aim: "last" }, helpedFamily);
    // The one at the end of long lives: what they'd get today has a row of its own.
    const at = (who: string) => Object.keys(rows).find((k) => k.startsWith(`${who}, if you both live`) || k.startsWith(`${who}, if Sam lives`) || k.startsWith(`${who}, if Riley lives`))!;
    expect(rows[at("What Ellis gets")].long.text).toMatch(/special needs trust.*No regular payments/);
    expect(rows[at("What Maya gets")].long.text).toMatch(/a year/);
    const e = estate({ aim: "last" }, helpedFamily);
    const s = situationOf(couple(), e, YEAR);
    const says = (x: Estate, d: Design) => termsFor(s, x, d).map((t) => termOf(t, x).says);
    expect(says(e, "long")).toContain("Pay each person except Ellis about 4% of their share every year.");
    expect(says(e, "stage").join()).toMatch(/Hold Ellis's share in a special needs trust/);
    expect(advise(s, e)!.summary).toMatch(/Ellis's share goes in a special needs trust/);
    // With only Ellis, there is nobody to pay regularly.
    const only = estate({ aim: "last" }, [helpedFamily[1], helpedFamily[2]]);
    expect(termsFor(situationOf(couple(), only, YEAR), only, "long").map((t) => t.id)).not.toContain("pay");
  });

  it("answers a life for the person it happens to", () => {
    const say = (r: Partial<Outcome>, life: Partial<Life>, h = couple()) => {
      const s = situationOf(h, estate({}), YEAR);
      return answerOf(s, { ...live(s, estate({}), "long", { ...usualLife(s), ...life }), ...r });
    };
    const sam = { first: "sam", y1: 10, y2: 30 };
    expect(say({ ranOut: 8 }, sam)).toEqual({ holds: false, text: "The money would run out in 8 years, while you're both living." });
    expect(say({ ranOut: 15 }, sam).text).toBe("Riley's money would run out at 71, 5 years after Sam dies.");
    const lasts = say({ ranOut: null, savings: 500_000 }, { ...sam, draw: 0 });
    expect(lasts).toEqual({ holds: true, text: "Riley's savings would last, with $500,000 left at 86." });
    // What is locked can outlast what Riley controls, and that isn't the same as being fine.
    const years = Array.from({ length: 61 }, (_, i) => ({ own: i < 20 ? 100 : 0, property: 0, locked: 100, place: 0, trust: 0, hands: 0 }));
    expect(say({ ranOut: null, savings: 500_000, years }, sam).text).toMatch(/own savings would last to 76\. After that the locked part/);
  });

  it("holds the share of someone on SSI or Medicaid in trust under every kind of plan", () => {
    const e = estate({ aim: "last" }, [rel("Ellis", "child", 30, { benefits: true })]);
    const s = situationOf(couple(), e, YEAR);
    for (const d of ["will", "stage", "long"] as const) { const r = live(s, e, d, usualLife(s)); expect(r.inTrust, d).toBeCloseTo(r.passed, 0); }
  });

  it("asks someone to do the job there really is", () => {
    const asks = (d: Design, roles: Role[] = ["first"]) => { const e = estate({}); return beforeYes(situationOf(couple(), e, YEAR), e, d, roles).join(" "); };
    expect(asks("long")).toMatch(/decades.*trust company/);
    expect(asks("stage")).toMatch(/about 13 years/);
    expect(asks("will")).toMatch(/about a year/);
    expect(asks("long", ["health"])).not.toMatch(/decades|records/);
  });
});

describe("a saved plan", () => {
  it("is added to an estate saved before there was one, losing nothing", () => {
    const { plan: _new, ...old } = { ...estate(), setupDone: true, wills: { sam: { document: "will" as const, held: true, first: ["Maya"], backup: [] } }, routes: { "account:k": { by: "form" as const, first: ["riley"], backup: ["Maya"] } } };
    const now = normalizeEstate(JSON.parse(JSON.stringify(old)), couple());
    expect(now).toEqual({ ...old, plan: emptyEstatePlan() });
  });

  it("comes back as it was, and forgets whoever is no longer there", () => {
    const plan: EstatePlan = { ...emptyEstatePlan(), aim: "last", matters: { sam: ["keep"] }, worries: { sam: "The retreat" }, blended: false, heirs: { first: ["Maya", "Owen"], firstShares: [60, 40], backup: ["Dana"] }, keep: "asset:retreat", upkeep: 14_000, design: "long", places: { "asset:retreat": "out" }, roles: { first: "Dana", next: COMPANY }, terms: { pay: "3.5" }, agreed: ["in"], steps: { trust: { seen: "2026-11-30" } }, done: ["after:sam:will"], letter: "Dear both", reviewed: "2026-12-01" };
    expect(normalizeEstate(JSON.parse(JSON.stringify(estate(plan))), couple()).plan).toEqual(plan);
    const gone = normalizeEstate(estate(plan, [rel("Maya", "child", 27)]), couple({ assets: [] })).plan;
    expect(gone).toMatchObject({ heirs: { first: ["Maya"], backup: [] }, roles: { next: COMPANY } });
    // Something the freedom plan buys later isn't among the facts: what was said about it stays, and an old one is passed over.
    expect(situationOf(couple({ assets: [] }), { ...estate(), plan: { ...plan, matters: { sam: ["keep"] } } }, YEAR).place).toBeNull();
    expect(gone.heirs).not.toHaveProperty("firstShares");
  });

  it("keeps an earlier answer about who controls a share, as the two answers it became", () => {
    const terms = (old: Record<string, string>) => normalizeEstate({ ...estate(), plan: { terms: old } }, couple()).plan.terms;
    expect(terms({ join: "never", purpose: "any" })).toEqual({ extra: "ask", invest: "trustee", purpose: "open" });
    expect(terms({ join: "alone", pay: "3" })).toEqual({ extra: "alone", invest: "them", pay: "3" });
    expect(terms({ join: "30" })).toEqual({});
  });

  it("reads nonsense as nothing said", () => {
    const bad = normalizeEstate({ ...estate(), plan: { aim: "x", matters: { sam: ["keep", "x", "peace", "court", "simple"] }, terms: 4, design: 1, upkeep: -4, reviewed: "soon", roles: { first: "nobody" } } }, couple()).plan;
    expect(bad).toEqual({ ...emptyEstatePlan(), matters: { sam: ["keep", "peace", "court"] } });
  });
});

describe("what follows from a plan", () => {
  const setup = (plan: Partial<EstatePlan>, relatives = family, h = couple()) => { const e = estate(plan, relatives); return { s: situationOf(h, e, YEAR), e, h }; };
  const ids = ({ s, e, h }: ReturnType<typeof setup>, d: Design) => stepsFor(s, h, e, d).flatMap((g) => g.steps.map((t) => t.id));

  it("compares the same life on each, fact by fact", () => {
    const { s, e } = setup(keep);
    const rows = compare(s, e);
    expect(rows.map((r) => r.about.replace(/, (after|if you both live|if Sam lives|if Riley lives).*/, ""))).toEqual(["If one of you is ill", "Court, once you've both died", "If Riley marries again", s.place!.label, "What each person gets, if you both died today", "What each person gets", "If Owen divorces after that", "What it takes"]);
    // An amount at the end of a long life says so, or it reads as today's.
    expect(rows[5].about).toBe(`What each person gets, ${livesTo(s, usualLife(s))}`);
    expect(rows[1].says.will.text).toBe("$1.38M, at today's values, goes through court, in more than one state");
    expect(rows[3].says).toMatchObject({ will: { mark: "costs" }, long: { mark: "good", text: "Kept, with money to run it for 30 years" } });
    expect(rows[6].says).toMatchObject({ stage: { mark: "costs" }, long: { mark: "good" } });
    expect(JSON.stringify(rows)).not.toMatch(/NaN|undefined|null/);
  });

  it("doesn't mark a will down for passing things on outright when a will is the advice", () => {
    const { s, e } = setup(keep);
    const outright = (advised?: Design) => compare(s, e, advised).find((r) => r.about.endsWith("died today"))!.says;
    expect(outright("long").will.mark).toBe("check");
    expect(outright("will")).toMatchObject({ will: { mark: "good" }, long: { mark: "check" } });
  });

  it("lists what to do, and never tells anyone to move a retirement account", () => {
    const long = setup(keep);
    expect(ids(long, "long")).toEqual(expect.arrayContaining(["forms", "ask-Dana", "choose-health", "trust", "wills", "powers", "move-asset:retreat", "move-account:k", "move-asset:house"]));
    expect(ids(long, "long")).toContain("move-account:c");
    expect(ids(setup({ places: { "account:c": "out" } }), "long")).not.toContain("move-account:c");
    expect(ids(setup({ places: { "account:k": "in" } }), "long")).not.toContain("move-account:k");
    expect(ids(long, "will")).not.toContain("trust");
    expect(ids(setup({}, [rel("Kid", "child", 5, { benefits: true })]), "stage")).toEqual(expect.arrayContaining(["choose-guardian", "special"]));
  });

  it("suggests writing about what this plan would leave people wondering", () => {
    const about = (plan: Partial<EstatePlan>, d: Design | null, relatives = family) => { const { s, e } = setup(plan, relatives); return letterTopics(s, e, d); };
    const long = about(keep, "long");
    expect(long.map((t) => t.id)).toEqual(expect.arrayContaining(["why", "charge", "place"]));
    expect(long.map((t) => t.id)).not.toContain("uneven");
    expect(long.find((t) => t.id === "charge")!.start).toContain("Dana");
    expect(about({ heirs: { first: ["Maya", "Owen"], firstShares: [70, 30], backup: [] } }, "will").map((t) => t.id)).toContain("uneven");
    expect(about({}, "stage", [rel("Kit", "child", 40, { benefits: true })]).map((t) => t.id)).toContain("helped");
    // Before there is a plan, nothing claims to explain one.
    expect(about({}, null, []).map((t) => t.id)).toEqual(["love", "hope", "learned", "each", "days", "thanks"]);
    // Each first line is its own, so one added is never mistaken for another.
    expect(new Set(long.map((t) => t.start.trim())).size).toBe(long.length);
  });

  it("asks the attorney only what applies", () => {
    const { s, e } = setup(keep);
    const all = questionsFor(s, e, "long").join(" ");
    expect(all).toMatch(/Florida/);
    expect(all).toMatch(/marital trust/);
    expect(all).toMatch(/divided by value/);
    const one = setup({}, family, couple({ people: [couple().people[0]], assets: [], policies: [], savings: { ...couple().savings, accounts: [] } }));
    expect(questionsFor(one.s, one.e, "will")).toEqual(["What have we missed?"]);
  });
});
