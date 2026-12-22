import { useMemo, useState } from "react";
import type { Odds, Result } from "@kumiren/engine";
import { project } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { usePlanJob } from "./usePlanJob";

/** The slow part of a projection, worked out in a worker. */
export interface Markets {
  odds: Odds;
  earliestFreedom: Result["earliestFreedom"];
}

const spawn = () => new Worker(new URL("./projection.worker.ts", import.meta.url), { type: "module" });

/** `steady` with the market figures put in. Copies the property descriptors so `requiredMonthly` stays lazy and shared. */
export function withMarkets(steady: Result, { odds, earliestFreedom }: Markets): Result {
  return Object.defineProperties({}, {
    ...Object.getOwnPropertyDescriptors(steady),
    odds: { value: odds, enumerable: true, writable: true, configurable: true },
    earliestFreedom: { value: earliestFreedom, enumerable: true, writable: true, configurable: true },
  }) as Result;
}

/** A result and the plan it describes. */
export interface Settled {
  plan: Plan;
  result: Result;
}

export interface Projection {
  /** Null until there is something honest to show (no plan, or no market figures yet and no `seed`). */
  result: Result | null;
  /** True while the market figures (odds, earliest freedom) belong to an earlier plan; they are the last ones worked out, to be shown quietly as pending. */
  settling: boolean;
  /** The last result whose every figure matched its plan, with that plan: safe for anything that must not act on pending numbers. */
  settled: Settled | null;
}

/**
 * `project(plan, { today })` without making a drag wait for it. The steady path (freedom date,
 * funded share, nest egg, required saving, every table) is worked out here at once; the 1,000
 * market histories and the earliest-freedom search run in a worker and are merged in when they
 * land, to exactly the figures one full call gives. Until then the previous ones are kept and
 * `settling` is true. `seed` supplies market figures for a plan that has none of its own yet
 * (a draft that grew out of `seed`'s plan). Pass an already deferred plan; null turns it off.
 */
export function useProjection(plan: Plan | null, today: Date, seed?: Result | null): Projection {
  const steady = useMemo(() => (plan ? project(plan, { today, runs: 0, skipEarliest: true }) : null), [plan, today]);
  const job = usePlanJob<Markets>(spawn, plan, today, { delayMs: 120, interrupt: false });
  const now = useMemo<{ result: Result | null; settling: boolean }>(() => {
    if (!steady) return { result: null, settling: false };
    const markets = job ? job.value : seed ? { odds: seed.odds, earliestFreedom: seed.earliestFreedom } : null;
    if (!markets) return { result: null, settling: true };
    return { result: withMarkets(steady, markets), settling: !job || job.plan !== plan };
  }, [steady, job, plan, seed]);
  const [settled, setSettled] = useState<Settled | null>(null);
  if (plan && now.result && !now.settling && settled?.result !== now.result) setSettled({ plan, result: now.result });
  return { ...now, settled: plan ? settled : null };
}
