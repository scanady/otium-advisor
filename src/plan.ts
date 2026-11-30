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
}

export type GoalCategory = "living" | "home" | "property" | "travel" | "health" | "family" | "other";

export interface Goal {
  id: string;
  name: string;
  category: GoalCategory;
  /** Cost of one unit: per year for annual goals, total for one-time goals. */
  amount: number;
  /** Units, e.g. number of trips per year. */
  count: number;
  frequency: "annual" | "once";
  start: When;
  /** Exclusive. Ignored for one-time goals. */
  end: Until;
}

export interface IncomeStream {
  id: string;
  name: string;
  /** Per year, after the freedom date only. */
  amount: number;
  start: When;
  end: Until;
}

export type LegacyMode = "spend" | "target" | "preserve";

export interface Plan {
  version: 1;
  /** True while the plan still holds the made-up sample household. */
  synthetic: boolean;
  people: Person[];
  freedom: { person: PersonIndex; age: number };
  savings: { balance: number; monthlyContribution: number };
  assumptions: {
    /** Real (after-inflation) annual return while saving. */
    returnBefore: number;
    /** Real annual return during the freedom period. */
    returnAfter: number;
    inflation: number;
    /** Effective tax on money withdrawn to pay for goals. */
    withdrawalTax: number;
  };
  legacy: { mode: LegacyMode; target: number };
  goals: Goal[];
  income: IncomeStream[];
}

export const CATEGORY_LABEL: Record<GoalCategory, string> = {
  living: "Everyday living",
  home: "Home",
  property: "Property",
  travel: "Travel",
  health: "Health",
  family: "Family",
  other: "Other",
};

export function newId(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** A made-up household. Every figure is synthetic. */
export function samplePlan(): Plan {
  return {
    version: 1,
    synthetic: true,
    people: [
      { name: "Alex", birthYear: 1976, birthMonth: 3, lifeExpectancy: 95 },
      { name: "Jordan", birthYear: 1978, birthMonth: 8, lifeExpectancy: 95 },
    ],
    freedom: { person: 0, age: 59.5 },
    savings: { balance: 1_400_000, monthlyContribution: 7_500 },
    assumptions: { returnBefore: 0.05, returnAfter: 0.04, inflation: 0.03, withdrawalTax: 0.15 },
    legacy: { mode: "preserve", target: 2_000_000 },
    goals: [
      { id: "g-living", name: "Everyday living, as today", category: "living", amount: 90_000, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
      { id: "g-tampa", name: "Tampa residence: tax, insurance, upkeep", category: "home", amount: 24_000, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
      { id: "g-nc-buy", name: "NC mountain retreat purchase", category: "property", amount: 650_000, count: 1, frequency: "once", start: { type: "freedom" }, end: { type: "end" } },
      { id: "g-nc-run", name: "NC retreat: tax, insurance, upkeep", category: "property", amount: 16_000, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
      { id: "g-big", name: "Big trips", category: "travel", amount: 12_500, count: 2, frequency: "annual", start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 } },
      { id: "g-small", name: "Small trips", category: "travel", amount: 2_000, count: 5, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
      { id: "g-health", name: "Health insurance until Medicare", category: "health", amount: 26_000, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "age", person: 0, age: 65 } },
    ],
    income: [
      { id: "i-ss-a", name: "Alex: Social Security", amount: 36_000, start: { type: "age", person: 0, age: 67 }, end: { type: "end" } },
      { id: "i-ss-j", name: "Jordan: Social Security", amount: 29_000, start: { type: "age", person: 1, age: 67 }, end: { type: "end" } },
    ],
  };
}

export function blankPlan(): Plan {
  const year = new Date().getFullYear();
  return {
    ...samplePlan(),
    synthetic: false,
    people: [
      { name: "Person 1", birthYear: year - 45, birthMonth: 1, lifeExpectancy: 95 },
      { name: "Person 2", birthYear: year - 45, birthMonth: 1, lifeExpectancy: 95 },
    ],
    savings: { balance: 0, monthlyContribution: 0 },
    goals: [
      { id: newId(), name: "Everyday living", category: "living", amount: 0, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
    ],
    income: [],
  };
}
