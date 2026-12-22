/// <reference lib="webworker" />
import { project } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";

/**
 * The slow part of a projection: the 1,000 market histories and the earliest-freedom search. The
 * page works out the steady path itself, at once, and merges these in when they land; the one
 * `project` call here guarantees the settled numbers are exactly what a single full call gives.
 */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  const { odds, earliestFreedom } = project(e.data.plan, { today: new Date(e.data.today) });
  self.postMessage({ id: e.data.id, value: { odds, earliestFreedom } });
};
