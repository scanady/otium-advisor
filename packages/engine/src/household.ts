import type { AccountKind, AssetKind, FigureSource, Loan, SavingsDetail } from "./plan.ts";

/*
 * What is true of a household whether or not it has a freedom plan: who they are, where they live, what they own and
 * owe, and their life cover. It is saved in a file of its own, so another app can use the same facts. Everything
 * else about a plan (when they stop working, what they put away, what they mean to do with an asset) is the freedom plan's.
 *
 * `splitPlan` and `joinPlan` work on a plan as saved, before normalizePlan: joining what was split gives back the
 * same plan, fields nobody knows included. What isn't known here stays with the freedom plan.
 */

/** Someone in the household, by the id that everything in this file points at. */
export interface HouseholdPerson {
  id: string;
  name: string;
  birthYear: number;
  /** 1–12 */
  birthMonth: number;
}

export interface Household {
  version: 1;
  /** True while these are the made-up sample's. */
  synthetic: boolean;
  people: HouseholdPerson[];
  /** The state they live in (a code from ./states, or "other"); null until they've said. */
  state: string | null;
  savings: {
    detail: SavingsDetail;
    balance: number;
    groups: { retirement: number; brokerage: number; cash: number };
    accounts: { id: string; name: string; provider: string; kind: AccountKind; owner: string; balance: number; beneficiary?: "yes" | "unsure" }[];
  };
  /** What they own today; something a plan buys later isn't here. `owner` is a person's id or "joint". */
  assets: { id: string; name: string; kind: AssetKind; owner: string; state: string; value: number; basis: number; loan: Loan | null }[];
  /** `insured` is a person's id or "both". `ends` is absent when it depends on the freedom plan (when someone stops working, say). */
  policies: { id: string; name: string; insured: string; kind: "term" | "permanent"; benefit: number; premium: number; ends?: { type: "year"; year: number } | null }[];
  /** Where the figures above came from, by the keys the plan uses. */
  sources: Record<string, FigureSource>;
  /** The day each yearly job was last done, by its id (see rounds.ts). */
  rounds?: Record<string, string>;
}

export type Raw = Record<string, unknown>;

const PERSON = ["name", "birthYear", "birthMonth"];
const SAVINGS = ["detail", "balance", "groups"];
const ACCOUNT = ["name", "provider", "kind", "owner", "balance", "beneficiary"];
const ASSET = ["name", "kind", "owner", "state", "value", "basis", "loan"];
const POLICY = ["name", "insured", "kind", "benefit", "premium"];

const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Raw => (isRaw(v) ? v : {});
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : []);

/** The fields named, and the rest. */
function part(r: Raw, keys: readonly string[]): [Raw, Raw] {
  const named: Raw = {};
  const rest: Raw = {};
  for (const [k, v] of Object.entries(r)) (keys.includes(k) ? named : rest)[k] = v;
  return [named, rest];
}

const ownedToday = (asset: Raw) => asset.purchaseGoal == null && asset.replaces == null;

/** A plan as saved, in two: the household's facts, and the freedom plan that rests on them. */
export function splitPlan(plan: Raw): { household: Raw; freedom: Raw } {
  const { synthetic, people, savings, assets, policies, tax, sources, rounds, ...freedom } = plan;
  const ids = list(people).map((p) => p.id);
  const idOf = (i: unknown) => (typeof i === "number" && ids[i] !== undefined ? ids[i] : i);
  const both = (items: Raw[], keys: readonly string[], who?: string): [Raw[], Raw[]] => {
    const pairs = items.map((x) => {
      const { id, ...fields } = x;
      const [facts, rest] = part(fields, keys);
      if (who && who in facts) facts[who] = idOf(facts[who]);
      return [{ id, ...facts }, { id, ...rest }] as const;
    });
    return [pairs.map((p) => p[0]), pairs.map((p) => p[1])];
  };

  const [who, whoRest] = both(list(people), PERSON);
  const { accounts, ...totals } = obj(savings);
  const [held, heldRest] = part(totals, SAVINGS);
  const [accountFacts, accountRest] = both(list(accounts), ACCOUNT, "owner");

  // Everything the plan owns or will own keeps its place in the freedom plan's list; one bought later is there whole.
  const [assetFacts] = both(list(assets).filter(ownedToday), ASSET, "owner");
  const assetRest = list(assets).map((a) => (ownedToday(a) ? part(a, ASSET)[1] : a));

  const [policyFacts, policyRest] = both(list(policies), POLICY, "insured");
  policyRest.forEach((p, i) => {
    if (!("ends" in p) || !(p.ends === null || obj(p.ends).type === "year")) return;
    policyFacts[i].ends = p.ends;
    delete p.ends;
  });

  const homes = list(obj(tax).homes);
  const said = obj(tax).homeSaid === true && homes.length > 0;
  const { homeSaid: _said, ...taxRest } = obj(tax);
  const { state, ...firstHome } = obj(homes[0]);

  const inHousehold = new Set([...accountFacts.map((a) => `account:${a.id}`), "savings", ...assetFacts.map((a) => `asset:${a.id}`), ...policyFacts.map((p) => `policy:${p.id}`)]);
  const [facts, sourcesRest] = part(obj(sources), [...inHousehold]);

  return {
    household: {
      version: 1,
      synthetic,
      people: who,
      state: said ? state : null,
      savings: { ...held, accounts: accountFacts },
      assets: assetFacts,
      policies: policyFacts,
      sources: facts,
      ...(rounds === undefined ? {} : { rounds }),
    },
    freedom: {
      ...freedom,
      people: whoRest,
      savings: { ...heldRest, accounts: accountRest },
      assets: assetRest,
      policies: policyRest,
      tax: said ? { ...taxRest, homes: [firstHome, ...homes.slice(1)] } : tax,
      sources: sourcesRest,
    },
  };
}

/**
 * The plan the two make together, as it would be saved whole. Without a freedom plan it holds only the household's
 * facts, for normalizePlan to fill in. The freedom plan's order stands, since it points at people by position;
 * what only the household has comes after.
 */
export function joinPlan(household: Raw, freedom: Raw | null): Raw {
  if (household.version !== 1) throw new Error("The household's facts were saved by a different version of Kumiren.");
  const plan = freedom ?? {};
  const facts = list(household.people);
  const known = new Set(facts.map((p) => p.id));
  if (list(plan.people).some((p) => !known.has(p.id))) throw new Error("The freedom plan includes someone who isn't in the household.");

  const join = (from: Raw[], onto: Raw[]): Raw[] => {
    const byId = new Map(from.map((x) => [x.id, x]));
    const placed = new Set(onto.map((x) => x.id));
    return [
      // One with a kind of its own is whole already (an asset bought later); one whose facts are gone has gone with them.
      ...onto.flatMap((x) => (byId.has(x.id) ? [{ ...byId.get(x.id), ...x }] : "kind" in x ? [x] : [])),
      ...from.filter((x) => !placed.has(x.id)),
    ];
  };

  const people = join(facts, list(plan.people));
  const at = new Map(people.map((p, i) => [p.id, i]));
  const pointed = (items: Raw[], who: string) => items.map((x) => (who in x ? { ...x, [who]: at.get(x[who]) ?? x[who] } : x));

  // An end date the household's facts give is the one that stands.
  const dated = new Set(list(household.policies).filter((p) => "ends" in p).map((p) => p.id));
  const policies = list(plan.policies).map((p) => (dated.has(p.id) ? part(p, ["ends"])[1] : p));

  const savings = obj(household.savings);
  const planSavings = obj(plan.savings);
  const homes = list(obj(plan.tax).homes);
  const tax = household.state === null ? plan.tax : { ...obj(plan.tax), homes: [{ from: null, ...homes[0], state: household.state }, ...homes.slice(1)], homeSaid: true };

  return {
    ...plan,
    version: plan.version ?? 3,
    synthetic: household.synthetic,
    people,
    savings: { ...savings, ...planSavings, accounts: join(pointed(list(savings.accounts), "owner"), list(planSavings.accounts)) },
    assets: join(pointed(list(household.assets), "owner"), list(plan.assets)),
    policies: join(pointed(list(household.policies), "insured"), policies),
    ...(tax === undefined ? {} : { tax }),
    sources: { ...obj(household.sources), ...obj(plan.sources) },
    ...(household.rounds === undefined ? {} : { rounds: household.rounds }),
  };
}
