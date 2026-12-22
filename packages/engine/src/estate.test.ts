import { describe, expect, it } from "vitest";
import { emptyEstate, emptyWill, normalizeEstate, receiptsOf, thingsOf, toSettle, trustOf, whoGetsWhat, type Estate, type Relative } from "./estate.ts";
import type { Household } from "./household.ts";

const YEAR = 2026;
const rel = (id: string, relation: Relative["relation"], more: Partial<Relative> = {}): Relative => ({ id, name: id, relation, birthYear: null, parent: null, benefits: false, ...more });
const couple = (more: Partial<Household> = {}): Household => ({
  version: 1, synthetic: false, state: "FL", sources: {},
  people: [{ id: "a", name: "Ana", birthYear: 1970, birthMonth: 1 }, { id: "b", name: "Ben", birthYear: 1970, birthMonth: 1 }],
  savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [] },
  assets: [], policies: [], ...more,
});
const account = (id: string, kind: "401k" | "cash" | "brokerage", owner: string, balance: number) => ({ id, name: id, provider: "", kind, owner, balance });
const holding = (accounts: ReturnType<typeof account>[], more: Partial<Household> = {}) => couple({ savings: { ...couple().savings, accounts }, ...more });
const run = (h: Household, e: Estate, dead: string[]) => Object.fromEntries(receiptsOf(whoGetsWhat(thingsOf(h, e, YEAR), e, new Set(dead), YEAR)).map((r) => [r.to, Math.round(r.total)]));
const settle = (h: Household, e: Estate) => toSettle(thingsOf(h, e, YEAR), h, e, YEAR);

describe("who gets what", () => {
  it("follows the form, not the will, then the form's backup", () => {
    const h = holding([account("k", "401k", "a", 100)]);
    const e: Estate = { ...emptyEstate(), relatives: [rel("kid", "child")], wills: { a: { ...emptyWill(), document: "will", first: ["b"] } }, routes: { "account:k": { by: "form", first: ["b"], backup: ["kid"] } } };
    expect(run(h, e, ["a"])).toEqual({ b: 100 });
    expect(run(h, e, ["a", "b"])).toEqual({ kid: 100 });
    // The living person's own things don't move.
    expect(run(h, e, ["b"])).toEqual({});
  });

  it("falls to the will when nobody the form names is living", () => {
    const h = holding([account("k", "401k", "a", 100)]);
    const e: Estate = { ...emptyEstate(), relatives: [rel("sis", "sibling")], wills: { a: { ...emptyWill(), document: "will", first: ["sis"] } }, routes: { "account:k": { by: "form", first: ["b"], backup: [] } } };
    expect(run(h, e, ["a", "b"])).toEqual({ sis: 100 });
  });

  it("never guesses: no will is state law's to decide, and no answer is unsaid", () => {
    const h = holding([account("c", "cash", "a", 40), account("k", "401k", "a", 60)]);
    expect(run(h, emptyEstate(), ["a"])).toEqual({ unsaid: 100 });
    const none: Estate = { ...emptyEstate(), wills: { a: { ...emptyWill(), document: "none", first: ["b"] } } };
    expect(run(h, none, ["a"])).toEqual({ state: 40, unsaid: 60 });
  });

  it("leaves a joint home with the other owner, and half each to their wills when both die", () => {
    const h = couple({ assets: [{ id: "h", name: "", kind: "home", owner: "joint", state: "FL", value: 500, basis: 0, loan: { balance: 100, rate: 0, monthlyPayment: 0 } }] });
    const e: Estate = { ...emptyEstate(), relatives: [rel("x", "child"), rel("y", "child")], wills: { a: { ...emptyWill(), document: "will", first: ["x"] }, b: { ...emptyWill(), document: "trust", first: ["y"] } } };
    expect(run(h, e, ["a"])).toEqual({ b: 400 });
    expect(run(h, e, ["a", "b"])).toEqual({ x: 200, y: 200 });
    // Owned together without staying with the other owner: only the half goes by the will.
    expect(run(h, { ...e, routes: { "asset:h": { by: "will", first: [], backup: [] } } }, ["a"])).toEqual({ x: 200 });
  });

  it("gives a share by will to the children of someone who has died, and by form to the others named", () => {
    const h = holding([account("c", "cash", "a", 100), account("k", "401k", "a", 100)]);
    const relatives = [rel("x", "child"), rel("y", "child"), rel("g1", "grandchild", { parent: "x" }), rel("g2", "grandchild", { parent: "x" })];
    const e: Estate = { ...emptyEstate(), relatives, wills: { a: { ...emptyWill(), document: "will", first: ["x", "y"] } }, routes: { "account:k": { by: "form", first: ["x", "y"], backup: [] } } };
    expect(run(h, e, ["a", "x"])).toEqual({ y: 150, g1: 25, g2: 25 });
  });

  it("uses the shares given, and re-splits them when one has died", () => {
    const h = holding([account("k", "401k", "a", 100)]);
    const e: Estate = { ...emptyEstate(), relatives: [rel("x", "child"), rel("y", "child"), rel("z", "charity")], routes: { "account:k": { by: "form", first: ["x", "y", "z"], firstShares: [50, 30, 20], backup: [] } } };
    expect(run(h, e, ["a"])).toEqual({ x: 50, y: 30, z: 20 });
    expect(run(h, e, ["a", "x"])).toEqual({ y: 60, z: 40 });
  });

  it("pays life insurance on both only after both, and leaves out cover that has ended", () => {
    const policy = (id: string, insured: string, year: number | null) => ({ id, name: id, insured, kind: "term" as const, benefit: 100, premium: 0, ends: year === null ? null : { type: "year" as const, year } });
    const h = couple({ policies: [policy("two", "both", null), policy("old", "a", 2020), policy("on", "a", 2040)] });
    const form = { by: "form" as const, first: ["kid"], backup: [] };
    const e: Estate = { ...emptyEstate(), relatives: [rel("kid", "child")], routes: { "policy:two": form, "policy:old": form, "policy:on": form } };
    expect(run(h, e, ["a"])).toEqual({ kid: 100 });
    expect(run(h, e, ["a", "b"])).toEqual({ kid: 200 });
  });

  it("sends a form that names a trust through the trust, which holds a child's share", () => {
    const h = holding([account("k", "401k", "a", 100)]);
    const e: Estate = { ...emptyEstate(), relatives: [rel("kid", "child", { birthYear: 2020 })], wills: { a: { document: "trust", held: true, first: ["b"], backup: ["kid"] } }, routes: { "account:k": { by: "form", first: ["b"], backup: [trustOf("a")] } } };
    const gifts = whoGetsWhat(thingsOf(h, e, YEAR), e, new Set(["a", "b"]), YEAR);
    expect(gifts).toMatchObject([{ to: "kid", amount: 100, held: true }]);
    expect(settle(h, e)).toEqual([]);
  });

  it("gives out exactly what there is, whoever dies", () => {
    const h = holding([account("c", "cash", "joint", 101), account("k", "401k", "a", 77)], { assets: [{ id: "p", name: "", kind: "property", owner: "b", state: "NC", value: 333, basis: 0, loan: null }] });
    const e: Estate = { ...emptyEstate(), relatives: [rel("x", "child"), rel("y", "child"), rel("z", "child")], wills: { a: { ...emptyWill(), document: "will", first: ["b"], backup: ["x", "y", "z"] }, b: { ...emptyWill(), document: "none" } }, routes: { "account:k": { by: "form", first: ["b"], backup: ["x", "y"] } } };
    for (const [dead, total] of [[["a"], 178], [["b"], 434], [["a", "b"], 511], [["a", "b", "x"], 511], [["a", "b", "x", "y", "z"], 511]] as const) {
      expect(whoGetsWhat(thingsOf(h, e, YEAR), e, new Set(dead), YEAR).reduce((s, g) => s + g.amount, 0)).toBeCloseTo(total, 6);
    }
  });
});

describe("what to settle", () => {
  it("catches the mistakes made-up families were given: a child paid directly, benefits at risk, no backup, no will", () => {
    const h = holding([account("k", "401k", "a", 100), account("c", "cash", "a", 50)]);
    const relatives = [rel("kid", "child", { birthYear: 2020 }), rel("kev", "child", { birthYear: 1990, benefits: true })];
    const e: Estate = { ...emptyEstate(), relatives, wills: { a: { ...emptyWill(), document: "none" }, b: { ...emptyWill(), document: "will", first: ["a"] } }, routes: { "account:k": { by: "form", first: ["b"], backup: ["kid", "kev"] } } };
    expect(settle(h, e).map((s) => [s.kind, s.about, Math.round(s.amount)])).toEqual([["benefits", ["kev"], 50], ["minor", ["kid"], 50], ["state", ["a"], 50]]);
    const noBackup: Estate = { ...e, wills: { a: { ...emptyWill(), document: "will", first: ["b"], backup: ["kev"], held: true }, b: e.wills.b }, routes: { "account:k": { by: "form", first: ["b"], backup: [] } } };
    expect(settle(h, noBackup).map((s) => s.kind)).toEqual(["backup"]);
  });

  it("raises federal estate tax only above what one person can leave free of it, and never on what a husband or wife gets", () => {
    const h = holding([account("k", "401k", "a", 16_000_000)]);
    const e = (married: boolean, first: string): Estate => ({ ...emptyEstate(), married, relatives: [rel("x", "child", { birthYear: 1990 })], routes: { "account:k": { by: "form", first: [first], backup: ["x"] } } });
    const single = { ...h, people: h.people.slice(0, 1) };
    expect(settle(single, e(false, "x")).map((s) => s.kind)).toEqual(["tax"]);
    expect(toSettle(thingsOf(h, e(true, "b"), YEAR), { ...h, people: h.people }, e(true, "b"), YEAR).filter((s) => s.kind === "tax").map((s) => s.about)).toEqual([["a"]]);
    expect(whoGetsWhat(thingsOf(h, e(true, "b"), YEAR), e(true, "b"), new Set(["a"]), YEAR)[0].to).toBe("b");
    expect(settle(holding([account("k", "401k", "a", 14_000_000)]), e(true, "b"))).toEqual([]);
  });
});

describe("opening a saved estate", () => {
  it("drops what is about someone or something no longer there, and survives a damaged file", () => {
    const h = holding([account("k", "401k", "a", 1)]);
    const e: Estate = { ...emptyEstate(), relatives: [rel("x", "child"), rel("g", "grandchild", { parent: "gone" })], wills: { gone: emptyWill() }, routes: { "account:k": { by: "form", first: ["x", "gone"], firstShares: [40, 60], backup: [] }, "account:sold": { by: "form", first: ["x"], backup: [] } } };
    const back = normalizeEstate(JSON.parse(JSON.stringify(e)), h);
    expect(back.wills).toEqual({});
    expect(back.routes).toEqual({ "account:k": { by: "form", first: ["x"], backup: [] } });
    expect(back.relatives[1].parent).toBeNull();
    expect(normalizeEstate("nonsense", null)).toEqual(emptyEstate());
    expect(normalizeEstate({ relatives: [null, 3], wills: 4, routes: { "account:k": { by: "?" } } }, h)).toEqual(emptyEstate());
  });
});
