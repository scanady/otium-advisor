import { useEffect, useSyncExternalStore } from "react";
import type { Driver } from "./drivers";
import type { Plan } from "@kumiren/engine/plan";

/*
 * One worker and one answer for the whole app: the page, the outcome strip and every "what this rests on" open on
 * the same plan share a single run, and the last answer is kept while you move between pages. A newer plan ends a
 * run in progress (a run is a second or two, so starting over beats waiting) once it has sat still for a moment.
 */

interface Done {
  plan: Plan;
  value: Driver[];
}

const DELAY_MS = 250;

let done: Done | null = null;
let wanted: { plan: Plan; today: Date } | null = null;
let running: { id: number; plan: Plan } | null = null;
let worker: Worker | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function start({ plan, today }: { plan: Plan; today: Date }) {
  if (running) {
    worker?.terminate();
    worker = null;
  }
  if (!worker) {
    worker = new Worker(new URL("./drivers.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; value: Driver[] }>) => {
      if (!running || running.id !== e.data.id) return;
      done = { plan: running.plan, value: e.data.value };
      running = null;
      notify();
    };
  }
  running = { id: ++seq, plan };
  worker.postMessage({ id: running.id, plan, today: today.getTime() });
}

function request(plan: Plan, today: Date) {
  if (done?.plan === plan || running?.plan === plan || wanted?.plan === plan) return;
  wanted = { plan, today };
  clearTimeout(timer);
  timer = setTimeout(
    () => {
      const next = wanted;
      wanted = null;
      if (next) start(next);
    },
    done || running ? DELAY_MS : 0,
  );
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const snapshot = () => done;

export interface Drivers {
  /** What the answers rest on, most to least; null until the first run lands. */
  drivers: Driver[] | null;
  /** True while the answer is for an earlier plan than `plan`: shown quietly as pending. */
  stale: boolean;
}

/**
 * What the answers rest on, from a worker. `enabled` says whether anyone needs it yet: a page asks for it as soon as it
 * has settled, a popover only once it is opened.
 */
export function useDrivers(plan: Plan, today: Date, enabled = true): Drivers {
  const last = useSyncExternalStore(subscribe, snapshot);
  useEffect(() => {
    if (enabled) request(plan, today);
  }, [plan, today, enabled]);
  return { drivers: last?.value ?? null, stale: last !== null && last.plan !== plan };
}
