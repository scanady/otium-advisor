import type { Advisor } from "./engine.ts";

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
  /** Stays with them for good: other files point at people by it. */
  id: string;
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

/**
 * What can be cut when money runs short, apart from built-in costs and needs, which are never cut.
 * "legacy" is what you leave behind (counts only when the household chose to leave a set amount or the savings intact).
 */
export type CutLayer = "wish" | "want" | "legacy";
export const CUT_LAYERS: CutLayer[] = ["wish", "want", "legacy"];
/** Cut first to last: wishes, then wants, then what you leave. */
export const DEFAULT_CUT_ORDER: readonly CutLayer[] = ["wish", "want", "legacy"];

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
  /** Real growth per year above general inflation; absent = the rate for its kind in `assumptions.costGrowth`. */
  growth?: number;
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
      /**
       * True: rises with inflation, so `amount` is in today's dollars. False: a fixed dollar
       * amount (most pensions and annuities), so it buys less each year.
       */
      indexed: boolean;
      /** When it isn't `indexed`: how much the dollar amount goes up each year once it is paid, e.g. 0.02. None when absent. */
      rise?: number;
      start: When;
      /** Ignored when paid once. */
      end: Until;
      /** Whose it is: payments stop, or drop to `survivor`, when they die. "joint", or not answered, runs while either of you lives. */
      owner?: PersonIndex | "joint";
      /** Share of the payments the other person keeps after the owner dies, 0 to 1; not answered counts as none. */
      survivor?: number;
    };

export type Payout = "yearly" | "once";

/** Kinds of income that can go on to the other person when the one who earned it dies. */
export const SURVIVOR_SOURCES: readonly IncomeSource[] = ["pension", "annuity"];

/** Kinds of income that can come as one lump sum instead of payments. */
export const LUMP_SUM_SOURCES: readonly IncomeSource[] = ["pension", "annuity", "other"];

export type IncomeSource = "pension" | "work" | "annuity" | "other";

export interface IncomeSourceInfo {
  label: string;
  /** Sensible defaults when added. */
  start: When;
  end: Until;
  /** Whether payments usually rise with inflation. */
  indexed: boolean;
}

export const INCOME_SOURCES: Record<IncomeSource, IncomeSourceInfo> = {
  pension: { label: "Pension", start: { type: "freedom" }, end: { type: "end" }, indexed: false },
  work: { label: "Part-time work", start: { type: "freedom" }, end: { type: "age", person: 0, age: 65 }, indexed: true },
  annuity: { label: "Annuity", start: { type: "freedom" }, end: { type: "end" }, indexed: false },
  other: { label: "Other income", start: { type: "freedom" }, end: { type: "end" }, indexed: true },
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
  /** Real growth per year above general inflation for each kind of goal; a goal can set its own. */
  costGrowth: Record<GoalCategory, number>;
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
    basis: "Part B alone is $209.40 a month in 2027. Fidelity estimates a 65-year-old will spend about $185,500 on health care in the years after work, not counting long-term care.",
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
  /**
   * Whether the beneficiary form on this account is named and current: "yes", or "unsure". Absent: not asked yet.
   * Asked only of retirement accounts and HSAs; a beneficiary form overrides a will for them.
   */
  beneficiary?: "yes" | "unsure";
}

export interface Savings {
  /** Total invested today; derived from groups or accounts when those are used. */
  balance: number;
  /** Total saved each month (with matches); derived from accounts when those are used. */
  monthlyContribution: number;
  /**
   * What the household has seen go into savings each month, when the plan assumes more or less than that: set when a decision
   * changes the saving, cleared once someone says what they save now. Absent: the plan's saving is what happens today.
   */
  confirmedContribution?: number;
  detail: SavingsDetail;
  groups: { retirement: number; brokerage: number; cash: number };
  accounts: Account[];
}

export const emptySavings = (): Savings => ({ balance: 0, monthlyContribution: 0, detail: "accounts", groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [] });

/** The monthly saving the household has confirmed, which is the plan's own unless a decision has changed it and nobody has yet seen the change. */
export const confirmedSaving = (p: Pick<Plan, "savings">): number => p.savings.confirmedContribution ?? p.savings.monthlyContribution;

/** The saving seen going in: the plan's own saving is what happens today. */
export function confirmSaving(p: Plan): Plan {
  const { confirmedContribution: _seen, ...savings } = p.savings;
  return { ...p, savings };
}

/** What the plan assumes each month beyond what is confirmed: positive for a rise still to put in place, negative for a cut. */
export const unconfirmedSaving = (p: Pick<Plan, "savings">): number => p.savings.monthlyContribution - confirmedSaving(p);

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

/** How a home bought later is paid for when not in cash: part down, the rest borrowed at purchase and repaid in even monthly payments. */
export interface Mortgage {
  /** Share of the price paid up front, 0 to 1. */
  down: number;
  /** Yearly interest rate. */
  rate: number;
  years: number;
}

/** Where a mortgage starts until someone says otherwise: a fifth down over 30 years, at a rate to check on the day. */
export const DEFAULT_MORTGAGE: Mortgage = { down: 0.2, rate: 0.065, years: 30 };

/** The even monthly payment that repays `borrowed` with interest. */
export function mortgagePayment(borrowed: number, { rate, years }: Mortgage): number {
  const n = Math.max(1, Math.round(years * 12));
  const r = rate / 12;
  return r === 0 ? borrowed / n : (borrowed * r) / (1 - Math.pow(1 + r, -n));
}

/** The goal that buys what this one belongs to: a second home's upkeep is part of buying it. Undefined for the purchase itself, and for what you own today. */
export function purchaseOf(plan: Pick<Plan, "goals" | "assets">, g: Goal): Goal | undefined {
  if (!g.asset) return undefined;
  const id = plan.assets.find((a) => a.id === g.asset)?.purchaseGoal;
  return id && id !== g.id ? plan.goals.find((x) => x.id === id) : undefined;
}

/** The goals a household weighs: every one but what comes with a home they mean to buy, which is part of buying it. */
export const listedGoals = (plan: Pick<Plan, "goals" | "assets">): Goal[] => plan.goals.filter((g) => !purchaseOf(plan, g));

/** The plan with a goal's priority set; a home's upkeep always has the priority of the home. */
export function withPriority(plan: Plan, id: string, priority: Priority): Plan {
  return { ...plan, goals: plan.goals.map((g) => (g.id === id || purchaseOf(plan, g)?.id === id ? { ...g, priority } : g)) };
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
  /** Bought later: how it is paid for; absent when in cash. */
  mortgage?: Mortgage;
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
  /** One-time goals they have done, and the day: no longer part of what the plan pays for. */
  finished?: { goal: Goal; on: string }[];
  /** What to do with money the plan doesn't need, once they have said (see scoreboard.ts). */
  extra?: "keep" | "sooner" | "spend";
  /** The day each yearly job was last done, by its id (see rounds.ts). */
  rounds?: Record<string, string>;
  /** What "best" means when the advisor compares options. */
  objective: Objective;
  /**
   * What goes first when money runs short, first to last: every layer exactly once. Built-in costs
   * and needs are never cut and can't be reordered. Within a layer, goals are cut last-listed first.
   */
  cutOrder: CutLayer[];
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
 * How options are ranked, in order: needs met in at least `needsHold` of market histories (the
 * worse-market bar); then the most funded, at the earliest freedom date; then the most left for heirs after their tax.
 */
export interface Objective {
  /**
   * 0–1: the share of market histories in which built-in costs and needs must still be met. At 0.9
   * that is "needs are met even in a worse market (1 in 10)". Saved as `needsSafe` before the freedom answer.
   */
  needsHold: number;
  /** The most you could save a month until you stop working; null when unknown. */
  maxMonthlySaving: number | null;
  /** True once the household has moved the bar themselves in What matters to us; until then 85% is Kumiren's starting point, not their word. */
  needsHoldSet?: boolean;
  /** True while the figure follows take-home pay (see derive.ts); typing your own turns it off. */
  maxMonthlySavingAuto: boolean;
}

export const DEFAULT_OBJECTIVE: Objective = { needsHold: 0.85, maxMonthlySaving: null, maxMonthlySavingAuto: true };

/** Whether the household has set the bars themselves rather than left Kumiren's starting point. */
export const barsSet = (o: Objective) => o.needsHoldSet === true || o.needsHold !== DEFAULT_OBJECTIVE.needsHold;

/**
 * conventional: cash, then brokerage, then pre-tax accounts, then Roth, then HSA.
 * proportional: from every kind of account except the HSA in proportion to what it holds, then the HSA.
 * Either way the HSA pays health costs first and is drawn for anything else only once the rest is gone.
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
  /** Total tax on last year's federal return (Form 1040, line 24) and its total income (line 9), to check the plan against; null when not given. */
  lastYearTax: number | null;
  lastYearIncome: number | null;
  order: DrawOrder;
  /** Convert pre-tax savings to Roth each year in freedom up to the top of this federal bracket; null for none. */
  convertTo: number | null;
  /**
   * Income tax rate your heirs pay on inherited pre-tax accounts and HSAs, which they must empty
   * within 10 years. Their bracket, not yours: it decides whether Roth conversions help them.
   */
  heirsRate: number;
  /**
   * True while the rate follows the plan: worked out from what heirs inherit, how many share it
   * and their own income (see heirsTax in taxplan.ts). Typing a rate turns it off; it is the way back.
   */
  heirsRateAuto: boolean;
  /** How many heirs share what's left in pre-tax accounts and HSAs, for the worked-out rate. */
  heirCount: number;
  /**
   * Each heir's own taxable income a year (Form 1040, line 15), for the worked-out rate. The default is an assumption, not a statistic:
   * a working adult child in a household with two incomes, above the US median household income (about $84,000 in 2024, Census Bureau).
   * One figure stands for every heir.
   */
  heirIncome: number;
}

export const DEFAULT_TAX: TaxSettings = { homes: [{ state: "other", from: null }], stateRate: 0, homeSaid: false, taxableNow: null, lastYearTax: null, lastYearIncome: null, order: "conventional", convertTo: null, heirsRate: 0.2, heirsRateAuto: true, heirCount: 2, heirIncome: 100_000 };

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

/** One goal, or what you leave (id "@leave"), and how much of it is funded (0–1), by name so a record still reads after the goal is gone. */
export interface MetricItem {
  id: string;
  name: string;
  funded: number;
}

/** What one named market (a worse one, 1 in 10; a better one, 1 in 4) does with an option. */
export interface MarketFunds {
  /** Built-in costs and needs are met. */
  needs: boolean;
  /** The core holds: needs, wants and what you leave. */
  core: boolean;
  /** How much is funded, for comparing options: built-in costs and needs count one, each goal as funded (a history funds a goal or not), what you leave as the share kept. */
  funds: number;
  /** What gets cut, first cut first. Needs aren't listed (see `needs`). */
  cuts: MetricItem[];
  /** What is funded here beyond the planned path, in pay order. */
  adds: MetricItem[];
  /** What you'd leave here against what you set out to, today's dollars; null when you spend it all. */
  leave: { amount: number; planned: number } | null;
  /** The month the first cut bites; null when nothing is cut. */
  from: number | null;
  /** The month built-in costs and needs can't be paid; null when they can. */
  needsFrom: number | null;
}

/** Figures an option produced, for comparing then with now: the freedom answer's two dimensions. */
export interface DecisionMetrics {
  /** On your plan: 0–1, how much of the core the steady path funds. */
  coreOnPlan: number;
  /** On your plan: 0–1, how much of built-in costs and needs the steady path funds. */
  needsOnPlan: number;
  /** On your plan: what is not fully funded, first cut first. */
  planCuts: MetricItem[];
  /** On your plan: how much of the wishes the steady path funds, 0–1; null with no wishes. */
  wishesOnPlan: number | null;
  /** 0–1: the share of market histories where the core holds. */
  coreHolds: number;
  /** 0–1: the share of market histories where built-in costs and needs are met; the worse-market bar (`objective.needsHold`) is checked against it. */
  needsHold: number;
  /** The worse market (1 in 10). */
  worse: MarketFunds;
  /** The better market (1 in 4). */
  better: MarketFunds;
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
  /** ISO date it was done; null while open. For one that comes round every year, the last time. */
  done: string | null;
  /** ISO date it was sent in or asked for, while it waits on someone else. */
  asked?: string | null;
  /** Which of them does it; absent while it is only suggested. */
  by?: PersonIndex | "both";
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
  /** On your plan: 0–1, how much of the core the steady path funded. Null in a record made before the freedom answer. */
  coreCoverage: number | null;
  /** 0–1: the share of market histories in which the core held. Null before the freedom answer, and when the histories hadn't run. */
  coreHolds: number | null;
  /** 0–1: the share of market histories in which needs held to the end. Absent in a record made before it was kept; null when the histories hadn't run. */
  needsHold?: number | null;
  nestEgg: number;
  projectedAtFreedom: number;
  requiredMonthly: number | null;
  /** Freedom date, months since year 0. */
  freedomMonth: number;
  averageAnnualCost: number;
  /**
   * The warning line then, one balance per year (year-end, today's dollars): the next check-in holds the invested total against it.
   * Null in a record made before it, and when the market runs hadn't been worked out.
   */
  warningLine: WarningPoint[] | null;
}

/** One year of a warning line. */
export interface WarningPoint {
  year: number;
  amount: number;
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

/* ------------------------------------------------------------------ loading */

/*
 * A saved file can be incomplete (written by an older version, or edited by hand) or hold null
 * where the app had NaN or Infinity, which JSON can't store. `normalizePlan` brings it up to
 * date and repairs what it can with neutral defaults, so one bad field never stops the plan from
 * opening or turns a figure into NaN. It refuses only a file with no one in it, or no birth year to plan from.
 * Something that points at a person who isn't in the plan points at the first person instead;
 * what only that person could own (their Social Security, their life cover) is dropped, as it is
 * when a partner is removed.
 */

/** The largest figure the app takes (see NumberField): beyond this a projection overflows to Infinity and NaN. */
export const MAX_FIGURE = 1e13;

type Raw = Record<string, unknown>;

const isRaw = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** One figure or choice normalizePlan couldn't use as saved and changed. `was` is the value as saved; `now` is what it became. */
export interface Repair {
  /** In plain words: which figure, e.g. `Goal "Travel": amount`. */
  what: string;
  was: unknown;
  now: unknown;
  /** How to show a number: as dollars, a count, a rate, a plain number, or a person (0 is the first). Anything else is shown as it is. */
  unit: "money" | "count" | "rate" | "number" | "person" | "text";
}

/*
 * Every repair below is reported here while normalizePlanReporting runs. Filling what an older
 * version didn't have (a field that is missing) is a migration, not a repair, and is never reported.
 */
let sink: Repair[] | null = null;
const repaired = (what: string, was: unknown, now: unknown, unit: Repair["unit"] = "text") => void sink?.push({ what, was, now, unit });
const fieldLabel = (key: string) => key.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);

/** The entries of a saved list that are objects; with `what`, an entry that isn't one is reported as left out. */
function rawList(v: unknown, what?: string): Raw[] {
  if (!Array.isArray(v)) return [];
  const kept = v.filter(isRaw);
  if (what && kept.length < v.length) repaired(`${what}: an entry that couldn't be read`, UNREADABLE, "left out");
  return kept;
}

/*
 * The model runs month by month from birth to the last year lived, so a date or age far outside
 * these means a damaged file, not a person or a plan: it would take the page forever to work out.
 */
const AGES: [number, number] = [0, 150];
const YEARS: [number, number] = [1800, 2300];
/** A yearly rate (return, inflation, fee, tax, growth): at −100% or 100% the arithmetic divides by zero. */
const RATES: [number, number] = [-0.5, 0.95];
/** A share of something: 0 to 1. */
const UNIT: [number, number] = [0, 1];

/** A number the model can use: a plain number, or one written as text, within the app's bounds (and `[low, high]`, when given); else null. */
function figure(v: unknown, [low, high]: [number, number] = [-MAX_FIGURE, MAX_FIGURE]): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= low && n <= high ? n : null;
}

/** `figure`, or `fallback`; says nothing about which. */
const finite = <F extends number | null>(v: unknown, fallback: F, range?: [number, number]): number | F => figure(v, range) ?? fallback;

/** `r[key]` as a usable number, else `fallback`. Reported when something was saved there (null counts, unless null is the fallback). */
function num<F extends number | null>(w: string, r: Raw, key: string, fallback: F, range?: [number, number]): number | F {
  const v = r[key];
  const n = figure(v, range);
  if (n !== null) return n;
  if (v !== undefined && !(v === null && fallback === null)) {
    const unit = range === RATES || range === UNIT ? "rate" : range ? "number" : key === "count" || key === "everyYears" ? "count" : "money";
    repaired(`${w}: ${fieldLabel(key)}`, v, fallback, unit);
  }
  return fallback;
}

/** `r[key]` when it is one of `allowed`, else `fallback`; reported when something was saved there. */
function pick<T extends string>(w: string, r: Raw, key: string, allowed: readonly T[], fallback: T): T {
  const v = r[key];
  if (allowed.includes(v as T)) return v as T;
  if (v !== undefined) repaired(`${w}: ${fieldLabel(key)}`, v, fallback);
  return fallback;
}

/** Whoever the file names, or the first person when that one isn't in the plan. */
const personIdx = (v: unknown, n: number): PersonIndex => (v === 1 && n > 1 ? 1 : 0);
function whoIs(w: string, field: string, v: unknown, n: number): PersonIndex {
  const out = personIdx(v, n);
  if (v !== undefined && v !== null && v !== out) repaired(`${w}: ${field}`, v, out, "person");
  return out;
}
const ownerOf = (w: string, field: string, v: unknown, n: number): PersonIndex | "joint" => (v === "joint" ? "joint" : whoIs(w, field, v, n));

function parseWhen(w: string, field: string, v: unknown, n: number): When | null {
  if (!isRaw(v)) return null;
  if (v.type === "freedom" || v.type === "all-retired") return { type: v.type };
  if (v.type === "retire") return { type: "retire", person: whoIs(w, `${field} (who stops working)`, v.person, n) };
  const year = v.type === "year" ? finite(v.year, null, YEARS) : null;
  if (year !== null) return { type: "year", year };
  const age = v.type === "age" ? finite(v.age, null, AGES) : null;
  return age !== null ? { type: "age", person: whoIs(w, `${field} (whose age)`, v.person, n), age } : null;
}

/** What a repair says was saved when it can't be put in words. */
const UNREADABLE = "something that couldn't be read";

const whenText = (v: unknown): string => {
  if (!isRaw(v)) return UNREADABLE;
  if (v.type === "freedom") return "when you reach freedom";
  if (v.type === "all-retired") return "once everyone has stopped working";
  if (v.type === "end") return "the end of the plan";
  return UNREADABLE;
};

function cleanWhen(w: string, field: string, v: unknown, n: number, fallback: When = { type: "freedom" }): When {
  const when = parseWhen(w, field, v, n);
  if (when === null && v !== undefined && v !== null) repaired(`${w}: ${field}`, UNREADABLE, whenText(fallback));
  return when ?? fallback;
}

function cleanUntil(w: string, field: string, v: unknown, n: number, fallback: Until = { type: "end" }): Until {
  if (isRaw(v) && v.type === "end") return { type: "end" };
  const when = parseWhen(w, field, v, n);
  if (when === null && v !== undefined && v !== null) repaired(`${w}: ${field}`, UNREADABLE, whenText(fallback));
  return when ?? fallback;
}

/** Gives anything without an id, or repeating one, a fresh id: edits find things by id. A repeated id is reported. */
function uniqueIds<T extends { id: string }>(items: T[], label: (x: T) => string): T[] {
  const seen = new Set<string>();
  return items.map((x) => {
    let id = x.id;
    if (id && seen.has(id)) {
      repaired(`${label(x)}: id`, id, "(a new id; another entry had the same one)");
      id = "";
    }
    while (!id || seen.has(id)) id = newId();
    seen.add(id);
    return id === x.id ? x : { ...x, id };
  });
}

/** Plans saved before per-person retirement had one shared freedom date. */
function migrateRetirement(people: Raw[], freedom: unknown): Raw[] {
  const lead = isRaw(freedom) ? { person: personIdx(freedom.person, people.length), age: finite(freedom.age, null, AGES) } : null;
  return people.map((person, i) => {
    if (finite(person.retireAge, null, AGES) !== null) return person;
    if (lead === null || lead.age === null) {
      if (person.retireAge !== undefined && person.retireAge !== null) repaired(`${text(person.name) ? `Person "${text(person.name)}"` : `Person ${i + 1}`}: age they stop working`, person.retireAge, 60, "number");
      return { ...person, retireAge: 60, workIncome: 0 };
    }
    const first = people[lead.person];
    // Everyone stopped together under the old model: their age at the lead's date, to the quarter.
    const months = (Number(first.birthYear) - Number(person.birthYear)) * 12 + (Number(first.birthMonth) - Number(person.birthMonth));
    const age = i === lead.person ? lead.age : Math.round(((lead.age * 12 + months) / 12) * 4) / 4;
    return { ...person, retireAge: age, workIncome: 0 };
  });
}

function cleanPerson(r: Raw, i: number): Person {
  const w = text(r.name) ? `Person "${text(r.name)}"` : `Person ${i + 1}`;
  const birthYear = num(w, r, "birthYear", null, YEARS);
  if (birthYear === null) throw new Error(`Person ${i + 1} has no usable birth year.`);
  return {
    ...r,
    id: text(r.id),
    name: text(r.name),
    birthYear,
    birthMonth: num(w, r, "birthMonth", 1, [1, 12]),
    lifeExpectancy: num(w, r, "lifeExpectancy", 95, AGES),
    vision: text(r.vision),
    retireAge: num(w, r, "retireAge", 60, AGES),
    workIncome: num(w, r, "workIncome", 0),
  };
}

const VOTES: readonly Vote[] = ["need", "want", "wish", "skip"];

function cleanVotes(w: string, v: unknown, n: number): (Vote | null)[] {
  const votes = Array.from({ length: n }, (_, i) => (Array.isArray(v) && VOTES.includes(v[i] as Vote) ? (v[i] as Vote) : null));
  const show = (list: unknown[]) => list.map((x) => x ?? "none").join(", ");
  if (Array.isArray(v) && (v.length !== n || v.some((x, i) => x !== votes[i]))) repaired(`${w}: votes (one per person)`, show(v), show(votes));
  return votes;
}

function cleanGoal(r: Raw, n: number): Goal {
  const w = `Goal "${text(r.name) || "unnamed"}"`;
  const { asset, growth, ...rest } = r;
  const growthRate = finite(growth, null, RATES);
  return {
    ...rest,
    id: text(r.id),
    name: text(r.name),
    category: pick(w, r, "category", CATEGORIES, "other"),
    amount: num(w, r, "amount", 0),
    count: num(w, r, "count", 1),
    frequency: pick(w, r, "frequency", ["recurring", "once"], "recurring"),
    everyYears: num(w, r, "everyYears", 1),
    start: cleanWhen(w, "start", r.start, n),
    end: cleanUntil(w, "end", r.end, n),
    priority: pick(w, r, "priority", PRIORITIES, "want"),
    // One vote per person: a missing one is not yet given, and an extra one has no one to speak for it.
    votes: cleanVotes(w, r.votes, n),
    note: text(r.note),
    ...(typeof asset === "string" && asset ? { asset } : {}),
    ...(growthRate !== null ? { growth: growthRate } : {}),
  };
}

/** Plans saved before assets: rental income becomes a property, and a property bought by a goal becomes an asset. */
function migrateAssets(saved: Raw[] | undefined, goals: Goal[], income: Raw[], n: number): { assets: Raw[]; goals: Goal[] } {
  const assets: Raw[] = [...(saved ?? [])];
  for (const i of income) {
    if (i.kind !== "other" || i.source !== "rental") continue;
    const end = cleanUntil("Rental income", "end", i.end, n);
    assets.push({ ...newAsset("property"), id: text(i.id), name: text(i.name) || "Rental property", income: finite(i.amount, 0), sale: end.type === "end" ? null : { when: end } });
  }
  if (saved === undefined) {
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

function cleanAsset(r: Raw, n: number, homeState: string | null): Asset {
  const w = `Asset "${text(r.name) || text(r.kind) || "unnamed"}"`;
  const kind = pick(w, r, "kind", ASSET_KIND_ORDER, "other");
  const info = ASSET_KINDS[kind];
  const purchaseGoal = text(r.purchaseGoal) || null;
  const loan = isRaw(r.loan) ? { ...r.loan, balance: num(w, r.loan, "balance", 0), rate: num(w, r.loan, "rate", 0, RATES), monthlyPayment: num(w, r.loan, "monthlyPayment", 0) } : null;
  // A sale or a loan against the home with no readable date isn't planned: nothing is sold or drawn on a guess.
  const saleWhen = isRaw(r.sale) ? parseWhen(w, "sale date", r.sale.when, n) : null;
  const borrowWhen = isRaw(r.borrow) ? parseWhen(w, "borrowing date", r.borrow.when, n) : null;
  if (isRaw(r.sale) && !saleWhen) repaired(`${w}: planned sale`, UNREADABLE, "no sale planned");
  if (isRaw(r.borrow) && !borrowWhen) repaired(`${w}: planned borrowing`, UNREADABLE, "no borrowing planned");
  const borrow =
    isRaw(r.borrow) && borrowWhen
      ? { ...r.borrow, when: borrowWhen, amount: num(w, r.borrow, "amount", 0), payout: pick(w, r.borrow, "payout", ["once", "yearly"], "once"), years: num(w, r.borrow, "years", 0, AGES), rate: num(w, r.borrow, "rate", 0, RATES) }
      : null;
  return {
    ...r,
    id: text(r.id),
    name: text(r.name),
    kind,
    owner: ownerOf(w, "owner", r.owner, n),
    // Before version 3 a home's state wasn't kept: it's where the household said they live.
    state: typeof r.state === "string" ? r.state : kind === "home" && !purchaseGoal && homeState !== null ? homeState : "",
    value: num(w, r, "value", 0),
    basis: num(w, r, "basis", 0),
    growth: num(w, r, "growth", info.growth, RATES),
    sellingCosts: num(w, r, "sellingCosts", info.sellingCosts, RATES),
    loan: loan as Loan | null,
    income: num(w, r, "income", 0),
    purchaseGoal,
    sale: isRaw(r.sale) && saleWhen ? { ...r.sale, when: saleWhen } : null,
    replaces: text(r.replaces) || null,
    depreciated: num(w, r, "depreciated", 0),
    depreciation: num(w, r, "depreciation", 0),
    borrow: borrow as Borrowing | null,
    mortgage:
      purchaseGoal && isRaw(r.mortgage)
        ? { down: num(w, r.mortgage, "down", DEFAULT_MORTGAGE.down, [0, 1]), rate: num(w, r.mortgage, "rate", DEFAULT_MORTGAGE.rate, RATES), years: num(w, r.mortgage, "years", DEFAULT_MORTGAGE.years, [1, 40]) }
        : undefined,
  };
}

function cleanAccount(r: Raw, n: number): Account {
  const w = `Account "${text(r.name) || text(r.provider) || "unnamed"}"`;
  const kind = pick(w, r, "kind", Object.keys(ACCOUNT_KINDS) as AccountKind[], "retirement-other");
  const name = text(r.name);
  const { beneficiary, ...rest } = r;
  return {
    ...rest,
    id: text(r.id),
    // A name that only repeats the type is cleared, so it follows the type and owner as they change.
    name: name === ACCOUNT_KINDS[kind].label || name === "Retirement accounts" ? "" : name,
    provider: text(r.provider),
    kind,
    owner: ownerOf(w, "owner", r.owner, n),
    balance: num(w, r, "balance", 0),
    monthlyContribution: num(w, r, "monthlyContribution", 0),
    employerMatch: num(w, r, "employerMatch", 0),
    // Not asked yet is simply absent; anything else the file holds there is not an answer.
    ...(beneficiary === "yes" || beneficiary === "unsure" ? { beneficiary } : {}),
  };
}

function cleanSavings(v: unknown, n: number): Savings {
  const w = "Savings";
  const r = isRaw(v) ? v : {};
  const g = isRaw(r.groups) ? r.groups : {};
  const accounts = uniqueIds(
    rawList(r.accounts, "Savings accounts").map((a) => cleanAccount(a, n)),
    (a) => `Account "${a.name || a.provider || ACCOUNT_KINDS[a.kind].label}"`,
  );
  const groups = { retirement: num(w, g, "retirement", 0), brokerage: num(w, g, "brokerage", 0), cash: num(w, g, "cash", 0) };
  const detail = pick(w, r, "detail", ["total", "groups", "accounts"], accounts.length > 0 ? "accounts" : "total");
  // The totals follow the groups or accounts, as accounts.ts keeps them after every edit; with none to add up, the file's own stand.
  const balance = (detail === "groups" ? groups.retirement + groups.brokerage + groups.cash : detail === "accounts" ? accounts.reduce((a, x) => a + x.balance, 0) : 0) || num(w, r, "balance", 0);
  const monthlyContribution = (detail === "accounts" ? accounts.reduce((a, x) => a + x.monthlyContribution + x.employerMatch, 0) : 0) || num(w, r, "monthlyContribution", 0);
  const given = r.confirmedContribution;
  const confirmedContribution = typeof given === "number" && Number.isFinite(given) && given >= 0 && Math.abs(given - monthlyContribution) >= 0.5 ? given : undefined;
  const { confirmedContribution: _unchecked, ...rest } = r;
  return { ...rest, detail, balance, monthlyContribution, groups, accounts, ...(confirmedContribution === undefined ? {} : { confirmedContribution }) };
}

function cleanIncome(r: Raw, n: number, people: Person[]): IncomeStream[] {
  const w = `Income "${text(r.name) || text(r.source) || text(r.kind) || "unnamed"}"`;
  if (r.kind === "social-security") {
    // Their benefit goes with them when they aren't in the plan.
    if (r.person === 1 && n < 2) {
      repaired(w, "belongs to a person who isn't in the plan", "left out");
      return [];
    }
    const person = whoIs(w, "person", r.person, n);
    const name = text(r.name);
    return [{ ...r, id: text(r.id), kind: "social-security", name: name === `${people[person]?.name}: Social Security` ? "" : name, person, amount: num(w, r, "amount", 0), claimAge: num(w, r, "claimAge", 67, AGES) }];
  }
  // An old rental became a property (see migrateAssets); a kind nobody knows can't be read.
  if (r.source === "rental") return [];
  if (r.kind !== undefined && r.kind !== "other") {
    repaired(w, "an income of a kind this version doesn't know", "left out");
    return [];
  }
  const source = pick(w, r, "source", Object.keys(INCOME_SOURCES) as IncomeSource[], "other");
  const info = INCOME_SOURCES[source];
  return [
    {
      ...r,
      id: text(r.id),
      kind: "other",
      name: text(r.name),
      source,
      payout: pick(w, r, "payout", ["yearly", "once"], "yearly"),
      amount: num(w, r, "amount", 0),
      indexed: typeof r.indexed === "boolean" ? r.indexed : info.indexed,
      rise: typeof r.rise === "number" && r.rise > 0 && r.rise <= 0.2 ? r.rise : undefined,
      start: cleanWhen(w, "start", r.start, n, info.start),
      end: cleanUntil(w, "end", r.end, n, info.end),
      owner: r.owner === undefined || r.owner === null ? undefined : ownerOf(w, "owner", r.owner, n),
      survivor: typeof r.survivor === "number" && Number.isFinite(r.survivor) ? Math.min(1, Math.max(0, r.survivor)) : undefined,
    },
  ];
}

function cleanPolicy(r: Raw, n: number): Policy[] {
  const w = `Policy "${text(r.name) || "life insurance"}"`;
  if (r.insured === 1 && n < 2) {
    repaired(w, "insures a person who isn't in the plan", "left out");
    return [];
  }
  return [
    {
      ...r,
      id: text(r.id),
      name: text(r.name),
      insured: r.insured === "both" && n > 1 ? "both" : whoIs(w, "insured", r.insured, n),
      kind: pick(w, r, "kind", ["term", "permanent"], "term"),
      benefit: num(w, r, "benefit", 0),
      premium: num(w, r, "premium", 0),
      ends: r.ends == null ? null : cleanWhen(w, "end date", r.ends, n),
    },
  ];
}

function cleanAssumptions(v: unknown): Assumptions {
  const w = "Assumptions";
  const r = isRaw(v) ? v : {};
  const d = DEFAULT_ASSUMPTIONS;
  const growth = isRaw(r.costGrowth) ? r.costGrowth : {};
  return {
    ...r,
    returnBefore: num(w, r, "returnBefore", d.returnBefore, RATES),
    returnAfter: num(w, r, "returnAfter", d.returnAfter, RATES),
    volatilityBefore: num(w, r, "volatilityBefore", d.volatilityBefore, RATES),
    volatilityAfter: num(w, r, "volatilityAfter", d.volatilityAfter, RATES),
    inflation: num(w, r, "inflation", d.inflation, RATES),
    withdrawalTax: num(w, r, "withdrawalTax", d.withdrawalTax, RATES),
    gainsTax: num(w, r, "gainsTax", DEFAULT_GAINS_TAX, RATES),
    fees: num(w, r, "fees", DEFAULT_FEES, RATES),
    withdrawalTaxAuto: typeof r.withdrawalTaxAuto === "boolean" ? r.withdrawalTaxAuto : true,
    costGrowth: Object.fromEntries(CATEGORIES.map((k) => [k, finite(growth[k], DEFAULT_COST_GROWTH[k], RATES)])) as Record<GoalCategory, number>,
  };
}

function cleanTax(v: unknown, n: number): TaxSettings {
  const w = "Taxes";
  const r = isRaw(v) ? v : {};
  const homes = rawList(r.homes).map((h, i) => ({ state: text(h.state) || "other", from: i === 0 || h.from == null ? null : cleanWhen(w, "date of moving to a home state", h.from, n) }));
  const stateRate = num(w, r, "stateRate", 0, RATES);
  return {
    ...r,
    homes: homes.length > 0 ? homes : DEFAULT_TAX.homes,
    stateRate,
    // Before version 3 nobody said whether the home state was given: a named state or a rate counts as an answer.
    homeSaid: typeof r.homeSaid === "boolean" ? r.homeSaid : (homes[0]?.state ?? "other") !== "other" || stateRate > 0,
    taxableNow: num(w, r, "taxableNow", null),
    lastYearTax: num(w, r, "lastYearTax", null),
    lastYearIncome: num(w, r, "lastYearIncome", null),
    order: pick(w, r, "order", ["conventional", "proportional"], DEFAULT_TAX.order),
    convertTo: num(w, r, "convertTo", null),
    heirsRate: num(w, r, "heirsRate", DEFAULT_TAX.heirsRate, RATES),
    // Before this was asked the rate was one figure, 20% unless typed: a saved 20% (or none) is the old starting point, so it now follows the plan.
    heirsRateAuto: typeof r.heirsRateAuto === "boolean" ? r.heirsRateAuto : r.heirsRate === undefined || r.heirsRate === DEFAULT_TAX.heirsRate,
    heirCount: Math.round(num(w, r, "heirCount", DEFAULT_TAX.heirCount, [1, 12])),
    heirIncome: num(w, r, "heirIncome", DEFAULT_TAX.heirIncome, [0, 100_000_000]),
  };
}

function cleanObjective(v: unknown): Objective {
  const w = "Savings objective";
  const r = isRaw(v) ? v : {};
  const maxMonthlySaving = num(w, r, "maxMonthlySaving", null);
  // Saved as `needsSafe` before the freedom answer: the same figure, renamed.
  const { needsSafe: _renamed, ...rest } = r;
  const saved = r.needsHold !== undefined ? "needsHold" : "needsSafe";
  return {
    ...rest,
    needsHold: num(w, r, saved, DEFAULT_OBJECTIVE.needsHold, UNIT),
    maxMonthlySaving,
    maxMonthlySavingAuto: typeof r.maxMonthlySavingAuto === "boolean" ? r.maxMonthlySavingAuto : maxMonthlySaving === null,
  };
}

/** Every layer exactly once: the saved order with anything unknown or repeated dropped, then what's missing in the default order. Nothing saved is the default. */
function cleanCutOrder(v: unknown): CutLayer[] {
  if (v === undefined) return [...DEFAULT_CUT_ORDER];
  const saved = Array.isArray(v) ? v : [];
  const kept = saved.filter((l, i): l is CutLayer => CUT_LAYERS.includes(l as CutLayer) && saved.indexOf(l) === i);
  const order = [...kept, ...DEFAULT_CUT_ORDER.filter((l) => !kept.includes(l))];
  if (order.length !== saved.length || order.some((l, i) => l !== saved[i])) repaired("Cut order", Array.isArray(v) ? saved.join(", ") : v, order.join(", "));
  return order;
}

function cleanInvesting(v: unknown): InvestingSettings {
  const w = "Investing";
  const r = isRaw(v) ? v : {};
  const behind = isRaw(r.guardrail) ? num(w, r.guardrail, "behind", null, UNIT) : null;
  const cut = isRaw(r.guardrail) ? num(w, r.guardrail, "cut", null, UNIT) : null;
  return { ...r, stocksAfter: num(w, r, "stocksAfter", DEFAULT_INVESTING.stocksAfter, UNIT), guardrail: behind !== null && cut !== null ? { behind, cut } : null };
}

/** Built-in costs: every one there is, each as the file has it (or the default when it has none or a bad figure). */
function cleanBaseline(v: unknown): BaselineCost[] {
  const saved = rawList(v);
  return defaultBaseline().map((d) => {
    const b = saved.find((x) => x.id === d.id);
    if (!b) return d;
    const w = `Built-in cost "${d.id}"`;
    return {
      ...b,
      id: d.id,
      enabled: typeof b.enabled === "boolean" ? b.enabled : d.enabled,
      amount: num(w, b, "amount", d.amount),
      growth: num(w, b, "growth", d.growth, RATES),
      ...(d.startAge !== undefined && d.years !== undefined ? { startAge: num(w, b, "startAge", d.startAge, AGES), years: num(w, b, "years", d.years, AGES) } : {}),
    };
  });
}

const checkIn = (h: { date?: unknown }) => `Check-in ${text(h.date).slice(0, 10) || "record"}`;

function cleanSnapshot(v: unknown, w: string): Snapshot {
  const r = isRaw(v) ? v : {};
  return {
    ...r,
    balance: num(w, r, "balance", 0),
    monthlyContribution: num(w, r, "monthlyContribution", 0),
    returnBefore: num(w, r, "returnBefore", 0),
    coreCoverage: num(w, r, "coreCoverage", null),
    coreHolds: num(w, r, "coreHolds", null),
    ...(r.needsHold === undefined ? {} : { needsHold: num(w, r, "needsHold", null) }),
    nestEgg: num(w, r, "nestEgg", 0),
    projectedAtFreedom: num(w, r, "projectedAtFreedom", 0),
    requiredMonthly: num(w, r, "requiredMonthly", null),
    freedomMonth: num(w, r, "freedomMonth", 0),
    averageAnnualCost: num(w, r, "averageAnnualCost", 0),
    warningLine: cleanWarningLine(r.warningLine),
  };
}

/** A saved warning line: the years that read as a year and an amount, in order; null when none do. */
function cleanWarningLine(v: unknown): WarningPoint[] | null {
  if (!Array.isArray(v)) return null;
  const points = v.flatMap((p): WarningPoint[] => (isRaw(p) && figure(p.year) !== null && figure(p.amount) !== null ? [{ year: Math.round(p.year as number), amount: p.amount as number }] : []));
  return points.length ? points.sort((a, b) => a.year - b.year) : null;
}

function cleanReviews(v: unknown): Reviews {
  const r = isRaw(v) ? v : {};
  const cadence = r.cadenceMonths === 3 || r.cadenceMonths === 6 || r.cadenceMonths === 12 ? r.cadenceMonths : 6;
  if (r.cadenceMonths !== undefined && r.cadenceMonths !== cadence) repaired("Check-ins: how often (months)", r.cadenceMonths, cadence, "number");
  return {
    ...r,
    cadenceMonths: cadence,
    history: uniqueIds(rawList(r.history, "Check-ins").map(
      (h): ReviewRecord => ({
        ...h,
        id: text(h.id),
        date: text(h.date),
        kind: pick(checkIn(h), h, "kind", ["setup", "check-in"], "check-in"),
        changes: Array.isArray(h.changes) ? h.changes.filter((c): c is string => typeof c === "string") : [],
        notes: text(h.notes),
        snapshot: cleanSnapshot(h.snapshot, checkIn(h)),
      }),
    ), checkIn),
  };
}

function cleanDecision(r: Raw): DecisionRecord {
  const w = `Decision "${text(r.question) || text(r.date) || "unnamed"}"`;
  const m = isRaw(r.metrics) ? r.metrics : null;
  return {
    ...r,
    id: text(r.id),
    key: text(r.key),
    date: text(r.date),
    question: text(r.question),
    choice: text(r.choice),
    choiceLabel: text(r.choiceLabel),
    recommended: typeof r.recommended === "string" ? r.recommended : null,
    reason: text(r.reason),
    provisional: r.provisional === true,
    agreed: Array.isArray(r.agreed) ? r.agreed.map(Boolean) : [],
    note: text(r.note),
    // Records made before the freedom answer hold figures of the old kind (needs safe, everything funded): they price nothing now.
    metrics: m && typeof m.coreOnPlan === "number" && isRaw(m.worse) && isRaw(m.better) ? ({ ...m, coreOnPlan: num(w, m, "coreOnPlan", 0), needsOnPlan: num(w, m, "needsOnPlan", 1), coreHolds: num(w, m, "coreHolds", 0), needsHold: num(w, m, "needsHold", 0), freedom: num(w, m, "freedom", 0), legacy: num(w, m, "legacy", 0) } as DecisionMetrics) : null,
    basis: text(r.basis),
    actions: uniqueIds(
      rawList(r.actions, `${w}: actions`).map(
        ({ by, asked, ...a }): ActionItem => ({ ...a, ...((by === 0 || by === 1 || by === "both") && { by }), ...(typeof asked === "string" && { asked }), id: text(a.id), text: text(a.text), who: pick(w, a, "who", ["you", "planner", "tax", "estate", "insurance"], "you"), due: typeof a.due === "string" ? a.due : null, done: typeof a.done === "string" ? a.done : null }),
      ),
      (a) => `${w}: action "${a.text}"`,
    ),
  };
}

function cleanSources(v: unknown): Record<string, FigureSource> {
  const out: Record<string, FigureSource> = {};
  if (isRaw(v)) for (const [key, s] of Object.entries(v)) if (isRaw(s) && typeof s.asOf === "string" && (s.kind === "statement" || s.kind === "estimate")) out[key] = { kind: s.kind, asOf: s.asOf };
  return out;
}

/**
 * Brings a saved plan up to date and repairs what can be repaired (see the notes above).
 * Throws, saying why, only for a file that can't be a plan at all. Normalizing a normalized plan changes nothing.
 */
export function normalizePlan(input: unknown): Plan {
  return normalizePlanReporting(input).plan;
}

/** `normalizePlan`, and what it had to repair: figures and choices that couldn't be used as saved. Filling what an older version lacked is not a repair. */
export function normalizePlanReporting(input: unknown): { plan: Plan; repairs: Repair[] } {
  const outer = sink;
  const repairs: Repair[] = [];
  sink = repairs;
  try {
    return { plan: buildPlan(input), repairs };
  } finally {
    sink = outer;
  }
}

function buildPlan(input: unknown): Plan {
  if (!isRaw(input)) throw new Error("The file isn't a plan.");
  const { freedom, ...saved } = input;
  const rawPeople = rawList(saved.people, "People");
  if (rawPeople.length === 0) throw new Error("The plan has no one in it.");
  // People saved before they had ids are numbered, so reading the same file twice gives the same ones; anyone added since has an id of their own (newId).
  const people = uniqueIds(migrateRetirement(rawPeople, freedom).map(cleanPerson).map((p, i) => (p.id ? p : { ...p, id: `person-${i + 1}` })), (p) => `Person "${p.name}"`);
  const n = people.length;
  const tax = cleanTax(saved.tax, n);
  const rawIncome = rawList(saved.income, "Income");
  const migrated = migrateAssets(
    Array.isArray(saved.assets) ? rawList(saved.assets, "Assets") : undefined,
    uniqueIds(rawList(saved.goals, "Goals").map((g) => cleanGoal(g, n)), (g) => `Goal "${g.name}"`),
    rawIncome,
    n,
  );
  const legacy: Raw = isRaw(saved.legacy) ? saved.legacy : {};
  const homeState = tax.homeSaid ? (tax.homes[0]?.state ?? "") : null;
  const assets = uniqueIds(migrated.assets.map((a) => cleanAsset(a, n, homeState)), (a) => `Asset "${a.name || a.kind}"`);
  return {
    ...saved,
    version: 3,
    synthetic: saved.synthetic === true,
    people,
    savings: cleanSavings(saved.savings, n),
    assets,
    policies: uniqueIds(rawList(saved.policies, "Policies").flatMap((p) => cleanPolicy(p, n)), (p) => `Policy "${p.name || p.kind}"`),
    assumptions: cleanAssumptions(saved.assumptions),
    legacy: {
      ...legacy,
      mode: pick("What you leave", legacy, "mode", ["spend", "target", "preserve"], "preserve"),
      target: num("What you leave", legacy, "target", 0),
      countAssets: typeof legacy.countAssets === "boolean" ? legacy.countAssets : true,
    },
    goals: migrated.goals.map((g) => ({ ...g, priority: (purchaseOf({ goals: migrated.goals, assets }, g) ?? g).priority })),
    baseline: cleanBaseline(saved.baseline),
    income: uniqueIds(rawIncome.flatMap((i) => cleanIncome(i, n, people)), (i) => `Income "${i.name || i.id}"`),
    setupDone: saved.setupDone === true,
    reviews: cleanReviews(saved.reviews),
    sources: cleanSources(saved.sources),
    ...(Array.isArray(saved.finished) ? { finished: rawList(saved.finished, "Goals done").flatMap((f) => (isRaw(f.goal) && typeof f.on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(f.on) ? [{ goal: cleanGoal(f.goal, n), on: f.on }] : [])) } : {}),
    ...(saved.extra !== undefined ? { extra: ["keep", "sooner", "spend"].includes(saved.extra as string) ? (saved.extra as "keep") : undefined } : {}),
    ...(isRaw(saved.rounds) ? { rounds: Object.fromEntries(Object.entries(saved.rounds).filter((x): x is [string, string] => typeof x[1] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x[1]))) } : {}),
    objective: cleanObjective(saved.objective),
    cutOrder: cleanCutOrder(saved.cutOrder),
    decisions: uniqueIds(rawList(saved.decisions, "Decisions").map(cleanDecision), (d) => `Decision "${d.question}"`),
    tax,
    investing: cleanInvesting(saved.investing),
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

const CATEGORIES = Object.keys(CATEGORY_LABEL) as GoalCategory[];

export interface AssumptionPreset {
  id: "cautious" | "middle" | "optimistic";
  label: string;
  summary: string;
  values: Omit<Assumptions, "withdrawalTax" | "gainsTax" | "fees" | "withdrawalTaxAuto" | "costGrowth">;
}

/**
 * Real returns and swings for a broadly diversified, mostly-stock portfolio that
 * gets somewhat safer in freedom. "Middle" is the default.
 */
export const ASSUMPTION_PRESETS: AssumptionPreset[] = [
  {
    id: "cautious",
    label: "Cautious",
    summary: "Lower returns than the long-run past. Good for testing whether the core holds.",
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

/** Health care has outpaced general inflation (the built-in health costs use the same rate); the rest keep pace. */
export const DEFAULT_COST_GROWTH: Record<GoalCategory, number> = { living: 0, home: 0, property: 0, travel: 0, health: 0.015, family: 0, giving: 0, other: 0 };

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  ...ASSUMPTION_PRESETS[1].values,
  withdrawalTax: 0.15,
  gainsTax: DEFAULT_GAINS_TAX,
  fees: DEFAULT_FEES,
  withdrawalTaxAuto: true,
  costGrowth: DEFAULT_COST_GROWTH,
};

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
      { id: "person-1", name: "Alex", birthYear: 1976, birthMonth: 3, lifeExpectancy: 95, retireAge: 59.5, workIncome: 120_000, vision: "Mornings on the porch in the mountains, a couple of real adventures a year, and no alarm clock." },
      { id: "person-2", name: "Jordan", birthYear: 1978, birthMonth: 8, lifeExpectancy: 95, retireAge: 60, workIncome: 85_000, vision: "A place the whole family gathers every summer, and enough set aside that the kids never worry about us." },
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
    cutOrder: [...DEFAULT_CUT_ORDER],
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
  p.savings.balance <= 0 && p.savings.monthlyContribution <= 0 && p.assets.length === 0 && !hasPricedGoal(p);

/** At least one goal has an amount; without one there is nothing for an outcome figure to measure. */
export const hasPricedGoal = (p: Plan) => p.goals.some((g) => g.amount > 0);

export function blankPlan(today: Date): Plan {
  const year = placeholderBirthYear(today);
  return {
    ...samplePlan(),
    synthetic: false,
    people: [
      { id: "person-1", name: "Person 1", birthYear: year, birthMonth: 1, lifeExpectancy: 95, retireAge: 60, workIncome: 0, vision: "" },
      { id: "person-2", name: "Person 2", birthYear: year, birthMonth: 1, lifeExpectancy: 95, retireAge: 60, workIncome: 0, vision: "" },
    ],
    savings: emptySavings(),
    // A new household plans to spend it all; leaving something is a choice, and 250,000 is only the amount Setup suggests then.
    legacy: { mode: "spend", target: 250_000, countAssets: true },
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

/** A goal inside a sentence, where its commas would read as more goals: "NC retreat: tax, insurance, upkeep" is "NC retreat upkeep". */
export const goalInSentence = (name: string): string => name.trim().replace(/:\s*tax, insurance,?(?: and)? upkeep$/i, " upkeep") || "an unnamed goal";

/** What to call an income stream: your own name, or who and what it is. */
export function incomeLabel(i: IncomeStream, people: Person[]): string {
  if (i.name.trim()) return i.name.trim();
  if (i.kind === "social-security") {
    const who = people[i.person]?.name?.trim();
    return who ? `${who}'s Social Security` : "Social Security";
  }
  const label = INCOME_SOURCES[i.source ?? "other"].label;
  // With two of you, one that belongs to one says whose.
  const whose = people.length > 1 && typeof i.owner === "number" ? people[i.owner]?.name?.trim() : "";
  return whose ? `${whose}'s ${label.toLowerCase()}` : label;
}

export function newIncome(source: IncomeSource): Extract<IncomeStream, { kind: "other" }> {
  const info = INCOME_SOURCES[source];
  return { id: newId(), kind: "other", name: "", source, payout: "yearly", amount: 0, indexed: info.indexed, start: info.start, end: info.end };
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

/** What a goal is called: one that buys a home goes by the home's name. */
export function goalLabel(g: Goal, plan: Pick<Plan, "goals" | "assets" | "people">): string {
  const home = plan.assets.find((a) => a.purchaseGoal === g.id);
  return home ? assetLabel(home, plan) : g.name.trim();
}

/** What to call an asset: your own name, the goal that buys it, or whose and what it is. */
export function assetLabel(a: Asset, plan: Pick<Plan, "goals" | "people">): string {
  if (a.name.trim()) return a.name.trim();
  const purchase = a.purchaseGoal ? plan.goals.find((g) => g.id === a.purchaseGoal) : undefined;
  if (purchase?.name.trim()) return purchase.name.trim().replace(/ purchase$/i, "").trimEnd();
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
