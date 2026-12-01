/// <reference lib="webworker" />
import { advisorSnapshot } from "./decisions";
import type { Plan } from "./plan";

/**
 * Prices every decision's options and weighs every figure off the main thread; posts back plain
 * data, tagged with the request it answers. A run can't be interrupted, so the page ends a worker
 * whose plan has been edited since rather than queueing stale runs behind it.
 */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  self.postMessage({ id: e.data.id, snapshot: advisorSnapshot(e.data.plan, new Date(e.data.today)) });
};
