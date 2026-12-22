import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cacheKey, readCached, writeCached } from "./jobCache";
import type { Plan } from "@kumiren/engine/plan";

/*
 * When a worker dies (a thrown error in its code, a message that can't be copied, a script that won't load), the page
 * keeps what it had and says so: `useWorkFailure` is true while any job's last attempt failed, and `retryFailedWork`
 * starts those jobs again. A job that later answers, or is started again by an edit, clears its own failure.
 */
let jobs = 0;
const failures = new Map<number, () => void>();
const failureListeners = new Set<() => void>();
const markFailure = (id: number, retry: (() => void) | null) => {
  if (retry ? failures.get(id) === retry : !failures.has(id)) return;
  if (retry) failures.set(id, retry);
  else failures.delete(id);
  failureListeners.forEach((l) => l());
};

/** True while some background work has failed and not yet answered since. */
export function useWorkFailure(): boolean {
  return useSyncExternalStore(
    (l) => (failureListeners.add(l), () => failureListeners.delete(l)),
    () => failures.size > 0,
    () => false,
  );
}

/** Starts again every job that failed. */
export const retryFailedWork = () => [...failures.values()].forEach((retry) => retry());

/** What a job needs of its worker: a `Worker`, or anything that stands in for one (see `AdvisorPool`). */
export interface JobWorker {
  onmessage: ((e: MessageEvent<any>) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  onerror: ((e: ErrorEvent) => void) | null;
  onmessageerror: ((e: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

interface Options {
  /** How long the plan has to sit still before a job starts (the first job never waits). */
  delayMs: number;
  /**
   * What happens to a job still running when the plan changes again. True: the worker is ended and
   * a fresh one starts (for jobs of seconds, where waiting would be slower than starting over).
   * False: the newest request waits its turn and replaces any older one waiting (for short jobs).
   */
  interrupt: boolean;
  /**
   * Keep the answer in this browser under `name`, and use it when the plan opens unchanged. `version` names the code
   * that works the answer out (its built file name); null, as when running from source, turns the cache off.
   */
  cache?: { name: string; version: string | null };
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
 * and again whenever `plan` is null. A worker that fails is reported through `useWorkFailure`.
 */
export function usePlanJob<R>(spawn: () => JobWorker, plan: Plan | null, today: Date, { delayMs, interrupt, cache }: Options): PlanJobDone<R> | null {
  const [done, setDone] = useState<PlanJobDone<R> | null>(null);
  const worker = useRef<JobWorker | null>(null);
  /** The request in flight, if any. */
  const busy = useRef<Job | null>(null);
  const waiting = useRef<Job | null>(null);
  const seq = useRef(0);
  const hasAnswer = useRef(false);
  const self = useRef(0);
  if (self.current === 0) self.current = ++jobs;
  /** The newest request made, to run again when a failure is retried. */
  const newest = useRef<Job | null>(null);
  // The latest options and spawn, read by the worker's callbacks.
  const spawnRef = useRef(spawn);
  spawnRef.current = spawn;
  const retry = useRef<() => void>(() => {});

  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    busy.current = null;
    waiting.current = null;
  };

  const fail = () => {
    stop();
    markFailure(self.current, retry.current);
  };

  const start = (job: Job) => {
    try {
      if (!worker.current) {
        const w = spawnRef.current();
        w.onmessage = (e: MessageEvent<{ id: number; value: R }>) => {
          const sent = busy.current;
          if (!sent || sent.id !== e.data.id) return;
          busy.current = null;
          hasAnswer.current = true;
          markFailure(self.current, null);
          if (cache?.version) void writeCached(cache.name, cacheKey(JSON.stringify(sent.plan), sent.today, cache.version), e.data.value);
          setDone({ plan: sent.plan, value: e.data.value });
          const next = waiting.current;
          waiting.current = null;
          if (next) start(next);
        };
        w.onerror = fail;
        w.onmessageerror = fail;
        worker.current = w;
      }
      busy.current = job;
      worker.current.postMessage(job);
    } catch {
      fail();
    }
  };

  retry.current = () => {
    const job = newest.current;
    markFailure(self.current, null);
    if (job) start(job);
  };

  useEffect(
    () => () => {
      stop();
      markFailure(self.current, null);
    },
    [],
  );

  useEffect(() => {
    if (!plan) {
      // Nothing to work out: forget what was in flight and any answer for an earlier plan.
      seq.current++;
      newest.current = null;
      busy.current = null;
      waiting.current = null;
      hasAnswer.current = false;
      markFailure(self.current, null);
      setDone(null);
      return;
    }
    const job: Job = { id: ++seq.current, plan, today: today.getTime() };
    newest.current = job;
    const timer = setTimeout(
      () => {
        // The first answer after opening may already be kept from last time: the same plan on the same day gives the same figures.
        if (cache?.version && !hasAnswer.current && !busy.current) {
          void readCached<R>(cache.name, cacheKey(JSON.stringify(job.plan), job.today, cache.version)).then((kept) => {
            if (seq.current !== job.id || hasAnswer.current) return;
            if (kept === undefined) return start(job);
            hasAnswer.current = true;
            setDone({ plan: job.plan, value: kept });
          });
          return;
        }
        if (busy.current) {
          if (interrupt) {
            stop();
          } else {
            waiting.current = job;
            return;
          }
        }
        markFailure(self.current, null);
        start(job);
      },
      hasAnswer.current ? delayMs : 0,
    );
    return () => clearTimeout(timer);
  }, [plan, today]);

  return done;
}
