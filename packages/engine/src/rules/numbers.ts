/*
 * The figures the estate advice assumes, each a rule of thumb with no authority behind it. The household can change most
 * of them on What if. docs/estate-rules.md is printed from this.
 */
export interface Assumed {
  value: number;
  /** What it is, said with the number in it by whoever prints it. */
  says: string;
  as: "money" | "percent" | "years" | "age";
}
const ALL = {
  worthCarryingOn: { value: 250_000, as: "money", says: "Under this for each person, yearly costs eat a trust that carries on" },
  lastAge: { value: 35, as: "age", says: "The oldest age by which a trust that finishes has handed everything over" },
  nearLimit: { value: 0.8, as: "percent", says: "How much of the estate tax limit counts as near it" },
  firstDeath: { value: 82, as: "age", says: "The first death of a couple, without a freedom plan" },
  secondDeath: { value: 90, as: "age", says: "The second, without a freedom plan" },
  onlyDeath: { value: 88, as: "age", says: "The death of one person, without a freedom plan" },
  growth: { value: 0.03, as: "percent", says: "What savings earn a year above inflation, without a freedom plan" },
  inflation: { value: 0.03, as: "percent", says: "What wears down life insurance's fixed payment, without a freedom plan" },
  survivorDraw: { value: 0.8, as: "percent", says: "How much of the couple's spending whoever is left goes on with, without a freedom plan" },
  care: { value: 120_000, as: "money", says: "A year of care, when they try it" },
  careYears: { value: 4, as: "years", says: "How long that care lasts" },
  splitAfter: { value: 8, as: "years", says: "How long after getting it someone divorces, when they try it" },
  followed: { value: 30, as: "years", says: "How long the plan is followed after the last death" },
  personCost: { value: 0.005, as: "percent", says: "What a trust costs a year with a person in charge" },
  companyCost: { value: 0.01, as: "percent", says: "What it costs with a trust company in charge" },
  upkeep: { value: 0.03, as: "percent", says: "What a place costs to run a year, as a share of its value, until they say" },
} satisfies Record<string, Assumed>;
export type NumberId = keyof typeof ALL;
export const NUMBERS: Record<NumberId, Assumed> = ALL;
