import { searchFree, type Free } from "./decisions/search";
import type { Searched } from "./decisions/types";
import { materialFigures, priceDecisions, pricedKeys, snapshotFrom, withSearch, type PricedOptions } from "./decisions/view";
import type { Plan } from "@kumiren/engine/plan";

/** One piece of the advisor's work. See `advisorPool.ts`, which shares the pieces out between several workers and puts the answer together. */
export type AdvisorWork =
  | { kind: "keys" }
  | { kind: "price"; keys: string[] }
  | { kind: "material" }
  | { kind: "free" }
  | { kind: "search"; priced: PricedOptions; free: Free }
  | { kind: "finish"; priced: PricedOptions; searched: Searched; material: [string, number][] };

export type AdvisorRequest = { id: number; plan: Plan; today: number } & AdvisorWork;

/** Does one piece of work. Heavy for `price` and `material`: run it in a worker. */
export function doAdvisorWork(req: AdvisorRequest): unknown {
  const today = new Date(req.today);
  switch (req.kind) {
    case "keys":
      return pricedKeys(req.plan, today);
    case "price":
      return priceDecisions(req.plan, today, null, new Set(req.keys));
    case "material":
      return materialFigures(req.plan, today);
    case "free":
      return searchFree(req.plan, today);
    case "search":
      return withSearch(req.plan, today, req.priced, req.free);
    case "finish":
      return snapshotFrom(req.plan, today, req.priced, req.searched, req.material);
  }
}
