import { describe, expect, it } from "vitest";
import { emptyEstate, emptyWill, normalizeEstate, toSettle, type Estate, type Relative } from "./estate.ts";
import { emptyEstatePlan, situationOf, type Design, type EstatePlan } from "./estatePlan.ts";
import { confirmed, dated, isLate, isSigned, stepsFor, wanted, type Step } from "./estateSteps.ts";
import type { Household } from "./household.ts";

const YEAR = 2026, DAY = "2026-12-26";
const rel = (id: string, age: number | null, more: Partial<Relative> = {}): Relative => ({ id, name: id, relation: "child", birthYear: age === null ? null : YEAR - age, parent: null, benefits: false, ...more });
const account = (id: string, kind: string, owner: string, provider = "Fidelity") => ({ id, name: id, provider, kind, owner, balance: 100_000 });
const home = (more: Partial<Household> = {}) => ({
  version: 1, synthetic: false, state: "FL", sources: {},
  people: [{ id: "sam", name: "Sam", birthYear: 1968, birthMonth: 1 }, { id: "riley", name: "Riley", birthYear: 1970, birthMonth: 1 }],
  savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [account("k", "401k", "sam"), account("b", "brokerage", "joint", "Schwab"), account("c", "cash", "joint", "First Bank"), account("h", "hsa", "sam")] },
  assets: [{ id: "house", name: "house", kind: "home", owner: "joint", state: "FL", value: 500_000, basis: 0, loan: null }, { id: "cabin", name: "cabin", kind: "property", owner: "joint", state: "NC", value: 300_000, basis: 0, loan: null }],
  policies: [{ id: "life", name: "life", insured: "sam", kind: "permanent", benefit: 500_000, premium: 0 }],
  ...more,
}) as unknown as Household;
const grown = [rel("Maya", 27), rel("Owen", 22), rel("Dana", 54, { relation: "sibling" })];
const estate = (plan: Partial<EstatePlan> = {}, relatives = grown): Estate => ({ ...emptyEstate(), married: true, relatives, plan: { ...emptyEstatePlan(), aim: "last", design: "long", blended: false, ...plan } });
const at = (h: Household, e: Estate) => situationOf(h, e, YEAR);
const steps = (h: Household, e: Estate, d: Design = "long") => stepsFor(at(h, e), h, e, d).flatMap((g) => g.steps);
const find = (h: Household, e: Estate, id: string, d: Design = "long") => steps(h, e, d).find((x) => x.id === id)!;
const confirm = (h: Household, e: Estate, id: string, d: Design = "long") => confirmed(e, find(h, e, id, d), DAY, at(h, e), d);
/** Every step that leaves a record, confirmed in the order the list allows. */
const carry = (h: Household, start: Estate, d: Design = "long") => {
  let e = start;
  for (let round = 0; round < 3; round++) for (const x of steps(h, e, d)) if (x.record && x.state !== "done" && x.state !== "wait") e = confirmed(e, x, DAY, at(h, e), d);
  return e;
};

describe("carrying a plan out", () => {
  it("leaves nothing wrong underneath once every step with a record is confirmed", () => {
    for (const d of ["long", "stage", "will"] as const) {
      const h = home();
      const start = estate({ design: d });
      expect(toSettle(at(h, start).things, h, start, YEAR).length, d).toBeGreaterThan(0);
      const e = carry(h, start, d);
      expect(steps(h, e, d).filter((x) => x.record && x.state !== "done").map((x) => x.id), d).toEqual([]);
      expect(toSettle(at(h, e).things, h, e, YEAR).map((x) => x.id), d).toEqual([]);
      expect(isSigned(at(h, e), e, d), d).toBe(true);
    }
  });

  it("never counts a tick from before as done while the records disagree", () => {
    const h = home();
    const saved = { ...estate(), plan: { ...estate().plan, steps: undefined, done: ["trust", "wills", "attorney", "move-account:k", "after:sam:will"] } };
    const e = normalizeEstate(saved, h);
    expect(isSigned(at(h, e), e, "long")).toBe(false);
    expect(find(h, e, "trust").state).toBe("check");
    expect(find(h, e, "move-account:k").note).toBe("Once the trust is signed");
    expect(find(h, confirm(h, e, "trust"), "move-account:k").note).toMatch(/still says .*k has nobody named on its form/);
    expect(find(h, e, "attorney").state).toBe("done");
    expect(e.plan.done).toEqual(["after:sam:will"]);
    expect(normalizeEstate(JSON.parse(JSON.stringify(e)), h)).toEqual(e);
  });

  it("holds a form that names the trust until there is a trust to name", () => {
    const h = home();
    expect(find(h, estate(), "move-account:k")).toMatchObject({ state: "wait", note: "Once the trust is signed" });
    expect(find(h, estate(), "move-asset:house").state).toBe("open");
    const signed = confirm(h, estate(), "trust");
    expect(find(h, signed, "move-account:k").state).toBe("open");
    // A trust that is signed and empty is said to be.
    expect(toSettle(at(h, confirm(h, signed, "move-account:b")).things, h, signed, YEAR).some((x) => x.kind === "outside")).toBe(false);
    const alone = home({ assets: [{ id: "lot", name: "lot", kind: "property", owner: "sam", state: "FL", value: 90_000, basis: 0, loan: null }] as never });
    const empty = confirm(alone, estate(), "trust");
    expect(toSettle(at(alone, empty).things, alone, empty, YEAR).find((x) => x.kind === "outside")?.about).toEqual(["asset:lot"]);
  });

  it("opens again when the records or the plan change", () => {
    const h = home();
    const e = carry(h, estate());
    const moved = { ...e, routes: { ...e.routes, "account:k": { by: "form" as const, first: ["Dana"], backup: [] } } };
    expect(find(h, moved, "move-account:k").state).toBe("check");
    const other = { ...e, plan: { ...e.plan, heirs: { first: ["Maya"], backup: [] } } };
    expect(isSigned(at(h, other), other, "long")).toBe(false);
    expect(find(h, other, "trust")).toMatchObject({ state: "check", note: expect.stringMatching(/plan has changed since you signed/) });
    const again = confirm(h, other, "trust");
    expect(find(h, again, "trust").state).toBe("done");
  });

  it("says a thing is done when the records already agree, with no step taken", () => {
    const h = home();
    const e = { ...estate({ design: "will" }), routes: { "account:k": { by: "form" as const, first: ["riley"], backup: ["Owen", "Maya"] } } };
    expect(find(h, e, "move-account:k", "will").state).toBe("done");
    const half = { ...e, routes: { "account:k": { by: "form" as const, first: ["riley"], backup: ["Owen"] } } };
    expect(find(h, half, "move-account:k", "will").state).toBe("open");
  });

  it("keeps what was sent in apart from what was confirmed", () => {
    const h = home();
    const e = confirm(h, estate(), "trust");
    const sent = { ...e, plan: { ...e.plan, steps: { ...e.plan.steps, "move-account:k": { asked: DAY } } } };
    expect(find(h, sent, "move-account:k").state).toBe("asked");
    expect(at(h, sent).things.find((t) => t.key === "account:k")!.route.first).toEqual([]);
  });

  it("never writes a name on a form that shouldn't be there", () => {
    const h = home();
    const cases: [Relative[], Design][] = [[[rel("Kit", 9)], "will"], [[rel("Ellis", 30, { benefits: true })], "will"], [[rel("Ash", null)], "will"], [[rel("Maya", 27), rel("Fund", null, { relation: "charity" })], "long"]];
    for (const [relatives, d] of cases) {
      const e = estate({ design: d, heirs: { first: relatives.map((r) => r.id), backup: [] } }, relatives);
      const k = at(h, e).things.find((t) => t.key === "account:k")!;
      expect(wanted(k, at(h, e), e, d), relatives[0].id).toBeNull();
    }
    // A health savings account never names the trust.
    const e = estate();
    const hsa = wanted(at(h, e).things.find((t) => t.key === "account:h")!, at(h, e), e, "long")!;
    expect([...hsa.first, ...hsa.backup]).toEqual(["riley", "Maya", "Owen"]);
  });

  it("tells them what to do, who does it and what proves it, for every step", () => {
    const h = home();
    for (const d of ["long", "stage", "will"] as const) for (const relatives of [grown, [rel("Kit", 9), rel("Dana", 54, { relation: "sibling" })], [rel("Ellis", 30, { benefits: true })]]) for (const x of steps(h, estate({ design: d }, relatives), d)) {
      const text = [x.text, x.why, ...x.how, x.proof, x.did, x.sent ?? ""].join(" ");
      expect(x.how.length, x.id).toBeGreaterThan(0);
      expect(x.proof, x.id).toMatch(/\.$/);
      expect(text, x.id).not.toMatch(/undefined|null|NaN|trust:|  \S/);
      expect(["both", "sam", "riley"]).toContain(x.who);
      expect(x.there || x.did !== "", x.id).toBe(true);
    }
    const k = find(h, estate(), "move-account:k");
    expect(k.how.join(" ")).toMatch(/Fidelity.*primary: Riley, 100%.*contingent: the trust, 100%/);
    expect(k.who).toBe("sam");
  });

  it("sets days once, keeps theirs, and calls late only what they could have done", () => {
    const h = home();
    const mine = estate({ steps: { attorney: { by: "2026-12-01" } } });
    const e = dated(mine, stepsFor(at(h, mine), h, mine, "long", new Date(2026, 11, 26)));
    const late = (x: Step) => isLate(x, DAY);
    expect(find(h, e, "attorney").by).toBe("2026-12-01");
    expect(find(h, e, "trust").by).toBe("2027-02-24");
    expect(steps(h, e).filter(late).map((x) => x.id)).toEqual(["attorney"]);
    const long = { ...e, plan: { ...e.plan, steps: { ...e.plan.steps, "move-account:k": { by: "2026-01-01" } } } };
    expect(late(find(h, long, "move-account:k"))).toBe(false);
  });

  it("keeps wills on record as they are until new ones are confirmed", () => {
    const h = home();
    const old = { ...estate({ design: "will" }), wills: { sam: { ...emptyWill(), document: "will" as const, first: ["Dana"] }, riley: { ...emptyWill(), document: "will" as const, first: ["Dana"] } } };
    expect(isSigned(at(h, old), old, "will")).toBe(false);
    expect(confirm(h, old, "wills", "will").wills.sam.first).toEqual(["riley"]);
  });
});
