import { describe, expect, it } from "vitest";
import { emptyEstate, emptyWill, normalizeEstate, type Estate, type Relative } from "./estate.ts";
import { termsFor } from "./estateAdvice.ts";
import { guideIll, guideYearly, nextTrial, planFor, trialsFor, tried, trustAsks, type Handbook, type Trial } from "./estateHandbook.ts";
import { COMPANY, emptyEstatePlan, situationOf, type Design, type EstatePlan } from "./estatePlan.ts";
import { confirmed, stepsFor } from "./estateSteps.ts";
import type { Household } from "./household.ts";
import { todosOf } from "./todo.ts";

const YEAR = 2026, TODAY = new Date(2026, 11, 27);
const rel = (id: string, age: number | null, more: Partial<Relative> = {}): Relative => ({ id, name: id, relation: "child", birthYear: age === null ? null : YEAR - age, parent: null, benefits: false, ...more });
const home = (two = true, state = "FL") => ({
  version: 1, synthetic: false, state, sources: {},
  people: [{ id: "sam", name: "Sam", birthYear: 1968, birthMonth: 1 }, ...(two ? [{ id: "riley", name: "Riley", birthYear: 1970, birthMonth: 1 }] : [])],
  savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [{ id: "b", name: "b", provider: "", kind: "brokerage", owner: two ? "joint" : "sam", balance: 400_000 }] },
  assets: [{ id: "house", name: "house", kind: "home", owner: two ? "joint" : "sam", state, value: 500_000, basis: 0, loan: null }],
  policies: [],
}) as unknown as Household;
const people = [rel("Maya", 27), rel("Owen", 22), rel("Dana", 54, { relation: "sibling" })];
const estate = (plan: Partial<EstatePlan> = {}, relatives = people): Estate => ({ ...emptyEstate(), married: true, relatives, plan: { ...emptyEstatePlan(), aim: "last", design: "long", blended: false, roles: { first: "Dana", ill: "Dana", health: "Dana" }, ...plan } });
const at = (h: Household, e: Estate) => situationOf(h, e, YEAR);
const carry = (h: Household, start: Estate, d: Design = "long") => {
  let e = { ...start, wills: Object.fromEntries(h.people.map((p) => [p.id, { ...emptyWill(), document: "trust" as const }])) };
  for (let i = 0; i < 3; i++) for (const x of stepsFor(at(h, e), h, e, d).flatMap((g) => g.steps)) if (x.state !== "done" && x.state !== "wait" && !x.there) e = confirmed(e, x, "2026-12-01", at(h, e), d) as typeof e;
  return e;
};
const words = (g: Handbook) => g.stages.flatMap((x) => [x.title, x.note ?? "", ...x.steps.flatMap((t) => [t.text, t.why])]).join("\n");
const ids = (g: Handbook) => g.stages.flatMap((x) => x.steps.map((t) => t.id));
const find = (all: Trial[], id: string) => all.find((x) => x.id === id)!;

describe("when someone can't manage", () => {
  const ill = (h: Household, e: Estate, which: "one" | "all" = "all", d: Design = "long") => guideIll(at(h, e), e, d, which);
  const signed = (more: Partial<EstatePlan> = {}) => estate({ steps: { powers: { seen: "2026-12-01" } }, ...more });
  it("is written to the one who is well, or to the person named, never both", () => {
    expect(ill(home(), signed(), "one").reader).toBe("whichever of you is well");
    expect(ill(home(), signed()).reader).toBe("Dana");
    expect(ill(home(false), estate({ roles: {} }, [])).reader).toBe("whoever steps in");
    // The person reading is never told to call themselves.
    expect(words(ill(home(), signed()))).not.toMatch(/Call Dana/);
    expect(words(ill(home(), signed({ roles: { ill: "Dana", health: "Maya" }, start: { "job:Maya": { what: "", phone: "555-0109" } } })))).toMatch(/Call Maya, 555-0109/);
  });
  it("sends nobody for papers that aren't signed, and says where the signed ones are", () => {
    for (const which of ["one", "all"] as const) {
      const none = ill(home(), estate(), which);
      expect(ids(none)).not.toContain("banks");
      expect(none.stages[0].steps.map((x) => x.text).join(" ")).not.toMatch(/Take the health papers|Find the power/);
      expect(words(none)).toMatch(/until a court appoints someone/);
      expect(words(ill(home(), signed({ start: { powers: { what: "Blue folder", phone: "" } } }), which)).match(/Blue folder/g)).toHaveLength(2);
    }
  });
  it("doesn't promise an unmarried partner what a husband or wife has", () => {
    const e = { ...estate(), married: false };
    expect(words(ill(home(), e, "one"))).toMatch(/a partner may have to ask/);
    expect(words(ill(home(), estate(), "one"))).toMatch(/husband or wife/);
  });
  it("gives each state its own days for a bank, and no days where we have no law", () => {
    const said = (state: string) => words(ill(home(true, state), signed()));
    expect(said("FL")).toMatch(/about 4 business days/);
    expect(said("NC")).toMatch(/7 business days/);
    expect(said("OH")).not.toMatch(/business days/);
  });
  it("speaks of the trust only once it is signed", () => {
    const h = home(), e = carry(h, estate());
    expect(ids(ill(h, estate()))).not.toContain("takeover");
    expect(ids(ill(h, e))).toContain("takeover");
  });
});

describe("what the trust asks for", () => {
  it("keeps what waits for both deaths apart from what applies before, with nothing left out", () => {
    const e = estate({}, [...people, rel("Ellis", 30, { benefits: true })]);
    const s = at(home(), e), groups = trustAsks(s, e, "long");
    expect(groups.map((g) => g.title)).toEqual(["While one of us is still alive", "After we have both died", "Who can change things"]);
    expect(groups[1].says[0]).toMatch(/Ellis.*never money to them/);
    expect(groups.flatMap((g) => g.says)).toHaveLength(termsFor(s, e, "long").length);
    expect(trustAsks(at(home(false), e), e, "long")[0].title).toBe("After I have died");
  });
});

describe("running the trust each year", () => {
  const year = (e: Estate, d: Design = "long", h = home()) => guideYearly(at(h, e), e, d);
  it("isn't there for wills", () => expect(year(estate({ design: "will" }), "will")).toBeNull());
  it("repeats the terms they chose, never the ones suggested", () => {
    expect(words(year(estate({ terms: { pay: "3" } }))!)).toMatch(/about 3% of their share every year/);
    expect(ids(year(estate({ terms: { pay: "none" } }))!)).not.toContain("pay");
    expect(ids(year(estate({ design: "stage" }), "stage")!)).toContain("ages");
  });
  it("never says to pay someone on benefits, or promises them the regular payment", () => {
    const e = estate({}, [...people, rel("Ellis", 30, { benefits: true })]);
    const g = year(e)!;
    expect(ids(g)).toEqual(expect.arrayContaining(["special", "benefits"]));
    expect(g.stages.flatMap((x) => x.steps).find((x) => x.id === "pay")!.text).not.toMatch(/Ellis/);
  });
  it("doesn't tell a trust company to pay itself", () => {
    const g = year(estate({ roles: { first: COMPANY } }))!;
    expect(ids(g)).not.toContain("paid");
    expect(g.stages[0].note).toMatch(/Use this to check/);
  });
});

describe("practice runs and outside checks", () => {
  const h = home();
  const START = { call: { what: "Dana", phone: "555-0101" }, attorney: { what: "M. Reyes", phone: "555-0102" }, originals: { what: "Safe", phone: "" } };
  const ready = () => carry(h, estate({ start: START }));
  it("waits for what has to be signed first", () => {
    const e = estate();
    const all = trialsFor(at(h, e), e, "long", TODAY);
    expect(["bank", "titles", "attorney", "find"].map((id) => find(all, id).state)).toEqual(["wait", "wait", "wait", "wait"]);
    expect(find(all, "bills").state).toBe("new");
    const signed = carry(h, e);
    expect(find(trialsFor(at(h, signed), signed, "long", TODAY), "find").note).toMatch(/Important details/);
    const done = ready();
    expect(trialsFor(at(h, done), done, "long", TODAY).filter((x) => x.state === "wait")).toEqual([]);
  });
  it("comes round again after its time, and something wrong stays until it has worked", () => {
    const on = (day: string, fix?: string) => { const e = estate({ trials: tried({}, "find", day, fix) }); return find(trialsFor(at(h, e), e, "long", TODAY), "find"); };
    expect(on("2026-12-01")).toMatchObject({ state: "done", due: "2027-12-01" });
    expect(on("2025-12-27").state).toBe("again");
    expect(on("2025-12-28").state).toBe("done");
    expect(on("2020-01-01", "No key to the box")).toMatchObject({ state: "fix", fix: "No key to the box", due: null });
    expect(on("2026-12-01", "").state).toBe("fix");
    expect(tried(tried({}, "find", "2026-12-01", "No key"), "find", "2026-12-20")).toEqual({ find: { on: "2026-12-20" } });
  });
  it("puts what went wrong before what is due, and what is due before what is new", () => {
    const pick = (trials: EstatePlan["trials"]) => { const e = { ...ready() }; e.plan = { ...e.plan, trials }; return nextTrial(trialsFor(at(h, e), e, "long", TODAY))!.id; };
    expect(pick({})).toBe("find");
    expect(pick({ weeks: { on: "2020-01-01" } })).toBe("weeks");
    expect(pick({ weeks: { on: "2020-01-01" }, tax: { on: "2026-12-01", fix: "x" } })).toBe("tax");
  });
  it("asks for no trust where there is none", () => {
    const e = estate({ design: "will" });
    const all = trialsFor(at(h, e), e, "will", TODAY);
    expect(all.map((x) => x.id)).not.toContain("titles");
    expect(all.flatMap((x) => [x.text, x.why, ...x.how]).join(" ")).not.toMatch(/\btrust\b(?!ed)/);
  });
  it("is kept when saved, and nothing else is", () => {
    const e = estate({ trials: { find: { on: "2026-12-01", fix: "No key" }, bills: { on: "soon" }, weeks: { on: "2026-12-02" }, tax: { by: "2027-02-01" } } });
    expect(normalizeEstate(JSON.parse(JSON.stringify(e)), h).plan.trials).toEqual({ find: { on: "2026-12-01", fix: "No key" }, weeks: { on: "2026-12-02" }, tax: { by: "2027-02-01" } });
    expect(normalizeEstate({ ...e, plan: { ...e.plan, trials: undefined } }, h).plan.trials).toEqual({});
  });
  it("joins the one list once it is signed: one that is new, and each that is dated or went wrong", () => {
    const listed = (e: Estate) => todosOf({ household: h, freedom: null, plan: null, estate: e, today: TODAY }).list.filter((x) => x.id.startsWith("estate-try-"));
    expect(listed(estate())).toEqual([]);
    const e = ready();
    expect(listed(e).map((x) => x.id)).toEqual(["estate-try-find"]);
    const later = listed({ ...e, plan: { ...e.plan, trials: { find: { on: "2026-12-01" }, bills: { on: "2026-12-01", fix: "Two bills missed" } } } });
    expect(later.find((x) => x.id === "estate-try-find")).toMatchObject({ due: "2027-12-01", late: false });
    expect(later.find((x) => x.id === "estate-try-bills")).toMatchObject({ state: "check", note: "Last time: Two bills missed", at: "#/handbook/try/bills" });
    expect(later).toHaveLength(2);
  });
  it("takes the day they choose until it has been tried, and a late one is late", () => {
    const e = ready();
    const on = (trials: EstatePlan["trials"]) => ({ ...e, plan: { ...e.plan, trials } });
    const planned = planFor({}, "tax", "2026-12-20");
    expect(find(trialsFor(at(h, e), on(planned), "long", TODAY), "tax")).toMatchObject({ state: "new", due: "2026-12-20" });
    const item = todosOf({ household: h, freedom: null, plan: null, estate: on(planned), today: TODAY }).list.find((x) => x.id === "estate-try-tax");
    expect(item).toMatchObject({ due: "2026-12-20", late: true });
    expect(tried(planned, "tax", "2026-12-27")).toEqual({ tax: { on: "2026-12-27" } });
    expect(planFor(planned, "tax", undefined)).toEqual({});
    expect(planFor(tried({}, "tax", "2026-12-01", "No list"), "tax", "2027-01-05")).toEqual({ tax: { on: "2026-12-01", fix: "No list", by: "2027-01-05" } });
  });
});
