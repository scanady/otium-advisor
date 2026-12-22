import { describeChanges } from "./changes";
import { isBlankPlan, normalizePlanReporting, type Plan } from "@kumiren/engine/plan";

/*
 * A copy of the plan that could not be saved (the server stopped, the folder isn't writable, the file changed
 * underneath), kept in this browser so a reload or a closed tab does not lose what was typed. It is written while
 * saving is failing and removed as soon as a save goes through; the next time the plan opens it is offered back.
 *
 * The copy remembers the plan file it was made from (that file's revision, and a copy of that plan). Put back as it
 * is, a copy made from a file that has since been saved by another window would undo that window's work, so it is
 * only put back whole when the file is still the one it was made from; otherwise only what it changed is applied.
 */

const KEY = "kumiren-unsaved-plan";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const safe = (): Store | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** The plan file as a window last saw it: what it said, and its revision. */
export interface Based {
  plan: Plan;
  revision: string | null;
}

export interface Unsaved {
  plan: Plan;
  /** When the copy was last written. */
  time: number;
  /** The file the copy was made from; null for a copy kept before this was recorded, or that can't be read. */
  base: Based | null;
}

/** Tells this page's copy from another window's: the key is shared by every window of this browser. */
const PAGE = Math.random().toString(36).slice(2);

/** Keeps the plan, with the file it was made from, as this page's copy. */
export function stashUnsaved(plan: Plan, base: Based, now = Date.now(), storage: Store | null = safe()): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ time: now, plan, base, by: PAGE }));
  } catch {
    // Storage full or blocked: nothing more can be kept.
  }
}

/** The kept copy, brought up to date like any opened plan; null when there is none or it can't be read. */
export function readUnsaved(storage: Store | null = safe()): Unsaved | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { time?: unknown; plan?: unknown; base?: { plan?: unknown; revision?: unknown } | null };
    if (typeof saved.time !== "number" || !saved.plan) throw new Error("unreadable");
    return { plan: normalizePlanReporting(saved.plan).plan, time: saved.time, base: readBase(saved.base) };
  } catch {
    clearUnsaved(storage);
    return null;
  }
}

function readBase(raw: { plan?: unknown; revision?: unknown } | null | undefined): Based | null {
  if (!raw?.plan) return null;
  try {
    return { plan: normalizePlanReporting(raw.plan).plan, revision: typeof raw.revision === "string" ? raw.revision : null };
  } catch {
    return null;
  }
}

export function clearUnsaved(storage: Store | null = safe()): void {
  try {
    storage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * Removes the copy only if this page wrote it. Another window's copy is not this page's to remove: this page
 * saving fine says nothing about what the other one could not save.
 */
export function clearOwnUnsaved(storage: Store | null = safe()): void {
  try {
    const raw = storage?.getItem(KEY);
    const kept: unknown = raw ? JSON.parse(raw) : null;
    if (isObject(kept) && kept.by === PAGE) storage?.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

// ---------------------------------------------------------------- what is offered

/** What to offer for a kept copy, given the plan file as it is now. */
export type UnsavedOffer =
  /** The file is still the one the copy was made from: the copy can be put back as it is. */
  | { kind: "restore"; time: number; plan: Plan }
  /** There is no saved plan to undo (no file, or only the untouched sample or an empty plan), and the copy holds a real one: it can be put back whole. */
  | { kind: "whole"; time: number; plan: Plan }
  /** The file has been saved since. `changes` is what applying would change in it, in words; `apply` does it to a plan. */
  | { kind: "older"; time: number; changes: string[]; apply: (current: Plan) => Plan }
  /** The file has been saved since, and the copy doesn't say what it was made from, so what it changed can't be told. */
  | { kind: "unsure"; time: number };

/** A plan someone has put figures into: not the sample, and not one with nothing entered. */
const isReal = (plan: Plan) => !plan.synthetic && !isBlankPlan(plan);

export function offerUnsaved(unsaved: Unsaved, saved: Plan, savedRevision: string | null): UnsavedOffer {
  const { base, plan, time } = unsaved;
  if (base && base.revision !== null && base.revision === savedRevision) return { kind: "restore", time, plan };
  if (!isReal(saved) && isReal(plan)) return { kind: "whole", time, plan };
  if (!base) return { kind: "unsure", time };
  const apply = (current: Plan) => mergeChanges(base.plan, plan, current);
  return { kind: "older", time, changes: describeChanges(saved, apply(saved)), apply };
}

// ---------------------------------------------------------------- three-way merge

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (isObject(a) && isObject(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!equal(a[k], b[k])) return false;
    return true;
  }
  return false;
}

type WithId = Record<string, unknown> & { id: string };
const withIds = (a: unknown): a is WithId[] => Array.isArray(a) && a.every((x) => isObject(x) && typeof x.id === "string");

/**
 * Puts what `mine` changed from `base` onto `theirs`. Whatever `mine` left as it found it comes from `theirs`, so a newer
 * save is never undone; where both changed the same value, `theirs` stands.
 */
function merge(base: unknown, mine: unknown, theirs: unknown): unknown {
  if (equal(mine, base)) return theirs;
  if (equal(theirs, base) || equal(mine, theirs)) return mine;
  if (isObject(mine) && isObject(theirs)) {
    const b = isObject(base) ? base : {};
    const out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge(b[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = base === undefined ? [] : base;
    if (withIds(mine) && withIds(theirs) && withIds(b)) return mergeById(b, mine, theirs);
    // Lists of fixed shape (a pair, a range) merge place by place; a list that grew or shrank in one place is `theirs`.
    if (Array.isArray(b) && b.length === mine.length && mine.length === theirs.length) return mine.map((m, i) => merge(b[i], m, theirs[i]));
  }
  return theirs;
}

/** Lists of things with an id (goals, accounts, decisions): what `mine` added, removed or edited, by id, not by place. */
function mergeById(base: WithId[], mine: WithId[], theirs: WithId[]): WithId[] {
  const inBase = new Map(base.map((x) => [x.id, x]));
  const inMine = new Map(mine.map((x) => [x.id, x]));
  const inTheirs = new Set(theirs.map((x) => x.id));
  const out: WithId[] = [];
  for (const t of theirs) {
    const b = inBase.get(t.id);
    const m = inMine.get(t.id);
    if (m) out.push(merge(b, m, t) as WithId);
    // Removed here: gone, unless it has been changed since (what was saved stands).
    else if (!b || !equal(b, t)) out.push(t);
  }
  // Added here: kept, placed after the item before it. Removed there: stays removed.
  mine.forEach((m, i) => {
    if (inTheirs.has(m.id) || inBase.has(m.id)) return;
    const before = i > 0 ? out.findIndex((x) => x.id === mine[i - 1].id) : -1;
    out.splice(before + 1, 0, m);
  });
  // A list only put in a different order here, and not touched there, keeps the order it was given.
  const sameOrder = (a: WithId[], b: WithId[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id);
  if (sameOrder(base, theirs) && mine.length === base.length && mine.every((m) => inBase.has(m.id)) && !sameOrder(base, mine)) {
    const order = new Map(mine.map((x, i) => [x.id, i]));
    out.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
  }
  return out;
}

/**
 * The plan `current` with the changes `mine` made to `base` applied. Only fields `mine` changed are touched, so a copy
 * made from an older file never reverts what has been saved since.
 */
export function mergeChanges(base: Plan, mine: Plan, current: Plan): Plan {
  return merge(base, mine, current) as Plan;
}
