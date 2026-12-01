import type { Advisor } from "./engine";

/** All money is in today's dollars per year unless a field says otherwise. */

export type PersonIndex = 0 | 1;

export type When =
  /** When the first of you stops working: the household's freedom date. */
  | { type: "freedom" }
  /** When this person stops working. */
  | { type: "retire"; person: PersonIndex }
  /** When the last of you has stopped working. */
  | { type: "all-retired" }
  | { type: "year"; year: number }
  | { type: "age"; person: PersonIndex; age: number };

export type Until = When | { type: "end" };

export interface Person {
  name: string;
  birthYear: number;
  /** 1–12 */
  birthMonth: number;
  /** Plan through this age. */
  lifeExpectancy: number;
  /** In their own words: what freedom looks like. */
  vision: string;
  /** The age this person stops working; quarter years allowed. */
  retireAge: number;
  /**
   * Take-home pay a year, today's dollars: what lands in the bank after tax and what you save.
   * It drives the default for the most you could save, and counts as income while this person
   * still works after the other has stopped.
   */
  workIncome: number;
}

/** need: must happen. want: important, can flex. wish: only if the money is there. */
export type Priority = "need" | "want" | "wish";
/** One person's view of a goal; "skip" means they would leave it out. */
export type Vote = Priority | "skip";

export type GoalCategory = "living" | "home" | "property" | "travel" | "health" | "family" | "giving" | "other";

export interface Goal {
  id: string;
  name: string;
  category: GoalCategory;
  /** Cost of one unit: per occurrence for recurring goals, total for one-time goals. */
  amount: number;
  /** Units, e.g. number of trips. */
  count: number;
  frequency: "recurring" | "once";
  /** Recurring goals repeat every N years; 1 = spread across every year. */
  everyYears: number;
  start: When;
  /** Exclusive. Ignored for one-time goals. */
  end: Until;
  /** The household's agreed priority; this is what the plan uses. */
  priority: Priority;
  /** Each person's own view, aligned with `people`; null = not yet given. */
  votes: (Vote | null)[];
  note: string;
  /**
   * The asset this goal buys (one-time) or keeps up (recurring). Recurring costs tied to an
   * asset only run while you own it.
   */
  asset?: string;
}

export type IncomeStream =
  | {
      id: string;
      kind: "social-security";
      name: string;
      person: PersonIndex;
      /** Annual benefit at full retirement age (67), from the SSA statement. */
      amount: number;
      /** 62–70 */
      claimAge: number;
    }
  | {
      id: string;
      kind: "other";
      /** Your own name; empty means named from `source`. */
      name: string;
      source: IncomeSource;
      /** Paid every year from `start` to `end`, or once as a lump sum at `start`. */
      payout: Payout;
      /** Per year; the whole sum when paid once. */
      amount: number;
      start: When;
      /** Ignored when paid once. */
      end: Until;
    };

export type Payout = "yearly" | "once";

/** Kinds of income that can come as one lump sum instead of payments. */
export const LUMP_SUM_SOURCES: readonly IncomeSource[] = ["pension", "annuity", "other"];

export type IncomeSource = "pension" | "work" | "annuity" | "other";

export interface IncomeSourceInfo {
  label: string;
  /** Sensible defaults when added. */
  start: When;
  end: Until;
}

export const INCOME_SOURCES: Record<IncomeSource, IncomeSourceInfo> = {
  pension: { label: "Pension", start: { type: "freedom" }, end: { type: "end" } },
  work: { label: "Part-time work", start: { type: "freedom" }, end: { type: "age", person: 0, age: 65 } },
  annuity: { label: "Annuity", start: { type: "freedom" }, end: { type: "end" } },
  other: { label: "Other income", start: { type: "freedom" }, end: { type: "end" } },
};

export type LegacyMode = "spend" | "target" | "preserve";

export interface Assumptions {
  /** Real (after-inflation) average annual return while saving. */
  returnBefore: number;
  /** Real average annual return during the freedom period. */
  returnAfter: number;
  /** Year-to-year swing (standard deviation) of returns while saving. */
  volatilityBefore: number;
  /** Year-to-year swing of returns during freedom. */
  volatilityAfter: number;
  inflation: number;
  /** Effective tax on money withdrawn to pay for goals. */
  withdrawalTax: number;
  /** Tax on the gain when a property or business is sold. */
  gainsTax: number;
  /** Yearly investment and advice fees, as a share of the balance. */
  fees: number;
  /** When true, `withdrawalTax` follows the account mix (see accounts.ts) whenever one is known. */
  withdrawalTaxAuto: boolean;
}

export type BaselineId = "health-before-medicare" | "health-medicare" | "long-term-care" | "unplanned";

/**
 * Costs nearly every household has in freedom whether or not they list them as goals.
 * The plan includes them by default; each can be adjusted or switched off.
 */
export interface BaselineCost {
  id: BaselineId;
  enabled: boolean;
  /** Per person per year in today's dollars; for "unplanned", a share of recurring goal spending. */
  amount: number;
  /** Real growth per year above general inflation (health care has outpaced it). */
  growth: number;
  /** Long-term care: the age care starts. */
  startAge?: number;
  /** Long-term care: years of care. */
  years?: number;
}

export interface BaselineInfo {
  label: string;
  /** What it covers and when, in plain words. */
  explain: string;
  /** Where the default comes from. */
  basis: string;
  /** How `amount` is entered. */
  unit: "per-person" | "share";
}

export const BASELINE_INFO: Record<BaselineId, BaselineInfo> = {
  "health-before-medicare": {
    label: "Health insurance before Medicare",
    explain: "Cover and out-of-pocket costs for each of you from the day you stop working until 65, when Medicare starts. Only applies to someone who stops working before 65.",
    basis: "Unsubsidized marketplace cover for someone in their early 60s often runs $1,000 a month or more. Premium help can lower it, depending on the income you report.",
    unit: "per-person",
  },
  "health-medicare": {
    label: "Health care on Medicare",
    explain: "Medicare Part B and D premiums, a supplement or Advantage plan, dental, vision and out-of-pocket costs for each of you from 65.",
    basis: "Part B alone is $209.40 a month in 2027. Fidelity estimates a 65-year-old will spend about $185,500 on health care over retirement, not counting long-term care.",
    unit: "per-person",
  },
  "long-term-care": {
    label: "Long-term care",
    explain: "Help at home or in a facility late in life, for each of you. Medicare doesn't pay for ongoing custodial care.",
    basis: "The 2024 national median for a home health aide was about $75,500 a year (Genworth/CareScout). Assisted living and nursing homes cost more.",
    unit: "per-person",
  },
  unplanned: {
    label: "Unplanned costs",
    explain: "A cushion on top of your recurring goals for what no list catches: a new roof, a family emergency, a car that dies early.",
    basis: "A share of your recurring spending. 5% is a modest cushion; plans with older homes or more dependants may want more.",
    unit: "share",
  },
};

export const BASELINE_ORDER: BaselineId[] = ["health-before-medicare", "health-medicare", "long-term-care", "unplanned"];

export function defaultBaseline(): BaselineCost[] {
  return [
    { id: "health-before-medicare", enabled: true, amount: 14_000, growth: 0.015 },
    { id: "health-medicare", enabled: true, amount: 6_500, growth: 0.015 },
    { id: "long-term-care", enabled: true, amount: 80_000, growth: 0.01, startAge: 85, years: 2 },
    { id: "unplanned", enabled: true, amount: 0.05, growth: 0 },
  ];
}

export const DEFAULT_FEES = 0.0025;

/** How savings are entered: one total, three rough groups, or each account. */
export type SavingsDetail = "total" | "groups" | "accounts";

/** How money is taxed when it comes out. */
export type TaxBucket = "pre-tax" | "roth" | "taxable" | "cash" | "hsa";

export type AccountKind =
  | "401k"
  | "403b"
  | "457b"
  | "traditional-ira"
  | "sep-ira"
  | "roth-401k"
  | "roth-ira"
  | "hsa"
  | "brokerage"
  | "cash"
  | "retirement-other";

export interface AccountKindInfo {
  label: string;
  bucket: TaxBucket;
  /** One line on what it is. */
  hint: string;
}

export const ACCOUNT_KINDS: Record<AccountKind, AccountKindInfo> = {
  "401k": { label: "401(k)", bucket: "pre-tax", hint: "Employer plan, taxed when you withdraw." },
  "403b": { label: "403(b)", bucket: "pre-tax", hint: "Employer plan for schools and non-profits, taxed when you withdraw." },
  "457b": { label: "457(b)", bucket: "pre-tax", hint: "Government employer plan; no early-withdrawal penalty after leaving that job." },
  "traditional-ira": { label: "Traditional IRA", bucket: "pre-tax", hint: "Taxed when you withdraw; includes rollovers." },
  "sep-ira": { label: "SEP or SIMPLE IRA", bucket: "pre-tax", hint: "Self-employed or small-employer plan, taxed when you withdraw." },
  "roth-401k": { label: "Roth 401(k)", bucket: "roth", hint: "Employer plan paid in after tax; withdrawals tax-free later." },
  "roth-ira": { label: "Roth IRA", bucket: "roth", hint: "Paid in after tax; growth and withdrawals tax-free later." },
  hsa: { label: "HSA", bucket: "hsa", hint: "Health savings account: tax-free for medical costs." },
  brokerage: { label: "Brokerage", bucket: "taxable", hint: "Regular investment account; gains are taxed, reachable any time." },
  cash: { label: "Cash and savings", bucket: "cash", hint: "Savings, money market, CDs: reachable any time." },
  "retirement-other": { label: "Retirement account (type unsure)", bucket: "pre-tax", hint: "Counted as taxed on withdrawal until you set the type." },
};

export const TAX_BUCKET_LABEL: Record<TaxBucket, string> = {
  "pre-tax": "Taxed on withdrawal",
  roth: "Tax-free (Roth)",
  taxable: "Taxable brokerage",
  cash: "Cash",
  hsa: "HSA",
};

export interface Account {
  id: string;
  /** Your own name for it; empty means "named from owner, where it's held and type" (see accountLabel). */
  name: string;
  /** Where it's held, e.g. "Schwab" or "Fidelity"; part of the automatic name. */
  provider: string;
  kind: AccountKind;
  owner: PersonIndex | "joint";
  balance: number;
  /** What you put in each month. */
  monthlyContribution: number;
  /** Employer match each month. */
  employerMatch: number;
}

export interface Savings {
  /** Total invested today; derived from groups or accounts when those are used. */
  balance: number;
  /** Total saved each month (with matches); derived from accounts when those are used. */
  monthlyContribution: number;
  detail: SavingsDetail;
  groups: { retirement: number; brokerage: number; cash: number };
  accounts: Account[];
}

export const emptySavings = (): Savings => ({ balance: 0, monthlyContribution: 0, detail: "accounts", groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [] });

/** Things you own beyond your savings: they turn into cash only when sold. */
export type AssetKind = "home" | "property" | "business" | "other";

export interface AssetKindInfo {
  label: string;
  hint: string;
  /** Default real growth a year. */
  growth: number;
  /** Default cost of selling, as a share of the price. */
  sellingCosts: number;
}

export const ASSET_KINDS: Record<AssetKind, AssetKindInfo> = {
  home: { label: "Home", hint: "Where you live. Up to $250,000 of gain each ($500,000 for a couple) is tax-free when you sell.", growth: 0.01, sellingCosts: 0.07 },
  property: { label: "Property", hint: "A second home, rental or land.", growth: 0.01, sellingCosts: 0.07 },
  business: { label: "Business", hint: "A business or share of one. Its value is an estimate until someone buys it.", growth: 0, sellingCosts: 0.08 },
  other: { label: "Other asset", hint: "Anything else you could sell: collectibles, a note owed to you, a stake in a fund.", growth: 0, sellingCosts: 0.05 },
};

export const ASSET_KIND_ORDER: AssetKind[] = ["home", "property", "business", "other"];

/** A mortgage or other loan secured by the asset. Payments are fixed in dollars of the day. */
export interface Loan {
  balance: number;
  /** Yearly interest rate. */
  rate: number;
  monthlyPayment: number;
}

export interface Asset {
  id: string;
  /** Your own name; empty means named from kind and owner (see assetLabel). */
  name: string;
  kind: AssetKind;
  owner: PersonIndex | "joint";
  /** The state it's in: a code from src/states, "other" for a state without full rules, or "" when not said. A home's state is where you live for tax. */
  state: string;
  /** Today's estimated value. Unused for one bought later: its price is the purchase goal's. */
  value: number;
  /** What you paid plus improvements; the gain on a sale is measured from here. */
  basis: number;
  /** Real growth in value a year. */
  growth: number;
  /** Cost of selling as a share of the price; also taken off what it leaves behind. */
  sellingCosts: number;
  loan: Loan | null;
  /** Net rent or business distributions a year, today's dollars, counted from freedom. */
  income: number;
  /** The one-time goal that buys it later; null when you own it today. */
  purchaseGoal: string | null;
  /** When you plan to sell; null to keep it. */
  sale: { when: When } | null;
  /** The asset this one replaces, when it was bought with what a downsize freed up. */
  replaces: string | null;
  /** Rentals: depreciation already claimed, dollars of the day; taxed back at a sale. */
  depreciated: number;
  /** Rentals: depreciation claimed each year from now while you own it. */
  depreciation: number;
  /** The home you live in: money drawn against it with no payments (a reverse mortgage). */
  borrow: Borrowing | null;
}

/**
 * A reverse mortgage: draws arrive tax-free with nothing to repay while you live there; interest
 * builds on the balance, which is repaid from the sale or from what the home leaves behind, never more.
 */
export interface Borrowing {
  when: When;
  /** Today's dollars: the whole sum when "once", or a year's draws when "yearly". */
  amount: number;
  payout: "once" | "yearly";
  /** Years of yearly draws. */
  years: number;
  /** Yearly interest rate, insurance included. */
  rate: number;
}

/** Share of depreciation claimed on a rental that's taxed back when it sells (federal maximum). */
export const DEPRECIATION_RECAPTURE = 0.25;

/**
 * Life insurance. Term pays only if the insured dies before it ends; permanent pays whenever.
 * "both" is a second-to-die policy: it pays when the second of you dies.
 */
export interface Policy {
  id: string;
  /** Your own name; empty means named from who and what (see policyLabel). */
  name: string;
  insured: PersonIndex | "both";
  kind: "term" | "permanent";
  /** Paid at death, fixed in dollars of the day. */
  benefit: number;
  /** A year, fixed in dollars of the day; counted from freedom like other costs (pay covers it before). */
  premium: number;
  /** Term only: when the cover stops. */
  ends: When | null;
}

export interface Plan {
  version: 3;
  /** True while the plan still holds the made-up sample household. */
  synthetic: boolean;
  people: Person[];
  savings: Savings;
  /** Homes, property, businesses: see Asset. */
  assets: Asset[];
  /** Life insurance; see Policy. */
  policies: Policy[];
  assumptions: Assumptions;
  /** countAssets: what you own at the end, net of selling costs and loans, counts toward a legacy target. */
  legacy: { mode: LegacyMode; target: number; countAssets: boolean };
  goals: Goal[];
  /** Built-in costs beyond the goals; see BASELINE_INFO. */
  baseline: BaselineCost[];
  income: IncomeStream[];
  /** Guided setup: false until the household finishes it once. */
  setupDone: boolean;
  reviews: Reviews;
  /** Where each figure came from and when it was last checked; see figures.ts for the keys. */
  sources: Record<string, FigureSource>;
  /** What "best" means when the advisor compares options. */
  objective: Objective;
  /** Every decision recorded on the Decisions page, oldest first; the latest per key stands. */
  decisions: DecisionRecord[];
  /** How the household's tax is worked out and managed; see taxplan.ts. */
  tax: TaxSettings;
  /** The investment mix in freedom and how spending flexes after bad markets. */
  investing: InvestingSettings;
}

/** statement: read off a statement or official estimate. estimate: your own figure. */
export type SourceKind = "statement" | "estimate";

export interface FigureSource {
  kind: SourceKind;
  /** ISO date (yyyy-mm-dd) of the statement, or of when you last checked the figure. */
  asOf: string;
}

/**
 * How options are ranked, in order: needs last in at least `needsSafe` of market histories;
 * then everything funded, at the earliest freedom date; then the most left for heirs after their tax.
 */
export interface Objective {
  /** 0–1 */
  needsSafe: number;
  /** The most you could save a month until you stop working; null when unknown. */
  maxMonthlySaving: number | null;
  /** True while the figure follows take-home pay (see derive.ts); typing your own turns it off. */
  maxMonthlySavingAuto: boolean;
}

export const DEFAULT_OBJECTIVE: Objective = { needsSafe: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: true };

/**
 * conventional: cash, then brokerage, then pre-tax accounts, then HSA, then Roth.
 * proportional: from every kind of account in proportion to what it holds.
 */
export type DrawOrder = "conventional" | "proportional";

/**
 * A state you live in for tax, from a date. The first has `from: null` (today); each later one
 * starts when its `from` resolves. `state` is a code from src/states (e.g. "FL"), or "other" for a
 * state without full rules, taxed at the flat `stateRate`.
 */
export interface Residence {
  state: string;
  from: When | null;
}

export interface TaxSettings {
  /** Where you live for tax, in order; see Residence. */
  homes: Residence[];
  /** Flat income tax rate for a home of "other": on what's federally taxed, other than Social Security. Say 0% if the state doesn't tax income. */
  stateRate: number;
  /** False until the household has said, or a home's state has told us, where they live: "other" at 0% is then a guess, not an answer. */
  homeSaid: boolean;
  /** Taxable income this year (Form 1040, line 15, last year as a guide); null when not given. */
  taxableNow: number | null;
  order: DrawOrder;
  /** Convert pre-tax savings to Roth each year in freedom up to the top of this federal bracket; null for none. */
  convertTo: number | null;
  /**
   * Income tax rate your heirs pay on inherited pre-tax accounts and HSAs, which they must empty
   * within 10 years. Their bracket, not yours: it decides whether Roth conversions help them.
   */
  heirsRate: number;
}

export const DEFAULT_TAX: TaxSettings = { homes: [{ state: "other", from: null }], stateRate: 0, homeSaid: false, taxableNow: null, order: "conventional", convertTo: null, heirsRate: 0.2 };

/**
 * A spending guardrail: in a year that starts with savings more than `behind` short of where the
 * plan expected (its median path), wants and wishes are cut by `cut` until they recover.
 */
export interface Guardrail {
  behind: number;
  cut: number;
}

export interface InvestingSettings {
  /**
   * Share in stocks in freedom, the rest in bonds. The freedom-period return and swing are taken
   * to match it; changing it moves them (see investing.ts).
   */
  stocksAfter: number;
  guardrail: Guardrail | null;
}

export const DEFAULT_INVESTING: InvestingSettings = { stocksAfter: 0.6, guardrail: null };

/** Figures an option produced, for comparing then with now. */
export interface DecisionMetrics {
  fundedRatio: number;
  lasts: number;
  needsLast: number;
  /** Freedom date, months since year 0. */
  freedom: number;
  /** What's left for heirs after their tax, today's dollars, steady path. */
  legacy: number;
  /** Share of freedom spent with wants and wishes cut by a spending guardrail. */
  cutShare?: number;
  /**
   * Share of each dollar withdrawn that goes to tax. Compare this rather than lifetime tax across
   * options: money that lasts longer is taxed for more years.
   */
  taxRate?: number;
}

export interface ActionItem {
  id: string;
  text: string;
  who: Advisor;
  /** ISO date it should be done by; null when there's no deadline. */
  due: string | null;
  /** ISO date it was done; null while open. */
  done: string | null;
}

export interface DecisionRecord {
  id: string;
  /** The decision and its subject, e.g. "social-security" or "goal-priority:g-nc". */
  key: string;
  /** ISO date it was recorded. */
  date: string;
  question: string;
  /** Option chosen, by id, and as it read then. */
  choice: string;
  choiceLabel: string;
  /** What the advisor recommended then; null when it was yours alone to answer. */
  recommended: string | null;
  /** The advisor's reasoning then. */
  reason: string;
  /** Rested on figures the engine can't model fully yet (e.g. account-level tax). */
  provisional: boolean;
  /** Each person's agreement, aligned with `people`. */
  agreed: boolean[];
  note: string;
  /** The chosen option's figures then; null for decisions the projection doesn't price. */
  metrics: DecisionMetrics | null;
  /** The inputs it rested on; when they change, it's worth revisiting. */
  basis: string;
  actions: ActionItem[];
}

/** Key figures at the moment a setup or check-in was completed. */
export interface Snapshot {
  balance: number;
  monthlyContribution: number;
  /** Real annual return while saving, after fees, that the plan assumed then. */
  returnBefore: number;
  fundedRatio: number;
  /** Chance the money lasts, 0–1. */
  lasts: number;
  nestEgg: number;
  projectedAtFreedom: number;
  requiredMonthly: number | null;
  /** Freedom date, months since year 0. */
  freedomMonth: number;
  averageAnnualCost: number;
}

export interface ReviewRecord {
  id: string;
  /** ISO date the review was completed. */
  date: string;
  kind: "setup" | "check-in";
  /** What changed, in plain sentences. */
  changes: string[];
  notes: string;
  snapshot: Snapshot;
}

export interface Reviews {
  /** How often to check in, in months. */
  cadenceMonths: 3 | 6 | 12;
  /** Oldest first. */
  history: ReviewRecord[];
}

/** Fills fields added after a plan file was first saved. */
/** Plans saved before per-person retirement had one shared freedom date. */
type LegacyPlan = Plan & { freedom?: { person: PersonIndex; age: number } };

function migrateRetirement(p: LegacyPlan): Person[] {
  const f = p.freedom;
  return p.people.map((person, i) => {
    if (person.retireAge !== undefined) return { ...person, workIncome: person.workIncome ?? 0 };
    if (!f) return { ...person, retireAge: 60, workIncome: 0 };
    const lead = p.people[f.person] ?? p.people[0];
    // Everyone stopped together under the old model: their age at the lead's date, to the quarter.
    const months = (lead.birthYear - person.birthYear) * 12 + (lead.birthMonth - person.birthMonth);
    const age = i === f.person ? f.age : Math.round(((f.age * 12 + months) / 12) * 4) / 4;
    return { ...person, retireAge: age, workIncome: 0 };
  });
}

/** Plans saved before assets: rental income becomes a property, and a property bought by a goal becomes an asset. */
type OldIncome = IncomeStream | (Omit<Extract<IncomeStream, { kind: "other" }>, "source"> & { source: "rental" });

function migrateAssets(p: Plan, income: OldIncome[]): { assets: Asset[]; goals: Goal[] } {
  const assets: Asset[] = [...(p.assets ?? [])];
  let goals = p.goals;
  for (const i of income) {
    if (i.kind !== "other" || i.source !== "rental") continue;
    assets.push({
      ...newAsset("property"),
      id: i.id,
      name: i.name || "Rental property",
      income: i.amount,
      sale: i.end.type === "end" ? null : { when: i.end },
    });
  }
  if (p.assets === undefined) {
    const purchases = goals.filter((g) => g.category === "property" && g.frequency === "once" && !g.asset);
    for (const g of purchases) assets.push({ ...newAsset("property"), id: `a-${g.id}`, purchaseGoal: g.id });
    goals = goals.map((g) => {
      if (purchases.includes(g)) return { ...g, asset: `a-${g.id}` };
      // Upkeep of a single property bought later belongs to it.
      if (purchases.length === 1 && g.category === "property" && g.frequency === "recurring" && !g.asset) return { ...g, asset: `a-${purchases[0].id}` };
      return g;
    });
  }
  return { assets, goals };
}

export function normalizePlan(input: Plan): Plan {
  const legacy = input as LegacyPlan;
  const { freedom: _old, ...p } = { ...legacy, people: migrateRetirement(legacy) };
  const known = new Map((p.baseline ?? []).map((b) => [b.id, b]));
  const income = p.income as OldIncome[];
  const { assets, goals } = migrateAssets(p, income);
  const tax: TaxSettings = { ...DEFAULT_TAX, ...p.tax };
  // Before version 3 nobody said whether the home state was given: a named state or a rate counts as an answer.
  const homeSaid = p.tax?.homeSaid ?? (tax.homes[0]?.state !== "other" || tax.stateRate > 0);
  const maxSaving = p.objective?.maxMonthlySaving ?? null;
  return {
    ...p,
    version: 3,
    assets: assets.map((a) => ({
      ...a,
      depreciated: a.depreciated ?? 0,
      depreciation: a.depreciation ?? 0,
      borrow: a.borrow ?? null,
      state: a.state ?? (a.kind === "home" && !a.purchaseGoal && homeSaid ? (tax.homes[0]?.state ?? "") : ""),
    })),
    policies: p.policies ?? [],
    goals,
    legacy: { ...p.legacy, countAssets: p.legacy.countAssets ?? true },
    assumptions: {
      ...p.assumptions,
      fees: p.assumptions.fees ?? DEFAULT_FEES,
      gainsTax: p.assumptions.gainsTax ?? DEFAULT_GAINS_TAX,
      withdrawalTaxAuto: p.assumptions.withdrawalTaxAuto ?? true,
    },
    income: income.flatMap((i): IncomeStream[] => {
      if (i.kind === "social-security") return [i.name === `${p.people[i.person]?.name}: Social Security` ? { ...i, name: "" } : i];
      if (i.source === "rental") return [];
      return [{ ...i, source: i.source ?? "other", payout: i.payout ?? "yearly" }];
    }),
    baseline: defaultBaseline().map((d) => known.get(d.id) ?? d),
    setupDone: p.setupDone ?? false,
    reviews: p.reviews ?? { cadenceMonths: 6, history: [] },
    sources: p.sources ?? {},
    objective: { ...DEFAULT_OBJECTIVE, ...p.objective, maxMonthlySavingAuto: p.objective?.maxMonthlySavingAuto ?? maxSaving === null },
    decisions: p.decisions ?? [],
    tax: { ...tax, homeSaid },
    investing: { ...DEFAULT_INVESTING, ...p.investing },
    savings: {
      ...emptySavings(),
      ...p.savings,
      accounts: (p.savings.accounts ?? []).map((a) => ({
        ...a,
        provider: a.provider ?? "",
        name: a.name === ACCOUNT_KINDS[a.kind]?.label || a.name === "Retirement accounts" ? "" : a.name,
      })),
    },
  };
}

export const PRIORITIES: Priority[] = ["need", "want", "wish"];

export const PRIORITY_LABEL: Record<Vote, string> = {
  need: "Need",
  want: "Want",
  wish: "Wish",
  skip: "Leave out",
};

export const PRIORITY_HINT: Record<Priority, string> = {
  need: "Must happen. The plan protects these first.",
  want: "Important, but the amount or timing can flex.",
  wish: "Only if the money is there.",
};

export const CATEGORY_LABEL: Record<GoalCategory, string> = {
  living: "Everyday living",
  home: "Home",
  property: "Property",
  travel: "Travel",
  health: "Health",
  family: "Family",
  giving: "Giving",
  other: "Other",
};

export interface AssumptionPreset {
  id: "cautious" | "middle" | "optimistic";
  label: string;
  summary: string;
  values: Omit<Assumptions, "withdrawalTax" | "gainsTax" | "fees" | "withdrawalTaxAuto">;
}

/**
 * Real returns and swings for a broadly diversified, mostly-stock portfolio that
 * gets somewhat safer in freedom. "Middle" is the default.
 */
export const ASSUMPTION_PRESETS: AssumptionPreset[] = [
  {
    id: "cautious",
    label: "Cautious",
    summary: "Lower returns than the long-run past. Good for testing whether needs are safe.",
    values: { returnBefore: 0.04, returnAfter: 0.03, volatilityBefore: 0.16, volatilityAfter: 0.11, inflation: 0.035 },
  },
  {
    id: "middle",
    label: "Middle",
    summary: "Moderate returns, typical swings. A sensible default for planning.",
    values: { returnBefore: 0.05, returnAfter: 0.04, volatilityBefore: 0.15, volatilityAfter: 0.1, inflation: 0.03 },
  },
  {
    id: "optimistic",
    label: "Optimistic",
    summary: "Returns closer to the strongest long periods. Don't rely on it for needs.",
    values: { returnBefore: 0.065, returnAfter: 0.05, volatilityBefore: 0.15, volatilityAfter: 0.1, inflation: 0.025 },
  },
];

/** Long-term capital gains: 15% federal for most households; add your state's rate. */
export const DEFAULT_GAINS_TAX = 0.15;

export const DEFAULT_ASSUMPTIONS: Assumptions = { ...ASSUMPTION_PRESETS[1].values, withdrawalTax: 0.15, gainsTax: DEFAULT_GAINS_TAX, fees: DEFAULT_FEES, withdrawalTaxAuto: true };

export function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export interface GoalTemplate {
  label: string;
  goal: Omit<Goal, "id" | "votes" | "note">;
  /** The goal keeps up (recurring) or buys (one-time) an asset of this kind; see addFromTemplate. */
  asset?: AssetKind;
  /** For a purchase: the yearly cost of owning what it buys. */
  upkeep?: Omit<Goal, "id" | "votes" | "note">;
}

/** Shapes for common goals. Amounts start at zero: only you know them. */
export const GOAL_TEMPLATES: GoalTemplate[] = [
  { label: "Everyday living", goal: { name: "Everyday living", category: "living", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need" } },
  { label: "Home upkeep", asset: "home", goal: { name: "Home: tax, insurance, upkeep", category: "home", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need" } },
  {
    label: "Second home",
    asset: "property",
    goal: { name: "Second home purchase", category: "property", amount: 0, count: 1, frequency: "once", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" },
    upkeep: { name: "Second home: tax, insurance, upkeep", category: "property", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" },
  },
  { label: "Big trips", goal: { name: "Big trips", category: "travel", amount: 0, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "want" } },
  { label: "Small trips", goal: { name: "Small trips", category: "travel", amount: 0, count: 4, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
  { label: "Car every 8 years", goal: { name: "Replace a car", category: "other", amount: 0, count: 1, frequency: "recurring", everyYears: 8, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "need" } },
  { label: "Help with education", goal: { name: "Grandchildren's education", category: "family", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 80 }, priority: "wish" } },
  { label: "Gifts to family", goal: { name: "Gifts to family", category: "family", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish" } },
  { label: "Charitable giving", goal: { name: "Charitable giving", category: "giving", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish" } },
  { label: "Something else", goal: { name: "Other goal", category: "other", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
];

const goal = (g: Omit<Goal, "note"> & { note?: string }): Goal => ({ note: "", ...g });

/** A made-up household. Every figure is synthetic. */
export function samplePlan(): Plan {
  return {
    version: 3,
    synthetic: true,
    people: [
      { name: "Alex", birthYear: 1976, birthMonth: 3, lifeExpectancy: 95, retireAge: 59.5, workIncome: 0, vision: "Mornings on the porch in the mountains, a couple of real adventures a year, and no alarm clock." },
      { name: "Jordan", birthYear: 1978, birthMonth: 8, lifeExpectancy: 95, retireAge: 60, workIncome: 85_000, vision: "A place the whole family gathers every summer, and enough set aside that the kids never worry about us." },
    ],
    savings: { ...emptySavings(), detail: "total", balance: 1_400_000, monthlyContribution: 7_500 },
    assets: [
      { ...newAsset("home"), id: "a-tampa", name: "Tampa residence", owner: "joint", state: "FL", value: 780_000, basis: 410_000, loan: { balance: 240_000, rate: 0.0325, monthlyPayment: 2_150 } },
      { ...newAsset("property"), id: "a-nc", name: "NC mountain retreat", owner: "joint", purchaseGoal: "g-nc-buy" },
    ],
    policies: [
      { id: "p-alex", name: "", insured: 0, kind: "term", benefit: 1_000_000, premium: 1_800, ends: { type: "age", person: 0, age: 60 } },
    ],
    assumptions: { ...DEFAULT_ASSUMPTIONS },
    legacy: { mode: "preserve", target: 2_000_000, countAssets: true },
    goals: [
      goal({ id: "g-living", name: "Everyday living, as today", category: "living", amount: 90_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need", votes: ["need", "need"] }),
      goal({ id: "g-tampa", name: "Tampa residence: tax, insurance, upkeep", category: "home", amount: 24_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need", votes: ["need", "need"], asset: "a-tampa" }),
      goal({ id: "g-nc-buy", name: "NC mountain retreat purchase", category: "property", amount: 650_000, count: 1, frequency: "once", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want", votes: ["want", "need"], note: "The family gathering place.", asset: "a-nc" }),
      goal({ id: "g-nc-run", name: "NC retreat: tax, insurance, upkeep", category: "property", amount: 16_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want", votes: ["want", "need"], asset: "a-nc" }),
      goal({ id: "g-big", name: "Big trips", category: "travel", amount: 12_500, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "want", votes: ["need", "want"] }),
      goal({ id: "g-small", name: "Small trips", category: "travel", amount: 2_000, count: 5, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish", votes: ["want", "wish"] }),
      goal({ id: "g-car", name: "Replace a car", category: "other", amount: 45_000, count: 1, frequency: "recurring", everyYears: 8, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "need", votes: ["need", "want"] }),
    ],
    baseline: defaultBaseline(),
    setupDone: false,
    reviews: { cadenceMonths: 6, history: [] },
    sources: {},
    objective: { ...DEFAULT_OBJECTIVE },
    decisions: [],
    tax: { ...DEFAULT_TAX, homes: [{ state: "FL", from: null }], homeSaid: true },
    investing: { ...DEFAULT_INVESTING },
    income: [
      { id: "i-ss-a", kind: "social-security", name: "", person: 0, amount: 36_000, claimAge: 67 },
      { id: "i-ss-j", kind: "social-security", name: "", person: 1, amount: 29_000, claimAge: 67 },
    ],
  };
}

/** The birth year a blank plan gives everyone: a stand-in until someone types a real one. */
export const placeholderBirthYear = (today: Date) => today.getFullYear() - 45;

/** Nothing entered yet: no priced goal, no savings and no assets, so any outcome figure would be made up. */
export const isBlankPlan = (p: Plan) =>
  p.savings.balance <= 0 && p.savings.monthlyContribution <= 0 && p.assets.length === 0 && p.goals.every((g) => !(g.amount > 0));

export function blankPlan(today: Date): Plan {
  const year = placeholderBirthYear(today);
  return {
    ...samplePlan(),
    synthetic: false,
    people: [
      { name: "Person 1", birthYear: year, birthMonth: 1, lifeExpectancy: 95, retireAge: 60, workIncome: 0, vision: "" },
      { name: "Person 2", birthYear: year, birthMonth: 1, lifeExpectancy: 95, retireAge: 60, workIncome: 0, vision: "" },
    ],
    savings: emptySavings(),
    assets: [],
    policies: [],
    goals: [{ ...GOAL_TEMPLATES[0].goal, id: newId(), votes: [null, null], note: "" }],
    baseline: defaultBaseline(),
    setupDone: false,
    income: [],
    objective: { ...DEFAULT_OBJECTIVE },
    tax: { ...DEFAULT_TAX, homes: [{ state: "other", from: null }] },
    investing: { ...DEFAULT_INVESTING },
  };
}

/** What to call an income stream: your own name, or who and what it is. */
export function incomeLabel(i: IncomeStream, people: Person[]): string {
  if (i.name.trim()) return i.name.trim();
  if (i.kind === "social-security") {
    const who = people[i.person]?.name?.trim();
    return who ? `${who}'s Social Security` : "Social Security";
  }
  return INCOME_SOURCES[i.source ?? "other"].label;
}

export function newIncome(source: IncomeSource): Extract<IncomeStream, { kind: "other" }> {
  const info = INCOME_SOURCES[source];
  return { id: newId(), kind: "other", name: "", source, payout: "yearly", amount: 0, start: info.start, end: info.end };
}

/** An asset of this kind with sensible defaults, owned today and kept. */
export function newAsset(kind: AssetKind): Asset {
  const info = ASSET_KINDS[kind];
  return {
    id: newId(),
    name: "",
    kind,
    owner: "joint",
    state: "",
    value: 0,
    basis: 0,
    growth: info.growth,
    sellingCosts: info.sellingCosts,
    loan: null,
    income: 0,
    purchaseGoal: null,
    sale: null,
    replaces: null,
    depreciated: 0,
    depreciation: 0,
    borrow: null,
  };
}

/** What to call an asset: your own name, the goal that buys it, or whose and what it is. */
export function assetLabel(a: Asset, plan: Pick<Plan, "goals" | "people">): string {
  if (a.name.trim()) return a.name.trim();
  const purchase = a.purchaseGoal ? plan.goals.find((g) => g.id === a.purchaseGoal) : undefined;
  if (purchase?.name.trim()) return purchase.name.trim().replace(/\s+purchase$/i, "");
  const kind = ASSET_KINDS[a.kind].label;
  const owner = a.owner === "joint" ? undefined : plan.people[a.owner]?.name?.trim();
  return owner && plan.people.length > 1 ? `${owner}'s ${kind.toLowerCase()}` : kind;
}

/** What to call a policy: your own name, or whose and what it is. */
export function policyLabel(p: Policy, people: Person[]): string {
  if (p.name.trim()) return p.name.trim();
  const kind = p.kind === "term" ? "term life" : "permanent life";
  if (p.insured === "both") return "Second-to-die life insurance";
  const who = people[p.insured]?.name?.trim();
  return who ? `${who}'s ${kind} insurance` : `${kind[0].toUpperCase()}${kind.slice(1)} insurance`;
}

export function newPolicy(insured: Policy["insured"] = 0): Policy {
  return { id: newId(), name: "", insured, kind: "term", benefit: 0, premium: 0, ends: insured === "both" ? null : { type: "age", person: insured, age: 65 } };
}
