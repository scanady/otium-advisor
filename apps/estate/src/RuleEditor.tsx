import type { Rule } from "@kumiren/engine/estate";
import { NumberField, Segmented } from "@kumiren/ui/fields";

const even = (n: number) => Array.from({ length: n }, (_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0));

/** Names to press, any number of them, and how they share it when there are several. */
function Side({ legend, hint, who, shares, options, name, onChange }: { legend: string; hint?: string; who: string[]; shares: number[] | undefined; options: string[]; name: (id: string) => string; onChange: (who: string[], shares: number[] | undefined) => void }) {
  const total = shares?.reduce((a, x) => a + x, 0) ?? 100;
  return (
    <fieldset className="es-side">
      <legend>{legend}</legend>
      {hint && <p className="field__hint">{hint}</p>}
      <div className="es-chips">
        {options.map((id) => {
          const on = who.includes(id);
          return (
            <label key={id} className="es-chip" data-checked={on}>
              <input type="checkbox" className="sr-only" checked={on} onChange={() => onChange(on ? who.filter((x) => x !== id) : [...who, id], undefined)} />
              {name(id)}
            </label>
          );
        })}
      </div>
      {who.length > 1 && (
        <div className="es-shares">
          <Segmented size="sm" label={`How they share it: ${legend}`} value={shares ? "own" : "even"} options={[{ value: "even", label: "Equal shares" }, { value: "own", label: "Different shares" }]} onChange={(v) => onChange(who, v === "own" ? even(who.length) : undefined)} />
          {shares && (
            <>
              <ul className="es-shares__list">
                {who.map((id, i) => (
                  <li key={id}>
                    <span>{name(id)}</span>
                    <NumberField kind="percent" label={`${name(id)}'s share`} min={0} max={1} value={shares[i] / 100} onChange={(n) => onChange(who, shares.map((x, k) => (k === i ? Math.round(n * 10_000) / 100 : x)))} />
                  </li>
                ))}
              </ul>
              {Math.abs(total - 100) > 0.05 && (
                <p className="es-shares__sum" role="status">
                  These add up to {Math.round(total * 100) / 100}%, not 100%. Until they do, each share is counted in proportion.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </fieldset>
  );
}

/** Who gets it, and who if they have died. `options` are everyone it could name. */
export function RuleEditor({ rule, options, shortcuts, name, last = false, onChange }: { rule: Rule; options: string[]; shortcuts: { label: string; rule: Rule }[]; name: (id: string) => string; /** Who it ends with, rather than who one thing goes to. */ last?: boolean; onChange: (rule: Rule) => void }) {
  const set = (side: "first" | "backup", who: string[], shares: number[] | undefined) => {
    const next: Rule = { first: rule.first, backup: rule.backup, ...(rule.firstShares && { firstShares: rule.firstShares }), ...(rule.backupShares && { backupShares: rule.backupShares }), [side]: who };
    if (shares) next[`${side}Shares`] = shares;
    else delete next[`${side}Shares`];
    // Nobody can be both first and the backup for first.
    if (side === "first" && next.backup.some((id) => who.includes(id))) {
      next.backup = next.backup.filter((id) => !who.includes(id));
      delete next.backupShares;
    }
    onChange(next);
  };
  if (options.length === 0)
    return (
      <p className="es-empty">
        Nobody to choose from yet.{" "}
        <a className="link" href="#/people">
          Add the people in your life
        </a>
      </p>
    );
  const offer = rule.first.length === 0 ? shortcuts : [];
  return (
    <div className="es-rule">
      {offer.length > 0 && (
        <p className="es-offer">
          <span>Usual answer:</span>
          {offer.map((s) => (
            <button key={s.label} type="button" className="btn btn--line btn--sm" onClick={() => onChange(s.rule)}>
              {s.label}
            </button>
          ))}
        </p>
      )}
      <Side legend={last ? "Shared by" : "Who gets it"} who={rule.first} shares={rule.firstShares} options={options} name={name} onChange={(w, s) => set("first", w, s)} />
      {rule.first.length > 0 && options.some((id) => !rule.first.includes(id)) && (
        <Side legend={last ? "And if none of them, or their children, is living" : rule.first.length > 1 ? "And if none of them is living" : `And if ${name(rule.first[0])} has died`} who={rule.backup} shares={rule.backupShares} options={options.filter((id) => !rule.first.includes(id))} name={name} onChange={(w, s) => set("backup", w, s)} />
      )}
    </div>
  );
}
