/// <reference lib="webworker" />
import { drivers } from "./drivers";
import type { Plan } from "@kumiren/engine/plan";

/** What each answer rests on and how far it moves if each input is off, off the main thread. */
self.onmessage = (e: MessageEvent<{ id: number; plan: Plan; today: number }>) => {
  self.postMessage({ id: e.data.id, value: drivers(e.data.plan, new Date(e.data.today)) });
};
