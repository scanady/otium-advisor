import { describe, expect, it } from "vitest";
import { emptyEstate, type Estate } from "../estate.ts";
import { questionsFor } from "../estateNext.ts";
import { emptyEstatePlan, type Place, type PlanThing, type Situation, type Sort } from "../estatePlan.ts";
import { stepsFor } from "../estateSteps.ts";
import type { Household } from "../household.ts";
import { FACTS } from "./facts.ts";
import { PLACING, placesFor, placeOf, ruleOf, rulesFor, type PaperWords } from "./placing.ts";

const PEOPLE = [{ id: "a", name: "Alex", age: 50 }, { id: "b", name: "Jordan", age: 48 }];
const SORTS: Sort[] = ["retirement", "policy", "home", "property", "business", "other", "investments", "cash", "lump"];
const thing = (sort: Sort, more: Partial<PlanThing> = {}): PlanThing => ({ key: `k:${sort}`, label: `The ${sort}`, called: `the ${sort}`, what: "asset", value: 100_000, owners: ["a", "b"], taxed: "no", ways: ["owner"], route: { by: "owner", first: [], backup: [] }, said: false, until: null, sort, state: "FL", ...more });
const situation = (more: Partial<Situation> = {}): Situation => ({ year: 2026, people: PEOPLE, two: true, married: true, state: "FL", heirs: [], things: [], planned: [], money: null, total: 0, place: null, upkeep: 0, elsewhere: [], matters: new Set(), locks: true, ...more });
const WORDS: PaperWords = { to: "The trustees of T", lower: "the trustees of T", title: "A and B, trustees", couple: "A and B, a married couple", full: (id) => `Full ${id}`, people: true, charity: false };

/** Every kind of thing, owned, taxed, placed and planned every way, for every kind of household. */
const EVERY = [true, false].flatMap((two) => (two ? [true, false] : [false]).flatMap((married) => ["FL", "NC", "other", null].flatMap((state) => [true, false].flatMap((locks) => SORTS.flatMap((sort) => (two ? [["a"], ["b"], ["a", "b"]] : [["a"]]).flatMap((owners) => ["FL", "NC", "GA", ""].flatMap((at) => (sort === "retirement" ? ["no", "pre-tax", "hsa"] as const : ["no"] as const).flatMap((taxed) => (sort === "home" || sort === "property" || sort === "business" ? [false, true] : [false]).map((later) => {
  const t = thing(sort, { owners, state: at, taxed });
  return { t, s: situation({ people: two ? PEOPLE : PEOPLE.slice(0, 1), two, married, state, locks: locks && two, ...(later ? { planned: [t] } : { things: [t] }) }) };
})))))))));
const saying = ({ t, s }: (typeof EVERY)[number]) => `${t.sort} ${t.taxed} of ${t.owners.join("+")} in ${t.state}, ${s.two ? (s.married ? "married" : "unmarried") : "one person"} in ${s.state}${s.planned.length ? ", planned" : ""}`;

describe("the rules on what goes in", () => {
  it("leave exactly one rule for everything anyone could own", () => {
    expect(EVERY.length).toBeGreaterThan(2_000);
    expect(EVERY.filter(({ t, s }) => rulesFor(t, s).length !== 1).map((x) => `${saying(x)}: ${rulesFor(x.t, x.s).map((r) => r.id).join(", ") || "none"}`)).toEqual([]);
  });

  it("are each used by someone, name only rules that exist, and give each place once", () => {
    const used = new Set(EVERY.map(({ t, s }) => ruleOf(t, s).id));
    expect(PLACING.map((r) => r.id).filter((id) => !used.has(id))).toEqual([]);
    for (const r of PLACING) for (const id of r.over ?? []) expect(PLACING.some((x) => x.id === id)).toBe(true);
    for (const { t, s } of EVERY) { const at = placesFor(t, s).map((o) => o.place); expect(new Set(at).size).toBe(at.length); }
  });

  it("never lose a disputed or unclear law on the way to the household", () => {
    const open = EVERY.filter(({ t, s }) => ruleOf(t, s).rests.some((id) => FACTS[id].standing === "disputed" || FACTS[id].standing === "silent"));
    expect(open.length).toBeGreaterThan(0);
    for (const x of open) {
      const move = placesFor(x.t, x.s).find((o) => o.place === "in")!;
      expect(move.why, saying(x)).toMatch(/courts disagree|found nothing|No state is saved/);
      expect(`${move.why} ${move.todo?.why ?? ""}`, saying(x)).toMatch(/attorney/);
    }
  });

  it("say nothing half-finished, in the app or on paper", () => {
    for (const x of EVERY) for (const o of placesFor(x.t, x.s)) expect([o.label, o.why, o.todo?.text, o.todo?.why, ...Object.values(o.paper?.(WORDS) ?? {})].filter(Boolean).join(" "), saying(x)).not.toMatch(/undefined|null|\.\.|  |\$\{/);
  });

  it("never suggest the trust for a health savings account, or moving any retirement account", () => {
    const hsa = placesFor(thing("retirement", { taxed: "hsa", owners: ["a"] }), situation())[0];
    expect(hsa).toMatchObject({ place: "form", label: "Jordan first, then a person" });
    expect(hsa.paper!(WORDS).do).toMatch(/not the trust/);
    for (const { t, s } of EVERY.filter((x) => x.t.sort === "retirement")) expect(placesFor(t, s)[0].place).toBe("form");
  });

  it("treat a couple's next Florida home like the one they live in", () => {
    const t = thing("home");
    expect(placesFor(t, situation({ things: [t] }))[0].place).toBe("later");
    expect(placesFor(t, situation({ planned: [t] }))[0]).toMatchObject({ place: "later", label: "Buy it in both your names" });
  });

  it("ask before putting in a Florida home that Florida decides who can get", () => {
    const t = thing("home", { owners: ["a"] });
    const child = { id: "k", name: "Kit", age: 9, share: 1, charity: false, benefits: false };
    const label = (more: Partial<Situation>) => placesFor(t, situation({ things: [t], ...more }))[0].label;
    expect(label({ married: true })).toBe("Ask, then put it in");
    expect(label({ married: false, heirs: [child] as Situation["heirs"] })).toBe("Ask, then put it in");
    expect(label({ married: false, heirs: [{ ...child, age: 30 }] as Situation["heirs"] })).toBe("Put it in now");
  });

  it("follow the state the land is in, not the one they live in", () => {
    const at = (state: string, lives: string, planned = false) => { const t = thing("property", { state }); return ruleOf(t, situation({ state: lives, ...(planned ? { planned: [t] } : { things: [t] }) })).id; };
    expect([at("NC", "FL"), at("FL", "NC"), at("GA", "FL")]).toEqual(["land-nc", "property-fl", "property"]);
    expect([at("", "FL"), at("", "NC", true)]).toEqual(["property-unknown", "planned-unknown"]);
    expect([at("NC", "FL", true), at("FL", "NC", true), at("GA", "FL", true)]).toEqual(["planned-nc", "planned-fl", "planned"]);
  });

  it("say the same thing on the page, the list, the questions and the paper, whatever they choose", () => {
    const household = { people: [], assets: [], policies: [], savings: { accounts: [] } } as unknown as Household;
    for (const [sort, state] of [["investments", "FL"], ["cash", "FL"], ["property", "FL"], ["property", "NC"]] as const) {
      const t = thing(sort, { state });
      const s = situation({ things: [t] });
      const e = (place?: Place): Estate => ({ ...emptyEstate(), married: true, plan: { ...emptyEstatePlan(), design: "long", places: place ? { [t.key]: place } : {} } });
      for (const o of placesFor(t, s)) {
        expect(placeOf(t, s, e(o.place)).why).toBe(o.why);
        const listed = stepsFor(s, household, e(o.place), "long").flatMap((g) => g.steps).find((x) => x.id === `move-${t.key}`);
        expect(listed?.why).toBe(o.todo?.why);
      }
      if (sort !== "cash") expect(questionsFor(s, e(), "long").join(" ")).toMatch(/protection/);
      expect(questionsFor(s, e(), "will").join(" ")).not.toMatch(/trust/);
    }
  });
});
