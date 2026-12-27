import { normalizeEstate } from "@kumiren/engine/estate";
import { splitPlan, type Household, type Raw } from "@kumiren/engine/household";
import type { Plan } from "@kumiren/engine/plan";
import { estateSide, heirsNamed, todosOf, type Todos } from "@kumiren/engine/todo";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { readEstate } from "./persist";

/** Said of a step whose decision is worth another look. */
export const DECIDE_FIRST = "This decision is worth another look first";

export interface TodoState extends Todos {
  /** Kumiren Estate's address, without the part after #. */
  estateUrl: string;
  /** What the estate plan says that a step here rests on; null when there is no estate plan. */
  estate: { signed: boolean; href: string } | null;
  /** Who the estate plan leaves things to; null until someone is named there. */
  heirs: { people: number; charity: number } | null;
  /** The estate plan is there and couldn't be read. */
  unread: boolean;
}

/** What the estate plan says, for the steps shown deep inside Decide. */
export const EstateSide = createContext<TodoState["estate"]>(null);
export const useEstateSide = () => useContext(EstateSide);

/** Everything to do from both plans, worked out from this plan as it is on screen and the estate plan as last saved. */
export function useTodos(plan: Plan | null, today: Date): TodoState | null {
  const [read, setRead] = useState<{ estate: unknown; port: number; unread: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      readEstate().then(
        (r) => current && setRead({ ...r, unread: false }),
        () => current && setRead((was) => was ?? { estate: null, port: 5321, unread: true }),
      );
    };
    ask();
    addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      current = false;
      removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, []);
  return useMemo(() => {
    if (!plan || !read) return null;
    const { household, freedom } = splitPlan(plan as unknown as Raw) as unknown as { household: Household; freedom: Raw };
    // The made-up sample is nobody's household, so no estate plan is about it.
    const estate = plan.synthetic || read.estate === null ? null : normalizeEstate(read.estate, household);
    const estateUrl = `${location.protocol}//${location.hostname}:${read.port}`;
    const side = estateSide(household, freedom, estate, today);
    return { ...todosOf({ household, freedom, plan, estate, today }), estateUrl, estate: side && { ...side, href: `${estateUrl}/#/real/todo` }, heirs: heirsNamed(household, freedom, estate, today), unread: read.unread };
  }, [plan, read, today]);
}
