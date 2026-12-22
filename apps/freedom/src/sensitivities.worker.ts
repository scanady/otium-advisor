/// <reference lib="webworker" />
import type { Plan } from "@kumiren/engine/plan";
import { sensitivities } from "./sensitivities";

/** The Assumptions page's "if this is a point worse" figures, off the main thread. */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  self.postMessage({ id: e.data.id, value: sensitivities(e.data.plan, new Date(e.data.today)) });
};
