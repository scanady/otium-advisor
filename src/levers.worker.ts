/// <reference lib="webworker" />
import { evaluateLevers } from "./engine";
import type { Plan } from "./plan";

/** Ranks the plan's levers off the main thread; posts back plain data (no functions). */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  const impacts = evaluateLevers(e.data.plan, undefined, new Date(e.data.today)).map(({ lever, ...rest }) => ({ ...rest, leverId: lever.id }));
  self.postMessage({ id: e.data.id, impacts });
};
