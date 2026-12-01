import { useEffect, useMemo, useRef, useState } from "react";
import type { AdvisorSnapshot } from "./decisions";
import type { Plan } from "./plan";

/** How long the plan has to sit still before the figures are worked out again. */
const SETTLE_MS = 300;

/** A snapshot, and whether it still describes the plan on the page. */
export interface AdvisorState extends AdvisorSnapshot {
  /**
   * True while the figures are being worked out again for a plan edited since. The prices in a
   * snapshot belong to the plan it was made for, so pages must not read them as the current plan's;
   * `open` stays as it was, so counts don't flicker.
   */
  updating: boolean;
}

/**
 * Every decision's options priced and every figure weighed for `plan`, in a worker so typing never
 * waits on dozens of projections. Each request carries an id and its plan, and an answer is used
 * only for the request in flight; an edit while a run is going ends that worker and starts another,
 * so stale runs never queue. Returns the last finished snapshot, marked `updating`, until the new
 * one lands.
 */
export function useAdvisor(plan: Plan | null, today: Date): AdvisorState | null {
  const [done, setDone] = useState<{ plan: Plan; snapshot: AdvisorSnapshot } | null>(null);
  const worker = useRef<Worker | null>(null);
  /** The request in flight, if any. */
  const busy = useRef<{ id: number; plan: Plan } | null>(null);
  const seq = useRef(0);

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      busy.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!plan) return;
    const id = ++seq.current;
    const timer = setTimeout(() => {
      // A run can't be interrupted, and the one in flight is stale now: drop it and start clean.
      if (busy.current) {
        worker.current?.terminate();
        worker.current = null;
      }
      if (!worker.current) {
        const w = new Worker(new URL("./advisor.worker.ts", import.meta.url), { type: "module" });
        w.onmessage = (e: MessageEvent<{ id: number; snapshot: AdvisorSnapshot }>) => {
          const sent = busy.current;
          if (!sent || sent.id !== e.data.id) return;
          busy.current = null;
          setDone({ plan: sent.plan, snapshot: e.data.snapshot });
        };
        worker.current = w;
      }
      busy.current = { id, plan };
      worker.current.postMessage({ id, plan, today: today.getTime() });
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [plan, today]);

  return useMemo(() => (done ? { ...done.snapshot, updating: done.plan !== plan } : null), [done, plan]);
}
