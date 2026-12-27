import { useCallback, useEffect, useState } from "react";
import type { Advisor } from "@kumiren/engine";
import { isoDay } from "@kumiren/engine/days";
import { NOTHING_PARKED, type Parked } from "./agenda";

/** Kept in this browser only, like the ticks beside a question: it is how the household has arranged its agenda, not part of the plan. */
export const PARKED_KEY = "kumiren-agenda";

const without = <T,>(rec: Record<string, T>, id: string): Record<string, T> => Object.fromEntries(Object.entries(rec).filter(([k]) => k !== id));

/** Takes an item off every shelf: it's being decided, or put back. */
export const clearParked = (p: Parked, id: string): Parked => ({ later: without(p.later, id), asked: without(p.asked, id), handled: without(p.handled, id) });

export const putLater = (p: Parked, id: string, today: Date): Parked => ({ ...clearParked(p, id), later: { ...p.later, [id]: isoDay(today) } });

export const putAsked = (p: Parked, id: string, who: Advisor): Parked => ({ ...clearParked(p, id), asked: { ...p.asked, [id]: who } });

export const putHandled = (p: Parked, id: string, today: Date): Parked => ({ ...clearParked(p, id), handled: { ...p.handled, [id]: isoDay(today) } });

/** What was kept, as far as it still reads like a shelf: anything else is an empty one. */
export function loadParked(storage: Pick<Storage, "getItem"> = localStorage): Parked {
  try {
    const raw = JSON.parse(storage.getItem(PARKED_KEY) ?? "{}") as Partial<Parked> | null;
    return { later: { ...raw?.later }, asked: { ...raw?.asked }, handled: { ...raw?.handled } };
  } catch {
    return NOTHING_PARKED;
  }
}

export interface Parking {
  parked: Parked;
  later: (id: string) => void;
  ask: (id: string, who: Advisor) => void;
  handle: (id: string) => void;
  /** Back to the agenda as the plan calls for it. */
  clear: (id: string) => void;
  /** Puts one item's place on the shelves back as it was (see `shelved`). */
  restore: (id: string, was: Shelved) => void;
}

/** Where one item sat on the shelves. */
export type Shelved = { later?: string; asked?: Advisor; handled?: string };

export const shelved = (p: Parked, id: string): Shelved => ({ later: p.later[id], asked: p.asked[id], handled: p.handled[id] });

export const reshelve = (p: Parked, id: string, was: Shelved): Parked => {
  const c = clearParked(p, id);
  return {
    later: was.later ? { ...c.later, [id]: was.later } : c.later,
    asked: was.asked ? { ...c.asked, [id]: was.asked } : c.asked,
    handled: was.handled ? { ...c.handled, [id]: was.handled } : c.handled,
  };
};

/** The household's shelf: what is set aside until later, handed to someone, or dealt with. One hook for the whole app, so the count and the page agree. */
export function useParking(today: Date): Parking {
  const [parked, setParked] = useState<Parked>(loadParked);
  useEffect(() => {
    try {
      localStorage.setItem(PARKED_KEY, JSON.stringify(parked));
    } catch {
      /* storage unavailable: the arrangement lasts until the page closes */
    }
  }, [parked]);
  return {
    parked,
    later: useCallback((id) => setParked((p) => putLater(p, id, today)), [today]),
    ask: useCallback((id, who) => setParked((p) => putAsked(p, id, who)), []),
    handle: useCallback((id) => setParked((p) => putHandled(p, id, today)), [today]),
    clear: useCallback((id) => setParked((p) => clearParked(p, id)), []),
    restore: useCallback((id, was) => setParked((p) => reshelve(p, id, was)), []),
  };
}
