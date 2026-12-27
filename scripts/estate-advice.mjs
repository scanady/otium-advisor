// Everything Kumiren Estate can advise, found by asking it: the advice is run for made-up households of every shape, and each
// suggestion is kept with the facts it says it rests on. docs/estate-rules.md and the law check read this, so neither can
// drift from what the app says.
import { advise, factorsOf, otherKinds, rolesFor, termOf, termsFor } from "../packages/engine/src/estateAdvice.ts";
import { deathsOf, guideAfter } from "../packages/engine/src/estateAfter.ts";
import { guideIll, guideYearly, trialsFor } from "../packages/engine/src/estateHandbook.ts";
import { asksFor, DESIGNS } from "../packages/engine/src/estateNext.ts";
import { confirmed, stepsFor } from "../packages/engine/src/estateSteps.ts";
import { emptyEstate, emptyWill } from "../packages/engine/src/estate.ts";
import { emptyEstatePlan, situationOf } from "../packages/engine/src/estatePlan.ts";
import { PLACING } from "../packages/engine/src/rules/placing.ts";

const YEAR = 2026;
const person = (id, name, relation, age, benefits = false) => ({ id, name, relation, birthYear: age === null ? null : YEAR - age, parent: null, benefits });
const account = (id, name, kind, owner, balance) => ({ id, name, provider: "", kind, owner, balance });
const asset = (id, name, kind, owner, value, state) => ({ id, name, kind, owner, state, value, basis: 0, loan: null });
const SKY = person("sky", "Sky", "child", 27), KIT = person("kit", "Kit", "child", 9), ELLIS = person("ellis", "Ellis", "child", 30, true), ROBIN = person("robin", "Robin", "sibling", 54), FUND = person("fund", "The fund", "charity", null);

/** `size`: too small for a trust that carries on, ordinary, or near the estate tax limit. */
function household(state, two, ages, size) {
  const both = two ? "joint" : "alex";
  return {
    version: 1, synthetic: true, state, sources: {},
    people: [{ id: "alex", name: "Alex", birthYear: YEAR - ages, birthMonth: 1 }, ...(two ? [{ id: "jordan", name: "Jordan", birthYear: YEAR - ages + 2, birthMonth: 1 }] : [])],
    savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: size === "small" ? [account("c", "Savings", "cash", both, 60_000)] : [account("k", "401(k)", "401k", "alex", 900_000), account("h", "HSA", "hsa", "alex", 40_000), account("b", "Brokerage", "brokerage", both, 350_000), account("c", "Savings", "cash", both, 80_000)] },
    assets: size === "small" ? [] : [asset("home", "Home", "home", both, size === "large" ? 30_000_000 : 500_000, state), asset("cabin", "The cabin", "property", both, 450_000, state === "NC" ? "FL" : "NC"), asset("firm", "The firm", "business", "alex", 300_000, "")],
    policies: [{ id: "life", name: "Life insurance", insured: "alex", kind: "permanent", benefit: 500_000, premium: 0 }],
  };
}

/** Every suggestion by topic: `says` as first met, and the facts from every household that meets it. */
export function everything() {
  const out = {};
  const add = (topic, id, says, rests, more = {}) => {
    const all = (out[topic] ??= new Map());
    const known = all.get(id) ?? { id, says, rests: new Set(), due: new Set(), ...more };
    for (const r of rests) known.rests.add(r);
    if (more.words) known.due.add(more.words);
    all.set(id, known);
  };
  for (const r of PLACING) add("placing", r.id, r.says, r.rests, { over: r.over ?? [] });
  for (const state of ["FL", "NC", "OH"]) for (const [two, married] of [[true, true], [true, false], [false, false]]) for (const ages of [58, 76]) for (const size of ["ordinary", "small", "large"])
    for (const relatives of [[SKY, KIT, ELLIS, ROBIN], [SKY, ROBIN], [KIT, ROBIN], [FUND]]) for (const aim of ["last", "start", "finish"]) for (const wants of [["keep", "protect", "court", "giving"], []]) {
      const home = household(state, two, ages, size);
      const plan = { ...emptyEstatePlan(), aim, blended: wants.length > 0 && two, matters: { alex: wants }, ...(relatives[0] === FUND && { heirs: { first: ["fund"], backup: [] } }) };
      const estate = { ...emptyEstate(), married, relatives, plan };
      const s = situationOf(home, estate, YEAR);
      for (const f of factorsOf(s, estate)) add("factors", f.id, f.title, f.rests, { alone: f.alone });
      const a = advise(s, estate);
      if (a) add("plan", a.design, a.headline, a.rests);
      for (const k of otherKinds(s)) add("kinds", k.name, k.name, k.rests, { why: k.why });
      if (size !== "ordinary" && aim !== "last") continue;
      for (const design of DESIGNS) {
        for (const r of rolesFor(s, estate, design)) add("roles", r.role, r.title, r.rests, { why: r.why, picks: r.suggested !== null });
        for (const t of termsFor(s, estate, design)) { const pick = termOf(t, estate); add("terms", design === "stage" && t.id === "purpose" ? "purpose-stage" : t.id, t.title, t.rests, { pick: pick.label, others: t.options.filter((o) => o !== pick).map((o) => o.label) }); }
        for (const q of asksFor(s, estate, design)) add("asks", q.id, q.ask, q.rests);
        for (const signed of [true, false]) {
          let e = { ...estate, wills: Object.fromEntries(s.people.map((p) => [p.id, { ...emptyWill(), document: "trust" }])), plan: { ...plan, design } };
          if (signed) for (const x of stepsFor(s, home, e, design).flatMap((g) => g.steps)) if (x.record) e = confirmed(e, x, "2026-12-01", s, design);
          if (signed) e = { ...e, plan: { ...e.plan, steps: { ...e.plan.steps, powers: { seen: "2026-12-01" } } } };
          const now = situationOf(home, e, YEAR);
          for (const [topic, g] of [["ill", guideIll(now, e, design, "one")], ["ill", guideIll(now, e, design, "all")], ["yearly", guideYearly(now, e, design)]]) for (const stage of g?.stages ?? []) for (const x of stage.steps) add(topic, `${stage.id}:${x.id}`, x.text, x.rests, { stage: stage.title });
          for (const x of trialsFor(now, e, design, new Date(YEAR, 11, 1))) add("trials", x.id, x.text, x.rests, { stage: x.kind === "run" ? "Practice run" : "Outside check", every: x.every });
          for (const after of deathsOf(s)) for (const g of guideAfter(now, e, design, after).stages) for (const x of g.steps) add("after", x.id, x.text, x.rests, { stage: g.title, words: x.due?.words });
        }
      }
    }
  return Object.fromEntries(Object.entries(out).map(([topic, all]) => [topic, [...all.values()].map((x) => ({ ...x, rests: [...x.rests], due: [...x.due] }))]));
}

export const TOPICS = { plan: "Will or trust, and which kind", factors: "What makes a trust worth having", kinds: "Other kinds of trust", placing: "What goes in a trust", roles: "Who runs it", terms: "The terms", after: "After a death", ill: "If someone can't manage", yearly: "Running the trust each year", trials: "Practice runs and outside checks", asks: "What only an attorney can answer" };
