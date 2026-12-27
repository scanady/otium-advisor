/// <reference lib="webworker" />
import { project } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { extraOf } from "@kumiren/engine/scoreboard";

/** What the plan holds beyond every goal, and what it would buy: some twenty projections, so off the main thread. */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  const today = new Date(e.data.today);
  self.postMessage({ id: e.data.id, value: extraOf(e.data.plan, project(e.data.plan, { today, runs: 0, skipEarliest: true }), today) });
};
