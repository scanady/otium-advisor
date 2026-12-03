/// <reference lib="webworker" />
import { doAdvisorWork, type AdvisorRequest } from "./advisorWork";

/**
 * Prices a share of the decisions, weighs the figures, or puts the finished snapshot together; posts back plain data
 * tagged with the request it answers. A run can't be interrupted, so the page ends the workers of a plan that has been
 * edited since rather than queueing stale runs behind them.
 */
self.onmessage = (e: MessageEvent<AdvisorRequest>) => {
  self.postMessage({ id: e.data.id, value: doAdvisorWork(e.data) });
};
