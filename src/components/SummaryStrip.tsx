import { useState } from "react";
import { ageAt, type Result } from "../engine";
import { ageLabel, money, moneyShort, monthLabel, percent } from "../format";
import type { Plan } from "../plan";

function Delta({ now, then, format, invert }: { now: number; then: number; format: (n: number) => string; invert?: boolean }) {
  const d = now - then;
  if (Math.abs(d) < 0.5) return null;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={`delta ${good ? "delta--good" : "delta--bad"}`}>
      {d > 0 ? "+" : "−"}
      {format(Math.abs(d))}
    </span>
  );
}

/**
 * The four answers, always visible while editing. Changes are shown against the
 * values when this page was opened, so the effect of an edit is immediate.
 */
export function SummaryStrip({ plan, result }: { plan: Plan; result: Result }) {
  const [baseline] = useState(result);
  const person = plan.people[plan.freedom.person] ?? plan.people[0];
  const earliest = result.earliestFreedom;
  const baseEarliest = baseline.earliestFreedom;

  return (
    <section className="strip" aria-label="Plan summary" aria-live="polite">
      <div className="strip__item">
        <span className="strip__label">Funded at freedom</span>
        <span className="strip__value">{percent(result.fundedRatio)}</span>
        <Delta now={result.fundedRatio * 100} then={baseline.fundedRatio * 100} format={(n) => `${Math.round(n)} pts`} />
      </div>
      <div className="strip__item">
        <span className="strip__label">Nest egg needed</span>
        <span className="strip__value">{moneyShort(result.requirement.nestEgg)}</span>
        <Delta now={result.requirement.nestEgg} then={baseline.requirement.nestEgg} format={moneyShort} invert />
      </div>
      <div className="strip__item">
        <span className="strip__label">Monthly saving needed</span>
        <span className="strip__value">{result.requiredMonthly === null ? "—" : money(result.requiredMonthly)}</span>
        {result.requiredMonthly !== null && baseline.requiredMonthly !== null && (
          <Delta now={result.requiredMonthly} then={baseline.requiredMonthly} format={money} invert />
        )}
      </div>
      <div className="strip__item">
        <span className="strip__label">Earliest freedom, current saving</span>
        <span className="strip__value">
          {earliest === null ? "Not before 80" : `${monthLabel(earliest)} · ${ageLabel(ageAt(person, earliest))}`}
        </span>
        {earliest !== null && baseEarliest !== null && (
          <Delta now={earliest} then={baseEarliest} format={(n) => `${Math.round(n)} mo`} invert />
        )}
      </div>
    </section>
  );
}
