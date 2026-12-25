import { useEffect, useRef } from "react";
import type { Result } from "@kumiren/engine";
import { estimate, fundedPercent } from "@kumiren/engine/format";
import { goalInSentence, type CutLayer, type Plan } from "@kumiren/engine/plan";
import { named } from "../narrative";
import type { UpdatePlan } from "../pages/types";
import "./CutOrderField.css";

const LAYER: Record<CutLayer, { name: string; swatch: string }> = {
  wish: { name: "Wishes", swatch: "var(--tier-wish)" },
  want: { name: "Wants", swatch: "var(--tier-want)" },
  legacy: { name: "What you leave", swatch: "var(--teal)" },
};

/** The order in a few words, for the closed row: "Wishes, then wants, then what you leave". */
export const cutOrderWords = (plan: Plan) =>
  plan.cutOrder.filter((l) => (l === "legacy" ? plan.legacy.mode !== "spend" : plan.goals.some((g) => g.priority === l && g.amount > 0))).map((l, i) => (i === 0 ? LAYER[l].name : `then ${LAYER[l].name.toLowerCase()}`)).join(", ");

/** What a layer holds, by name, and what your plan does with it. */
function holds(plan: Plan, result: Result, layer: CutLayer): string {
  const o = result.onPlan;
  if (layer === "legacy") {
    if (plan.legacy.mode === "spend") return "Nothing to leave: you spend it all.";
    const leaves = o.leaving?.amount;
    const what = plan.legacy.mode === "preserve" ? `Your savings kept intact, ${estimate(o.leave)}` : estimate(o.leave);
    return leaves !== undefined && leaves < o.leave * 0.995 ? `${what}. On your plan, ${estimate(Math.max(0, leaves))}.` : `${what}.`;
  }
  const names = plan.goals.filter((g) => g.priority === layer && g.amount > 0).map((g) => goalInSentence(g.name));
  if (!names.length) return "Nothing here yet.";
  const funded = o.layers.find((l) => l.layer === layer)?.funded ?? 0;
  return `${named(names, 3)}. On your plan, ${funded >= 0.995 ? "kept" : funded <= 0.005 ? "cut" : `${fundedPercent(funded)} kept`}.`;
}

/**
 * What goes first when money runs short, read like the page above it: built-in costs and needs at the top, kept
 * longest, and what goes first at the bottom. Each layer names what it holds and what your plan does with it, so moving
 * one shows its effect at once. One setting (`plan.cutOrder`, first cut first), shown on Goals and on Decide.
 */
export function CutOrderField({ plan, result, update }: { plan: Plan; result: Result; update: UpdatePlan }) {
  const rows = [...plan.cutOrder].reverse();
  const short = (result.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 1) < 0.995;
  const root = useRef<HTMLDivElement>(null);
  /** The arrow just used: at the end of the list it is disabled, and the other one takes the focus instead of the page. */
  const moved = useRef<{ layer: CutLayer; by: -1 | 1 } | null>(null);
  useEffect(() => {
    const m = moved.current;
    if (!m) return;
    moved.current = null;
    const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>(`[data-layer="${m.layer}"] button`) ?? [])];
    const used = buttons[m.by > 0 ? 0 : 1];
    (used?.disabled ? buttons.find((b) => !b.disabled) : used)?.focus();
  }, [plan.cutOrder]);
  const move = (layer: CutLayer, by: -1 | 1) => {
    moved.current = { layer, by };
    update((p) => {
      const at = p.cutOrder.indexOf(layer);
      const to = at + by;
      if (at < 0 || to < 0 || to >= p.cutOrder.length) return p;
      const next = [...p.cutOrder];
      [next[at], next[to]] = [next[to], next[at]];
      return { ...p, cutOrder: next };
    }, { undo: `Cut ${LAYER[layer].name.toLowerCase()} ${by < 0 ? "sooner" : "later"}` });
  };
  return (
    <div className="cut-order" ref={root}>
      <p className="cut-order__end">Kept longest</p>
      <p className="cut-order__fixed">
        <span className="cut-order__swatch" style={{ background: "var(--tier-base)" }} aria-hidden />
        <span className="cut-order__what">
          <b>Built-in costs and needs</b>
          <span className="note">{short ? "Never cut by choice, but on this plan the money runs out before they are met." : "Never cut."}</span>
        </span>
      </p>
      <ol className="cut-order__list" aria-label="Cut order, kept longest first">
        {rows.map((layer, i) => {
          const spec = LAYER[layer];
          return (
            <li key={layer} data-layer={layer} className="cut-order__row">
              <span className="cut-order__swatch" style={{ background: spec.swatch }} aria-hidden />
              <span className="cut-order__what">
                <b>{spec.name}</b>
                <span className="note">{holds(plan, result, layer)}</span>
              </span>
              <span className="cut-order__moves">
                <button type="button" className="btn btn--line btn--sm" disabled={i === 0} onClick={() => move(layer, 1)} aria-label={`Keep ${spec.name.toLowerCase()} longer`}>
                  ↑
                </button>
                <button type="button" className="btn btn--line btn--sm" disabled={i === rows.length - 1} onClick={() => move(layer, -1)} aria-label={`Cut ${spec.name.toLowerCase()} sooner`}>
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="cut-order__end">Goes first</p>
    </div>
  );
}
