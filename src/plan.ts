/** All money is in today's dollars per year unless a field says otherwise. */

export type PersonIndex = 0 | 1;

export type When =
  | { type: "freedom" }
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
      name: string;
      /** Per year. */
      amount: number;
      start: When;
      end: Until;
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
}

export interface Plan {
  version: 2;
  /** True while the plan still holds the made-up sample household. */
  synthetic: boolean;
  people: Person[];
  freedom: { person: PersonIndex; age: number };
  savings: { balance: number; monthlyContribution: number };
  assumptions: Assumptions;
  legacy: { mode: LegacyMode; target: number };
  goals: Goal[];
  income: IncomeStream[];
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
  values: Omit<Assumptions, "withdrawalTax">;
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

export const DEFAULT_ASSUMPTIONS: Assumptions = { ...ASSUMPTION_PRESETS[1].values, withdrawalTax: 0.15 };

export function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

export interface GoalTemplate {
  label: string;
  goal: Omit<Goal, "id" | "votes" | "note">;
}

/** Shapes for common goals. Amounts start at zero: only you know them. */
export const GOAL_TEMPLATES: GoalTemplate[] = [
  { label: "Everyday living", goal: { name: "Everyday living", category: "living", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need" } },
  { label: "Home upkeep", goal: { name: "Home: tax, insurance, upkeep", category: "home", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need" } },
  { label: "Health cover until Medicare", goal: { name: "Health insurance until Medicare", category: "health", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 65 }, priority: "need" } },
  { label: "Long-term care reserve", goal: { name: "Long-term care reserve", category: "health", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "age", person: 0, age: 85 }, end: { type: "end" }, priority: "need" } },
  { label: "Second home purchase", goal: { name: "Second home purchase", category: "property", amount: 0, count: 1, frequency: "once", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
  { label: "Second home upkeep", goal: { name: "Second home: tax, insurance, upkeep", category: "property", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
  { label: "Big trips", goal: { name: "Big trips", category: "travel", amount: 0, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "want" } },
  { label: "Small trips", goal: { name: "Small trips", category: "travel", amount: 0, count: 4, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
  { label: "Car every 8 years", goal: { name: "Replace a car", category: "other", amount: 0, count: 1, frequency: "recurring", everyYears: 8, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "need" } },
  { label: "Help with education", goal: { name: "Grandchildren's education", category: "family", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 80 }, priority: "wish" } },
  { label: "Gifts to family", goal: { name: "Gifts to family", category: "family", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish" } },
  { label: "Charitable giving", goal: { name: "Charitable giving", category: "giving", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish" } },
  { label: "Something else", goal: { name: "", category: "other", amount: 0, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want" } },
];

const goal = (g: Omit<Goal, "note"> & { note?: string }): Goal => ({ note: "", ...g });

/** A made-up household. Every figure is synthetic. */
export function samplePlan(): Plan {
  return {
    version: 2,
    synthetic: true,
    people: [
      { name: "Alex", birthYear: 1976, birthMonth: 3, lifeExpectancy: 95, vision: "Mornings on the porch in the mountains, a couple of real adventures a year, and no alarm clock." },
      { name: "Jordan", birthYear: 1978, birthMonth: 8, lifeExpectancy: 95, vision: "A place the whole family gathers every summer, and enough set aside that the kids never worry about us." },
    ],
    freedom: { person: 0, age: 59.5 },
    savings: { balance: 1_400_000, monthlyContribution: 7_500 },
    assumptions: { ...DEFAULT_ASSUMPTIONS },
    legacy: { mode: "preserve", target: 2_000_000 },
    goals: [
      goal({ id: "g-living", name: "Everyday living, as today", category: "living", amount: 90_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need", votes: ["need", "need"] }),
      goal({ id: "g-tampa", name: "Tampa residence: tax, insurance, upkeep", category: "home", amount: 24_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "need", votes: ["need", "need"] }),
      goal({ id: "g-health", name: "Health insurance until Medicare", category: "health", amount: 26_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 65 }, priority: "need", votes: ["need", "need"] }),
      goal({ id: "g-nc-buy", name: "NC mountain retreat purchase", category: "property", amount: 650_000, count: 1, frequency: "once", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want", votes: ["want", "need"], note: "The family gathering place." }),
      goal({ id: "g-nc-run", name: "NC retreat: tax, insurance, upkeep", category: "property", amount: 16_000, count: 1, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "want", votes: ["want", "need"] }),
      goal({ id: "g-big", name: "Big trips", category: "travel", amount: 12_500, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "want", votes: ["need", "want"] }),
      goal({ id: "g-small", name: "Small trips", category: "travel", amount: 2_000, count: 5, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "end" }, priority: "wish", votes: ["want", "wish"] }),
      goal({ id: "g-car", name: "Replace a car", category: "other", amount: 45_000, count: 1, frequency: "recurring", everyYears: 8, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 }, priority: "need", votes: ["need", "want"] }),
    ],
    income: [
      { id: "i-ss-a", kind: "social-security", name: "Alex: Social Security", person: 0, amount: 36_000, claimAge: 67 },
      { id: "i-ss-j", kind: "social-security", name: "Jordan: Social Security", person: 1, amount: 29_000, claimAge: 67 },
    ],
  };
}

export function blankPlan(): Plan {
  const year = new Date().getFullYear();
  return {
    ...samplePlan(),
    synthetic: false,
    people: [
      { name: "Person 1", birthYear: year - 45, birthMonth: 1, lifeExpectancy: 95, vision: "" },
      { name: "Person 2", birthYear: year - 45, birthMonth: 1, lifeExpectancy: 95, vision: "" },
    ],
    savings: { balance: 0, monthlyContribution: 0 },
    goals: [{ ...GOAL_TEMPLATES[0].goal, id: newId(), votes: [null, null], note: "" }],
    income: [],
  };
}
