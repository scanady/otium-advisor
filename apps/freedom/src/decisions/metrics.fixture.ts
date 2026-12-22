import type { DecisionMetrics, MarketFunds } from "@kumiren/engine/plan";

/** A market in which everything is funded; override what differs. */
export const market = (o: Partial<MarketFunds> = {}): MarketFunds => ({ needs: true, core: true, funds: 5, cuts: [], adds: [], leave: null, from: null, needsFrom: null, ...o });

/** An option that meets both bars, with nothing cut anywhere; override what differs. */
export const metrics = (o: Partial<DecisionMetrics> = {}): DecisionMetrics => ({
  coreOnPlan: 1,
  needsOnPlan: 1,
  planCuts: [],
  wishesOnPlan: 1,
  coreHolds: 0.9,
  needsHold: 0.9,
  worse: market(),
  better: market(),
  freedom: 24_300,
  legacy: 1_000_000,
  ...o,
});
