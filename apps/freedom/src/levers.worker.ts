/// <reference lib="webworker" />
import { evaluateLevers } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";

/** Ranks the plan's levers off the main thread; posts back plain data (no functions). */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  const value = evaluateLevers(e.data.plan, undefined, new Date(e.data.today)).map(({ lever, ...rest }) => ({ ...rest, leverId: lever.id }));
  self.postMessage({ id: e.data.id, value });
};
