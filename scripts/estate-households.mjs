// Made-up households that put Kumiren Estate in the states a person can meet. Never a real plan.
import { isoDay } from "../packages/engine/src/days.ts";
import { normalizeEstate } from "../packages/engine/src/estate.ts";
import { situationOf } from "../packages/engine/src/estatePlan.ts";
import { confirmed, stepsFor } from "../packages/engine/src/estateSteps.ts";
import { splitPlan } from "../packages/engine/src/household.ts";
import { samplePlan } from "../packages/engine/src/plan.ts";

const copy = (x) => JSON.parse(JSON.stringify(x));
const YEAR = new Date().getFullYear();
const relative = (id, name, relation, age, more = {}) => ({ id, name, relation, birthYear: age === null ? null : YEAR - age, parent: null, benefits: false, ...more });
const estate = (more = {}, plan = {}) => ({ version: 1, married: true, relatives: [], wills: {}, routes: {}, setupDone: true, ...more, plan });
const freedom = (more = {}) => copy({ ...samplePlan(), synthetic: false, setupDone: true, ...more });
const account = (id, kind, owner, balance, provider = "", name = "") => ({ id, name, provider, kind, owner, balance, monthlyContribution: 0, employerMatch: 0 });
const kids = [relative("x", "Sky", "child", 15), relative("y", "Kit", "child", 21), relative("d", "Robin", "sibling", 46)];
const accounts = [account("k1", "401k", 0, 780000, "Fidelity"), account("k2", "roth-ira", 1, 220000), account("k3", "brokerage", "joint", 400000, "Schwab"), account("k4", "cash", "joint", 40000)];
const withAccounts = (list) => { const p = freedom(); return { ...p, savings: { ...p.savings, detail: "accounts", accounts: list, balance: list.reduce((a, x) => a + x.balance, 0) } }; };
const long = "Alexandria Featherstonehaugh-Montgomery";

/** Carried out as far as `ids` (every step with something to record, when absent), each confirmed as they would; `more` is what else they said. */
const ago = (days) => isoDay(new Date(Date.now() - days * 86_400_000));
const carriedOut = (plan, start, ids, more = {}) => {
  const { household, freedom: rest } = splitPlan(copy(plan));
  let e = normalizeEstate(start, household);
  const now = new Date();
  const day = ago(100);
  const { design } = e.plan;
  for (let round = 0; round < 3; round++) for (const x of stepsFor(situationOf(household, e, YEAR, rest, now), household, e, design).flatMap((g) => g.steps)) if (x.state !== "done" && x.state !== "wait" && !x.there && (ids ? ids.includes(x.id) : true)) e = confirmed(e, x, day, situationOf(household, e, YEAR, rest, now), design);
  return { ...e, plan: { ...e.plan, steps: { ...e.plan.steps, ...more } } };
};

/** `plan` null: nothing saved at all. */
/** Every answer the papers need, for a couple whose children are Sky and Kit. */
const READY = {
  county: "Hillsborough", survivorDeed: true,
  of: {
    "person-1": { fullName: "Alex Rowan Example", born: "1976-03-14", address: "1200 Example Bay Drive, Tampa, FL 33600", phone: "(813) 555-0110" },
    "person-2": { fullName: "Jordan Lee Example", born: "1978-08-02", address: "1200 Example Bay Drive, Tampa, FL 33600", phone: "(813) 555-0111" },
    x: { fullName: "Sky Marie Example", born: `${YEAR - 15}-05-09` }, y: { fullName: "Kit Rowan Example", born: `${YEAR - 21}-02-20` },
    d: { fullName: "Robin Dale Example", address: "88 Sample Lane, Orlando, FL 32800" }, o: { fullName: "Morgan Ellis Reyes", address: "14 Placeholder Street, Tampa, FL 33601" },
  },
};

export const HOUSEHOLDS = [
  { id: "first-run", plan: null, estate: null },
  {
    id: "couple",
    plan: withAccounts(accounts),
    estate: estate({ relatives: kids }, { aim: "last", design: "long", matters: { "person-1": ["keep"] }, agreed: ["matters", "advice"], letter: "What we most want you to know is that you were loved.", start: { call: { what: "Morgan Reyes", phone: "555-0101" }, originals: { what: "Fireproof box, study", phone: "" }, "job:d": { what: "", phone: "555-0102" } } }),
  },
  {
    // Signed, and one of them has died: the guide with dates, on the plan's own terms.
    id: "after-a-death",
    plan: withAccounts(accounts),
    estate: carriedOut(withAccounts(accounts), estate({ relatives: [...kids, relative("e", "Ellis", "child", 30, { benefits: true })], wills: { "person-1": { document: "trust", first: [], backup: [] }, "person-2": { document: "trust", first: [], backup: [] } } }, { aim: "last", design: "long", agreed: ["matters", "advice"], done: ["after:person-1:someone"], died: { "person-1": new Date(Date.now() - 75 * 86_400_000).toISOString().slice(0, 10) }, start: { call: { what: "Morgan Reyes", phone: "555-0101" }, attorney: { what: "Pat Lee, Lee Law", phone: "555-0100" }, originals: { what: "Fireproof box, study", phone: "" } } })),
  },
  {
    // Gone through and signed, with the wills entered: what is left is filling the trust.
    id: "signed",
    plan: withAccounts(accounts),
    estate: carriedOut(withAccounts(accounts), estate({ relatives: kids, wills: { "person-1": { document: "trust", first: ["trust:person-1"], backup: [] }, "person-2": { document: "trust", first: ["trust:person-2"], backup: [] } } }, { aim: "last", design: "long", agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"], roles: { health: "d", guardian: "d" }}), ["ask-d", "attorney", "trust", "wills", "raise", "powers"], { "move-account:k1": { by: ago(10) }, "move-account:k3": { asked: ago(20), by: ago(5) }, "move-account:k4": { seen: "" }, "move-policy:p-alex": { by: ago(-20) } }),
  },
  {
    // Wills, everyone chosen and every fact in: a full set of papers.
    id: "papers-ready",
    plan: withAccounts(accounts),
    estate: estate(
      { relatives: [...kids, relative("o", "Morgan", "other", 51)] },
      {
        aim: "finish", design: "will", blended: false, agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        start: { "job:d": { what: "", phone: "(407) 555-0102" }, "job:o": { what: "", phone: "(813) 555-0101" } },
        facts: READY,
      },
    ),
  },
  {
    // The same, with a living trust that hands over at set ages and leaves whoever is left in charge: the trust and all that goes with it.
    id: "trust-ready",
    plan: withAccounts(accounts),
    estate: estate(
      { relatives: [...kids, relative("o", "Morgan", "other", 51)] },
      {
        aim: "start", design: "stage", terms: { first: "all" }, blended: false, agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        start: { "job:d": { what: "", phone: "(407) 555-0102" }, "job:o": { what: "", phone: "(813) 555-0101" } },
        facts: {
          county: "Hillsborough", survivorDeed: true,
          of: {
            "person-1": { fullName: "Alex Rowan Example", born: "1976-03-14", address: "1200 Example Bay Drive, Tampa, FL 33600", phone: "(813) 555-0110" },
            "person-2": { fullName: "Jordan Lee Example", born: "1978-08-02", address: "1200 Example Bay Drive, Tampa, FL 33600", phone: "(813) 555-0111" },
            x: { fullName: "Sky Marie Example", born: `${YEAR - 15}-05-09` }, y: { fullName: "Kit Rowan Example", born: `${YEAR - 21}-02-20` },
            d: { fullName: "Robin Dale Example", address: "88 Sample Lane, Orlando, FL 32800" }, o: { fullName: "Morgan Ellis Reyes", address: "14 Placeholder Street, Tampa, FL 33601" },
          },
        },
      },
    ),
  },
  {
    // The trust that carries on, as we suggest it: a part locked at the first death, a trust each for life, and someone who can fix it.
    id: "long-ready",
    plan: withAccounts(accounts),
    estate: estate(
      { relatives: [...kids, relative("o", "Morgan", "other", 51), relative("v", "Dana", "other", 46)] },
      {
        aim: "last", design: "long", blended: false, agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        start: { "job:d": { what: "", phone: "(407) 555-0102" }, "job:o": { what: "", phone: "(813) 555-0101" } },
        facts: { ...READY, fixer: "v", of: { ...READY.of, v: { fullName: "Dana Quill Example", address: "27 Placeholder Avenue, Tampa, FL 33602" } } },
      },
    ),
  },
  {
    // The same in North Carolina, whose forms, signing and names for things are its own.
    id: "carolina",
    plan: (() => { const p = withAccounts(accounts); return { ...p, assets: p.assets.map((a) => (a.state === "FL" ? { ...a, name: "Raleigh home", state: "NC" } : a)), tax: { ...p.tax, homes: [{ state: "NC", from: null }] } }; })(),
    estate: estate(
      { relatives: [...kids, relative("o", "Morgan", "other", 51), relative("v", "Dana", "other", 46)] },
      {
        aim: "last", design: "long", blended: false, agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        start: { "job:d": { what: "", phone: "(407) 555-0102" }, "job:o": { what: "", phone: "(919) 555-0101" } },
        facts: { ...READY, county: "Wake", fixer: "v", of: { ...READY.of, ...Object.fromEntries(["person-1", "person-2"].map((id) => [id, { ...READY.of[id], address: "1200 Example Ridge Road, Raleigh, NC 27601" }])), v: { fullName: "Dana Quill Example", address: "27 Placeholder Avenue, Raleigh, NC 27602" } } },
      },
    ),
  },
  {
    // Two people who aren't married, with a child of one of them from before who gets benefits. Two answers still missing.
    id: "partners",
    plan: withAccounts(accounts),
    estate: estate(
      { married: false, relatives: [...kids.map((r) => ({ ...r, childOf: "both" })), relative("e", "Ellis", "child", 30, { benefits: true }), relative("o", "Morgan", "other", 51)] },
      {
        aim: "finish", design: "will", blended: true, agreed: ["matters", "advice"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        facts: { ...READY, single: null, early: null, of: { ...READY.of, e: { fullName: "Ellis Grey Example", born: `${YEAR - 30}-04-02` } } },
      },
    ),
  },
  {
    // The same family, married, with everything answered: a quarter goes to the child from before at the first death.
    id: "before",
    plan: withAccounts(accounts),
    estate: estate(
      { relatives: [...kids.map((r) => ({ ...r, childOf: "both" })), relative("e", "Ellis", "child", 30, { childOf: "person-1" }), relative("o", "Morgan", "other", 51)] },
      {
        aim: "finish", design: "will", blended: true, agreed: ["matters", "advice", "plan", "in", "who", "terms", "try"],
        roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" },
        facts: { ...READY, early: 25, of: { ...READY.of, e: { fullName: "Ellis Grey Example", born: `${YEAR - 30}-04-02` } } },
      },
    ),
  },
  { id: "not-started", plan: withAccounts(accounts), estate: estate({ relatives: kids }, {}) },
  {
    id: "one-person-will",
    plan: (() => { const p = freedom(); return { ...p, people: p.people.slice(0, 1), savings: { ...p.savings, detail: "accounts", accounts: [account("k1", "401k", 0, 90000)], balance: 90000 }, assets: [], policies: [], goals: p.goals.filter((g) => !g.asset) }; })(),
    estate: estate({ married: false, relatives: [relative("n", "Ash", "child", 34)] }, { aim: "finish", design: "will" }),
  },
  {
    id: "long-names",
    plan: (() => { const p = withAccounts([...accounts.map((a) => ({ ...a, name: `${long}'s account at the first bank they joined`, provider: "Consolidated Mutual of the Carolinas" })), ...Array.from({ length: 8 }, (_, i) => account(`m${i}`, "brokerage", "joint", 1234567, "Consolidated Mutual"))]); p.people[0].name = long; return p; })(),
    estate: estate({ relatives: [...kids, relative("l", `${long} the Younger`, "child", 9), relative("c", "The Society for the Preservation of Mountain Trails", "charity", null), relative("b", "Ellis", "child", 30, { benefits: true }), relative("g", `${long} the Elder`, "sibling", 52)] }, { aim: "last", design: "long", roles: { first: "g", ill: "g", health: "g" }, start: { call: { what: `${long}, who lives next door`, phone: "+1 (813) 555-0101 ext. 204" } } }),
  },
];

/** A household with both plans part way: these decisions, on the accounts the signed estate plan is about. */
export const bothPlans = (freedomPlan) => {
  const signed = HOUSEHOLDS.find((h) => h.id === "signed");
  const { monthlyContribution, confirmedContribution } = freedomPlan.savings;
  return { plan: { ...freedomPlan, synthetic: false, savings: { ...signed.plan.savings, monthlyContribution, confirmedContribution, accounts: signed.plan.savings.accounts.map((a, i) => (i === 0 ? { ...a, monthlyContribution } : a)) } }, estate: signed.estate };
};

export const PAGES = ["overview", "todo", "todo/calendar", "matters", "advice", "plan", "in", "who", "terms", "terms/gift", "try", "papers", "papers/deed", "papers/trust", "papers/certificate", "papers/fill", "papers/will-person-1", "papers/power-person-1", "papers/health-person-1", "papers/notes", "papers/fixer", "real/todo", "real/plan", "real/brief", "real/people", "real/keep", "letter", "after", "after/last", "handbook", "handbook/all", "handbook/year", "handbook/try", "handbook/try/find", "what-if", "people", "details", "details/attorney", "things"];
export const SETUP = ["setup/you", "setup/people", "setup/things", "setup/matters"];
