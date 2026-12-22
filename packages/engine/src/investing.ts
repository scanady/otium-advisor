import type { Plan } from "./plan.ts";

/*
 * The stock/bond mix in freedom. The "in freedom" return and swing in Assumptions describe a 60%
 * stock portfolio (the presets are built that way); another mix moves the return by the equity
 * premium for the difference in stocks and scales the swing by how much a portfolio's swing changes
 * between the two mixes. Assumed long-run figures, not a forecast:
 */

/** The mix the freedom-period assumptions describe. */
export const BASE_STOCKS = 0.6;
/** Real return of stocks over high-quality bonds, a year. */
export const EQUITY_PREMIUM = 0.04;
/** Yearly swing of stocks and of high-quality bonds, and how they move together. */
const STOCK_SWING = 0.17;
const BOND_SWING = 0.06;
const CORRELATION = 0.1;

/** A stock/bond mix's yearly swing. */
export function mixSwing(stocks: number): number {
  const s = Math.min(1, Math.max(0, stocks));
  const b = 1 - s;
  return Math.sqrt((s * STOCK_SWING) ** 2 + (b * BOND_SWING) ** 2 + 2 * s * b * CORRELATION * STOCK_SWING * BOND_SWING);
}

/** Real return (before fees) and yearly swing in freedom for the plan's own mix. */
export function freedomMarkets(plan: Plan): { ret: number; swing: number } {
  const a = plan.assumptions;
  const s = plan.investing?.stocksAfter ?? BASE_STOCKS;
  return { ret: a.returnAfter + (s - BASE_STOCKS) * EQUITY_PREMIUM, swing: a.volatilityAfter * (mixSwing(s) / mixSwing(BASE_STOCKS)) };
}
