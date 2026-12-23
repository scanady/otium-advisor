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
export function defaultPick(advice: Advice, current: Option | undefined, priced: boolean, hopeless = false): string | null {
  // Nothing on the list pays for needs: nobody is asked to agree to years of work that don't solve it.
  if (hopeless) return null;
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
export function layoutOptions({ pool, advice, objective, picked, expanded, beside }: { pool: Evaluated[]; advice: Advice; objective: Objective; picked: string | null; expanded: boolean; /** Options the suggestion names. */ beside?: readonly string[] }): { groups: OptionGroup[]; hidden: number } {
  const shortfall = advice.shortfall;
  const first = (id: string | null | undefined) => pool.filter((e) => id != null && e.option.id === id);
  const lead = [...first(advice.recommended), ...first(shortfall?.compromise)];
  // What you couldn't do comes after what you could.
  const rest = pool.filter((e) => !lead.includes(e));
  const ordered = [...lead, ...rest.filter((e) => !e.option.ruledOut), ...rest.filter((e) => e.option.ruledOut)];
  const reaching = (e: Evaluated) => !!e.metrics && meetsBars(e.metrics, objective);
  const grouped = !!shortfall?.reaches.length;
  const must = (e: Evaluated) => e.option.current || e.option.id === picked || beside?.includes(e.option.id) || e.option.id === advice.recommended || e.option.id === shortfall?.compromise || (grouped && reaching(e));
  const keep = new Set(ordered.filter(must).map((e) => e.option.id));
  // One way of spending less stays in sight when there is one, so it is weighed beside the date and the saving.
  const spending = ordered.find((e) => e.option.lever === "spending");
  if (spending) keep.add(spending.option.id);
  for (const e of ordered) if (keep.size < SHOWN_OPTIONS) keep.add(e.option.id);
  const collapsed = ordered.filter((e) => keep.has(e.option.id));
  const rows = expanded ? ordered : collapsed;
  // Everything that meets the bars is out of reach: it is said last, and as that, never as the way through.
  const outOfReach = grouped && ordered.filter(reaching).every((e) => e.option.ruledOut);
  const groups: OptionGroup[] = outOfReach
    ? [
        { title: "What you could do", rows: rows.filter((e) => !reaching(e)) },
        { title: "What it would take, out of reach today", rows: rows.filter(reaching) },
      ]
    : grouped
    ? [
        { title: "What would meet both bars", rows: rows.filter(reaching) },
        { title: "What falls short", rows: rows.filter((e) => !reaching(e)) },
      ]
    : [{ title: null, rows }];
  return { groups: groups.filter((g) => g.rows.length), hidden: ordered.length - collapsed.length };
}
