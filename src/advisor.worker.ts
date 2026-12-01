/// <reference lib="webworker" />
import { advisorSnapshot } from "./decisions";
import type { Plan } from "./plan";

/** Prices every decision's options and weighs every figure off the main thread; posts back plain data. */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  self.postMessage({ id: e.data.id, snapshot: advisorSnapshot(e.data.plan, new Date(e.data.today)) });
};
