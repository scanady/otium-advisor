import { useEffect, useRef, useState } from "react";
import type { Plan } from "./plan";

interface Options {
  /** How long the plan has to sit still before a job starts (the first job never waits). */
  delayMs: number;
  /**
   * What happens to a job still running when the plan changes again. True: the worker is ended and
   * a fresh one starts (for jobs of seconds, where waiting would be slower than starting over).
   * False: the newest request waits its turn and replaces any older one waiting (for short jobs).
   */
  interrupt: boolean;
}

/** The last finished answer and the plan it was worked out for. */
export interface PlanJobDone<R> {
  plan: Plan;
  value: R;
}

interface Job {
  id: number;
  plan: Plan;
  today: number;
}

/**
 * Runs a worker over `plan` off the main thread. The worker receives `{ id, plan, today }` and
 * answers `{ id, value }`. At most one request runs at a time and only the newest waits, so a burst
 * of edits (a slider drag) never queues stale work. Returns the last finished answer with its plan,
 * so callers can tell whether it still describes the plan on the page; null until the first one,
 * and again whenever `plan` is null.
 */
export function usePlanJob<R>(spawn: () => Worker, plan: Plan | null, today: Date, { delayMs, interrupt }: Options): PlanJobDone<R> | null {
  const [done, setDone] = useState<PlanJobDone<R> | null>(null);
  const worker = useRef<Worker | null>(null);
  /** The request in flight, if any. */
  const busy = useRef<Job | null>(null);
  const waiting = useRef<Job | null>(null);
  const seq = useRef(0);
  const hasAnswer = useRef(false);
  // The latest options and spawn, read by the worker's callbacks.
  const spawnRef = useRef(spawn);
  spawnRef.current = spawn;

  const start = (job: Job) => {
    if (!worker.current) {
      const w = spawnRef.current();
      w.onmessage = (e: MessageEvent<{ id: number; value: R }>) => {
        const sent = busy.current;
        if (!sent || sent.id !== e.data.id) return;
        busy.current = null;
        hasAnswer.current = true;
        setDone({ plan: sent.plan, value: e.data.value });
        const next = waiting.current;
        waiting.current = null;
        if (next) start(next);
      };
      worker.current = w;
    }
    busy.current = job;
    worker.current.postMessage(job);
  };

  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
      busy.current = null;
      waiting.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!plan) {
      // Nothing to work out: forget what was in flight and any answer for an earlier plan.
      seq.current++;
      busy.current = null;
      waiting.current = null;
      hasAnswer.current = false;
      setDone(null);
      return;
    }
    const job: Job = { id: ++seq.current, plan, today: today.getTime() };
    const timer = setTimeout(
      () => {
        if (busy.current) {
          if (interrupt) {
            worker.current?.terminate();
            worker.current = null;
            busy.current = null;
          } else {
            waiting.current = job;
            return;
          }
        }
        start(job);
      },
      hasAnswer.current ? delayMs : 0,
    );
    return () => clearTimeout(timer);
  }, [plan, today]);

  return done;
}
