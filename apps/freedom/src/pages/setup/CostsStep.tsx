import { HandHeart, HeartPulse, Stethoscope, Umbrella, type LucideIcon } from "lucide-react";
import { Fold } from "@kumiren/ui/Fold";
import { Field, NumberField } from "@kumiren/ui/fields";
import { AnnualAmount } from "../../components/fields";
import { Switch } from "@kumiren/ui/Switch";
import { type Result } from "@kumiren/engine";
import { estimate, money } from "@kumiren/engine/format";
import { BASELINE_INFO, BASELINE_ORDER, defaultBaseline, type BaselineCost, type BaselineId, type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../types";

const BASELINE_ICON: Record<BaselineId, LucideIcon> = {
  "health-before-medicare": Stethoscope,
  "health-medicare": HeartPulse,
  "long-term-care": HandHeart,
  unplanned: Umbrella,
};

export function CostsStep({ plan, result, update }: { plan: Plan; result: Result; update: UpdatePlan }) {
  const defaults = new Map(defaultBaseline().map((b) => [b.id, b]));
  const lines = new Map(result.costs.map((c) => [c.id, c]));
  const n = plan.people.length;
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  const patch = (id: BaselineId, change: Partial<BaselineCost>) => update((p) => ({ ...p, baseline: p.baseline.map((b) => (b.id === id ? { ...b, ...change } : b)) }));
  return (
    <ul className="su-costs">
      {items.map((b) => {
        const info = BASELINE_INFO[b.id];
        const d = defaults.get(b.id) as BaselineCost;
        const Icon = BASELINE_ICON[b.id];
        const changed = b.enabled !== d.enabled || b.amount !== d.amount || (b.startAge ?? null) !== (d.startAge ?? null) || (b.years ?? null) !== (d.years ?? null);
        const avg = lines.get(b.id)?.averageAnnual ?? 0;
        return (
          <li key={b.id} className={`su-cost${b.enabled ? "" : " is-off"}`}>
            <div className="su-cost__top">
              <span className="su-cost__icon" aria-hidden>
                <Icon size={20} strokeWidth={1.75} />
              </span>
              <h3 className="su-cost__label">{info.label}</h3>
              <Switch checked={b.enabled} onChange={(enabled) => patch(b.id, { enabled })} label={`Include ${info.label}`} />
            </div>
            <p className="su-cost__explain">{info.explain}</p>
            {b.enabled ? (
              <div className="su-cost__fields">
                {info.unit === "share" ? (
                  <Field label="Share of recurring goals">
                    <NumberField label="Share of recurring goals" kind="percent" min={0} max={1} width="6rem" value={b.amount} onChange={(amount) => patch(b.id, { amount })} />
                  </Field>
                ) : (
                  <Field label={n > 1 ? "Per person" : "Amount"}>
                    <AnnualAmount label={`${info.label}${n > 1 ? ", per person" : ""}`} value={b.amount} onChange={(amount) => patch(b.id, { amount })} />
                  </Field>
                )}
                {b.id === "long-term-care" && (
                  <>
                    <Field label="Care starts at age">
                      <NumberField label="Care starts at age" min={50} max={110} width="4.5rem" value={b.startAge ?? 85} onChange={(startAge) => patch(b.id, { startAge })} />
                    </Field>
                    <Field label="Years of care">
                      <NumberField label="Years of care" unit="years" min={0} max={20} value={b.years ?? 2} onChange={(years) => patch(b.id, { years })} />
                    </Field>
                  </>
                )}
              </div>
            ) : (
              <p className="su-cost__off">Left out. The plan won't count this.</p>
            )}
            <div className="su-cost__foot">
              {b.enabled && avg > 0 && (
                <span className="su-cost__avg">
                  {info.unit === "share" ? "" : `${money(b.amount)} a year${n > 1 ? " each" : ""} while it applies: `}about {estimate(avg)} a year averaged over freedom
                </span>
              )}
              <span className={`tag${changed ? " tag--soon" : ""}`}>{changed ? "Changed by you" : "Kept as suggested"}</span>
              {changed && (
                <button type="button" className="link" onClick={() => patch(b.id, { enabled: d.enabled, amount: d.amount, startAge: d.startAge, years: d.years })}>
                  Use the suggested values
                </button>
              )}
            </div>
            <Fold className="su-why" small label="Why this amount">
              <p>{info.basis}</p>
            </Fold>
          </li>
        );
      })}
    </ul>
  );
}
