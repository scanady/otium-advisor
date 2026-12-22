import { meetsBars, type Option } from "../../decisions";
import type { Advice, Evaluated } from "../../decisions/types";
import type { Objective } from "@kumiren/engine/plan";

/** How many options are listed before the rest sit behind "Show more". */
export const SHOWN_OPTIONS = 3;

/**
 * What is selected before anyone picks: the advisor's recommendation; failing that, when nothing meets both bars, the best
 * compromise (the plan as it stands is only the choice nobody improved on); otherwise what the plan does now, but only where
 * options are priced, since a question of fact only the household can answer starts with nothing picked.
 */
export function defaultPick(advice: Advice, current: Option | undefined, priced: boolean): string | null {
  return advice.recommended ?? advice.shortfall?.compromise ?? (priced ? current?.id : null) ?? null;
}

export interface OptionGroup {
  title: string | null;
  rows: Evaluated[];
}

/**
 * The options as listed: the suggested one first, then the best compromise, then the rest in order. Three at a time, but
 * never hiding what the household needs to see to choose: every option that meets both bars when nothing the household set
 * does, the compromise, the plan as it stands, the one selected and one way of spending less. A group that would have no rows has no heading.
 * `hidden` counts only what is actually out of sight, and is 0 once `expanded`.
 */
export function layoutOptions({ pool, advice, objective, picked, expanded }: { pool: Evaluated[]; advice: Advice; objective: Objective; picked: string | null; expanded: boolean }): { groups: OptionGroup[]; hidden: number } {
  const shortfall = advice.shortfall;
  const first = (id: string | null | undefined) => pool.filter((e) => id != null && e.option.id === id);
  const lead = [...first(advice.recommended), ...first(shortfall?.compromise)];
  const ordered = [...lead, ...pool.filter((e) => !lead.includes(e))];
  const reaching = (e: Evaluated) => !!e.metrics && meetsBars(e.metrics, objective);
  const grouped = !!shortfall?.reaches.length;
  const must = (e: Evaluated) => e.option.current || e.option.id === picked || e.option.id === advice.recommended || e.option.id === shortfall?.compromise || (grouped && reaching(e));
  const keep = new Set(ordered.filter(must).map((e) => e.option.id));
  // One way of spending less stays in sight when there is one, so it is weighed beside the date and the saving.
  const spending = ordered.find((e) => e.option.lever === "spending");
  if (spending) keep.add(spending.option.id);
  for (const e of ordered) if (keep.size < SHOWN_OPTIONS) keep.add(e.option.id);
  const collapsed = ordered.filter((e) => keep.has(e.option.id));
  const rows = expanded ? ordered : collapsed;
  const groups: OptionGroup[] = grouped
    ? [
        { title: "What would meet both bars", rows: rows.filter(reaching) },
        { title: "What falls short", rows: rows.filter((e) => !reaching(e)) },
      ]
    : [{ title: null, rows }];
  return { groups: groups.filter((g) => g.rows.length), hidden: ordered.length - collapsed.length };
}
