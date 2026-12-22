import type { CutLayer, Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import "./CutOrderField.css";

const LAYER: Record<CutLayer, { name: string; note: string; swatch: string }> = {
  wish: { name: "Wishes", note: "Only if things go well.", swatch: "var(--tier-wish)" },
  want: { name: "Wants", note: "The life you described.", swatch: "var(--tier-want)" },
  legacy: { name: "What you leave", note: "The amount you set out to leave.", swatch: "var(--teal)" },
};

/**
 * What goes first when money runs short: wishes, wants and what you leave, in the household's
 * order, with built-in costs and needs fixed at the top as never cut. One setting (`plan.cutOrder`),
 * shown on Goals and on Decide.
 */
export function CutOrderField({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const order = plan.cutOrder;
  const move = (layer: CutLayer, by: -1 | 1) =>
    update((p) => {
      const at = p.cutOrder.indexOf(layer);
      const to = at + by;
      if (at < 0 || to < 0 || to >= p.cutOrder.length) return p;
      const next = [...p.cutOrder];
      [next[at], next[to]] = [next[to], next[at]];
      return { ...p, cutOrder: next };
    }, { undo: `Cut ${LAYER[layer].name.toLowerCase()} ${by < 0 ? "sooner" : "later"}` });
  return (
    <div className="cut-order">
      <p className="cut-order__fixed">
        <span className="cut-order__swatch" style={{ background: "var(--tier-base)" }} aria-hidden />
        <span>
          <b>Built-in costs and needs</b>
          <span className="note"> are never cut.</span>
        </span>
      </p>
      <ol className="cut-order__list" aria-label="Cut order, first cut first">
        {order.map((layer, i) => {
          const spec = LAYER[layer];
          const nothing = layer === "legacy" && plan.legacy.mode === "spend";
          return (
            <li key={layer} className="cut-order__row">
              <span className="cut-order__rank" aria-hidden>
                {i + 1}
              </span>
              <span className="cut-order__swatch" style={{ background: spec.swatch }} aria-hidden />
              <span className="cut-order__what">
                <b>{spec.name}</b>
                <span className="note">
                  {nothing ? "Nothing to leave: you spend it all." : spec.note}
                  {i === 0 ? " Cut first." : i === order.length - 1 ? " Cut last." : ""}
                </span>
              </span>
              <span className="cut-order__moves">
                <button type="button" className="btn btn--line btn--sm" disabled={i === 0} onClick={() => move(layer, -1)} aria-label={`Cut ${spec.name.toLowerCase()} sooner`}>
                  ↑
                </button>
                <button type="button" className="btn btn--line btn--sm" disabled={i === order.length - 1} onClick={() => move(layer, 1)} aria-label={`Cut ${spec.name.toLowerCase()} later`}>
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
