import type { DecisionRecord, Plan } from "@kumiren/engine/plan";

/*
 * A decision that changes the plan keeps what it changed: the changes in words, and the exact
 * values it replaced, so it can be undone later, not only for the few seconds a notice stays up.
 * Undoing puts back only what is still as the decision left it: anything you edited since stays.
 */

/** One value a decision replaced. `before` is absent when the decision added it; `after` when it removed it. */
export interface Revert {
  path: (string | number)[];
  before?: unknown;
  after?: unknown;
}

export interface Applied {
  /** What it changed, in words, as shown beside the button that recorded it. */
  changes: string[];
  revert: Revert[];
}

/** A decision as it is written down: with what it applied, when it applied anything. */
export type Recorded = DecisionRecord & { applied?: Applied };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObject(a) && isObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) if (!same(a[k], b[k])) return false;
    return true;
  }
  return false;
}

function walk(a: unknown, b: unknown, path: (string | number)[], out: Revert[]) {
  if (Object.is(a, b)) return;
  if (isObject(a) && isObject(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in a)) out.push({ path: [...path, k], after: b[k] });
      else if (!(k in b)) out.push({ path: [...path, k], before: a[k] });
      else walk(a[k], b[k], [...path, k], out);
    }
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) {
    a.forEach((x, i) => walk(x, b[i], [...path, i], out));
    return;
  }
  if (!same(a, b)) out.push({ path, before: a, after: b });
}

/** What changed between two plans, apart from the decisions themselves. */
export function diffPlan(before: Plan, after: Plan): Revert[] {
  const out: Revert[] = [];
  const { decisions: _a, ...a } = before;
  const { decisions: _b, ...b } = after;
  walk(a, b, [], out);
  return out;
}

const read = (root: unknown, path: (string | number)[]): { found: boolean; value?: unknown } => {
  let at = root;
  for (const k of path) {
    if (at === null || typeof at !== "object" || !(k in (at as object))) return { found: false };
    at = (at as Record<string | number, unknown>)[k];
  }
  return { found: true, value: at };
};

function write<T>(root: T, path: (string | number)[], value: { set: true; value: unknown } | { set: false }): T {
  if (!path.length) return root;
  const [k, ...rest] = path;
  const clone: unknown = Array.isArray(root) ? [...root] : { ...(root as object) };
  const target = clone as Record<string | number, unknown>;
  if (rest.length) target[k] = write(target[k], rest, value);
  else if (value.set) target[k] = value.value;
  else delete target[k];
  return clone as T;
}

function stillThere(plan: Plan, r: Revert): boolean {
  const now = read(plan, r.path);
  return "after" in r ? now.found && same(now.value, r.after) : !now.found;
}

/** Whether the record can be undone at all: it kept what it did. Older records did not. */
export const isUndoable = (record: DecisionRecord): boolean => !!(record as Recorded).applied;

/**
 * Takes a decision back: puts back each value it replaced that is still as it left it, and removes
 * the record (and with it its to-dos), so the question is open again. `kept` counts what was left
 * alone because it has been changed since.
 */
export function undoDecision(plan: Plan, recordId: string): { plan: Plan; kept: number } {
  const record = plan.decisions.find((r) => r.id === recordId) as Recorded | undefined;
  if (!record?.applied) return { plan, kept: 0 };
  let next: Plan = plan;
  let kept = 0;
  for (const r of record.applied.revert) {
    if (!stillThere(next, r)) {
      kept++;
      continue;
    }
    next = write(next, r.path, "before" in r ? { set: true, value: r.before } : { set: false });
  }
  return { plan: { ...next, decisions: next.decisions.filter((d) => d.id !== recordId) }, kept };
}
