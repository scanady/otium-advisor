import { count, money, rate } from "@kumiren/engine/format";
import type { Repair } from "@kumiren/engine/plan";

/** A value as it was saved or as it became, in words a person can read. */
function show(v: unknown, unit: Repair["unit"]): string {
  if (v === null) return "empty";
  if (typeof v === "number") {
    if (unit === "money") return money(v);
    if (unit === "rate") return rate(v);
    if (unit === "count") return count(v);
    if (unit === "person") return v === 0 ? "the first person" : `person ${v + 1}`;
    return String(v);
  }
  if (typeof v === "string") return v === "" ? "blank" : v;
  return JSON.stringify(v);
}

/** Shown after opening a plan whose saved figures had to be changed; stays until dismissed. */
export function RepairNotice({ repairs, onDismiss }: { repairs: Repair[]; onDismiss: () => void }) {
  return (
    <div className="sample" role="alert">
      <div className="sample__inner">
        <div>
          <p>
            <b>Some figures in your saved plan couldn't be used as saved and were changed:</b>
          </p>
          <ul className="sample__list">
            {repairs.map((r, i) => (
              <li key={i}>
                {r.what}: saved as {show(r.was, r.unit)}, now {show(r.now, r.unit)}
              </li>
            ))}
          </ul>
          <p>Your original file is kept in data/backups/ (a copy is taken each time the app starts). Please check these figures. The changed plan is only written to data/plan.json once you change something.</p>
        </div>
        <span className="sample__actions">
          <button type="button" className="btn btn--line btn--sm" onClick={onDismiss}>
            {/* words-ok: closes this notice; it isn't putting a decision item off */}
            Dismiss
          </button>
        </span>
      </div>
    </div>
  );
}
