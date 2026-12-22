import type { FilingStatus } from "../tax.ts";

/**
 * One year's income as a state sees it, in the plan's dollars (today's, `baseYear`). States start
 * from federal adjusted gross income and add or subtract their own items, so its parts are here.
 */
export interface StateIncome {
  year: number;
  baseYear: number;
  inflation: number;
  status: FilingStatus;
  /** Federal adjusted gross income. */
  agi: number;
  /** Social Security included in federal AGI. */
  taxableSocialSecurity: number;
  /** Long-term gains in federal AGI. */
  gains: number;
  /** Withdrawals from pre-tax accounts (required or not) and Roth conversions. */
  retirement: number;
  /** Pensions, annuities and other income. */
  pensions: number;
  /** Pay (take-home stands in for wages). */
  wages: number;
  /** Ages at the end of the year of everyone alive. */
  ages: number[];
}

/**
 * A state's personal income and death taxes. Add a state by writing one of these (see nc.ts) and
 * listing it in index.ts. Each module cites its sources and says what it leaves out.
 */
export interface StateRules {
  /** Postal code, e.g. "NC". */
  code: string;
  name: string;
  /** One line for people choosing where to live, e.g. "Flat 3.99%; Social Security exempt". */
  summary: string;
  /** Tax law year the figures are for, and where they come from. */
  year: number;
  sources: string[];
  /** What the module simplifies or leaves out. */
  limits: string;
  incomeTax(x: StateIncome): number;
  /** State estate and inheritance tax on what's left at the last death, `year`, plan dollars. */
  estateTax(estate: number, year: number, baseYear: number, inflation: number): number;
}

/** Today's dollars of an amount fixed in law (not indexed), `years` from now. */
export const deflate = (amount: number, years: number, inflation: number) => amount / Math.pow(1 + inflation, Math.max(0, years));
