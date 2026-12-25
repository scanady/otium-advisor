import { ChevronDown, HandHeart, HeartPulse, Stethoscope, Umbrella, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import type { CostLine, Result } from "@kumiren/engine";
import { estimate, money, plural, rate } from "@kumiren/engine/format";
import { BASELINE_INFO, BASELINE_ORDER, type BaselineCost, type BaselineId, type Plan } from "@kumiren/engine/plan";
import { Field, NumberField } from "@kumiren/ui/fields";
import { Switch } from "@kumiren/ui/Switch";
import { AnnualAmount } from "../../components/fields";
import type { UpdatePlan } from "../types";
import "./BuiltInCosts.css";

/** A built-in cost in one line of plain words, e.g. "$14,000 a year each, from freedom until 65, rising 1.5% a year faster than inflation". */
function baselineWords(b: BaselineCost, people: number): string {
  if (b.id === "unplanned") return `${rate(b.amount)} on top of your recurring goals`;
  const each = `${money(b.amount)} a year${people > 1 ? " each" : ""}`;
  const rise = b.growth > 0 ? `, rising ${rate(b.growth)} a year faster than inflation` : "";
  if (b.id === "health-before-medicare") return `${each}, from freedom until 65${rise}`;
  if (b.id === "health-medicare") return `${each}, from 65${rise}`;
  const years = b.years ?? 2;
  return `${each} for ${years} ${plural(years, "year", "years")} from ${b.startAge ?? 85}${rise}`;
}

interface BuiltInProps {
  plan: Plan;
  result: Result;
  update: UpdatePlan;
  /** What each built-in cost comes to over freedom, with its share of the tax: the same figures as the picture on Year by year. */
  costOf: Map<string, number>;
  /** No goal has a cost yet: the figures would be worked out on a plan nobody has entered. */
  blank: boolean;
}

const BASELINE_ICON: Record<BaselineId, LucideIcon> = {
  "health-before-medicare": Stethoscope,
  "health-medicare": HeartPulse,
  "long-term-care": HandHeart,
  unplanned: Umbrella,
};

/** Costs beyond the goals that nearly every household has; shown with what they add to the nest egg. */
export function BuiltInCosts({ plan, result, update, costOf, blank }: BuiltInProps) {
  const [openId, setOpenId] = useState<BaselineId | null>(null);
  const editorId = useId();
  const n = plan.people.length;
  const lines = new Map(result.costs.map((c) => [c.id, c]));
  const base = result.costs.filter((c) => c.group === "base");
  const yearly = base.reduce((s, c) => s + c.averageAnnual, 0);
  const share = base.reduce((s, c) => s + (costOf.get(c.id) ?? 0), 0);
  const items = BASELINE_ORDER.map((id) => plan.baseline.find((b) => b.id === id)).filter((b): b is BaselineCost => b !== undefined);
  const anyOn = items.some((b) => b.enabled);
  const open = items.find((b) => b.id === openId);

  const patch = (id: BaselineId, change: Partial<BaselineCost>) =>
    update((p) => ({ ...p, baseline: p.baseline.map((b) => (b.id === id ? { ...b, ...change } : b)) }));

  return (
    <section className="sec ge-tier ge-tier--base ge-base" id="built-in" aria-labelledby="ge-base">
      <div className="ge-tierhead">
        <div className="ge-tierhead__title">
          <span className="ge-dot" aria-hidden />
          <h2 className="sec__title" id="ge-base">
            Built-in costs
          </h2>
          <p className="ge-tierhead__hint">Beyond your goals, in today's dollars.</p>
        </div>
        <div className="ge-tierhead__sum" aria-live="polite">
          {blank ? (
            <span className="ge-tierhead__state">Nothing yet</span>
          ) : anyOn ? (
            <>
              <span className="ge-stat">
                <b className="num">{estimate(yearly)}</b>
                <small>a year on average</small>
              </span>
              <span className="ge-stat">
                <b className="num">{estimate(share)}</b>
                <small>over freedom, tax included</small>
              </span>
            </>
          ) : (
            <span className="ge-tierhead__state">All switched off, so the plan counts none of them.</span>
          )}
        </div>
      </div>
      <p className="comment ge-base__intro">
        Costs nearly every household has in freedom, included so the numbers aren't optimistic: adjust any of them, or switch one off.
      </p>
      <ul className="ge-base__grid">
        {items.map((b) => (
          <BaselineCard
            key={b.id}
            cost={b}
            people={n}
            line={lines.get(b.id)}
            total={costOf.get(b.id) ?? 0}
            blank={blank}
            open={openId === b.id}
            editorId={editorId}
            onToggle={() => setOpenId((o) => (o === b.id ? null : b.id))}
            onPatch={(change) => patch(b.id, change)}
          />
        ))}
      </ul>
      {open && <BaselineEditor id={editorId} cost={open} people={n} onPatch={(change) => patch(open.id, change)} />}
    </section>
  );
}

interface BaselineCardProps {
  cost: BaselineCost;
  people: number;
  line: CostLine | undefined;
  /** Over freedom with its share of the tax, as Year by year draws it. */
  total: number;
  blank: boolean;
  open: boolean;
  editorId: string;
  onToggle: () => void;
  onPatch: (change: Partial<BaselineCost>) => void;
}

function BaselineCard({ cost: b, people, line, total, blank, open, editorId, onToggle, onPatch }: BaselineCardProps) {
  const info = BASELINE_INFO[b.id];
  const Icon = BASELINE_ICON[b.id];
  const applies = (line?.averageAnnual ?? 0) > 0;
  return (
    <li className={`ge-bl${b.enabled ? "" : " is-off"}${open ? " is-open" : ""}`}>
      <div className="ge-bl__top">
        <span className="ge-bl__icon" aria-hidden>
          <Icon size={20} strokeWidth={1.75} />
        </span>
        <Switch checked={b.enabled} onChange={(enabled) => onPatch({ enabled })} label={info.label} />
      </div>
      <h3 className="ge-bl__label">{info.label}</h3>
      <div className="ge-bl__fig">
        {!b.enabled ? (
          <span className="ge-bl__off">Off: not counted</span>
        ) : blank ? null : applies && line ? (
          <>
            <b className="num">{estimate(line.averageAnnual)}</b>
            <small>a year on average</small>
            <span className="ge-bl__pill">{estimate(total)} over freedom, with tax</span>
          </>
        ) : (
          <span className="ge-bl__off">Doesn't fall in your plan years</span>
        )}
      </div>
      <p className="ge-bl__words">{baselineWords(b, people)}</p>
      <button
        type="button"
        className="btn btn--line btn--sm ge-bl__adjust"
        aria-expanded={open}
        aria-controls={editorId}
        aria-label={`${open ? "Done adjusting" : "Adjust"} ${info.label}`}
        onClick={onToggle}
      >
        {open ? "Done" : "Adjust"}
        <ChevronDown size={14} strokeWidth={1.75} aria-hidden className="ge-goal__chev" />
      </button>
    </li>
  );
}

interface BaselineEditorProps {
  id: string;
  cost: BaselineCost;
  people: number;
  onPatch: (change: Partial<BaselineCost>) => void;
}

function BaselineEditor({ id, cost: b, people, onPatch }: BaselineEditorProps) {
  const info = BASELINE_INFO[b.id];
  return (
    <div className="ge-bl__editor" id={id} role="group" aria-label={`Adjust ${info.label}`}>
      <div className="ge-bl__fields">
        {info.unit === "share" ? (
          <Field label="Share of recurring goals" hint="Added on top of what your recurring goals cost each year.">
            <NumberField label="Share of recurring goals" kind="percent" min={0} max={1} width="6rem" value={b.amount} onChange={(amount) => onPatch({ amount })} />
          </Field>
        ) : (
          <Field label={people > 1 ? "Amount per person" : "Amount"} hint="In today's dollars.">
            <AnnualAmount label={people > 1 ? "Amount per person" : "Amount"} value={b.amount} onChange={(amount) => onPatch({ amount })} />
          </Field>
        )}
        {info.unit === "per-person" && (
          <Field label="Growth above inflation, per year" hint="Health care has risen faster than prices in general. 0% keeps pace with inflation.">
            <NumberField label="Growth above inflation" kind="percent" min={0} max={0.2} width="6rem" value={b.growth} onChange={(growth) => onPatch({ growth })} />
          </Field>
        )}
        {b.id === "long-term-care" && (
          <>
            <Field label="Care starts at age" hint={people > 1 ? "Each of you, at your own age." : undefined}>
              <NumberField label="Care starts at age" min={50} max={110} width="5rem" value={b.startAge ?? 85} onChange={(startAge) => onPatch({ startAge })} />
            </Field>
            <Field label="Years of care">
              <NumberField label="Years of care" min={0} max={20} width="5rem" value={b.years ?? 2} onChange={(years) => onPatch({ years })} />
            </Field>
          </>
        )}
      </div>
      <div className="ge-bl__why">
        <h3>Why this amount</h3>
        <p>{info.explain}</p>
        <p className="note">{info.basis}</p>
      </div>
    </div>
  );
}
