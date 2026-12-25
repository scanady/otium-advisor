import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { money, rate } from "@kumiren/engine/format";

interface NumberFieldProps {
  value: number;
  onChange: (n: number) => void;
  /** money: $ prefix with grouping; percent: stored as fraction, shown ×100; plain: as-is. */
  kind?: "money" | "percent" | "plain";
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  width?: string;
  /** What the number counts, shown after it: "years", "times". Money and percent show their own sign. */
  unit?: string;
  /** Nobody has entered it yet: the box is empty, whatever the value stands in for. */
  empty?: boolean;
  /** Something was typed, even the value already held. */
  onTyped?: () => void;
}

/** What a field shows when you're not typing in it: money to the dollar when whole (1,250,000), to the cent when not (1,250.50); rates to two decimals. */
const grouped = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const groupedWhole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function display(value: number, kind: NumberFieldProps["kind"]): string {
  if (kind === "percent") return grouped.format(Math.round(value * 10000) / 100);
  if (kind === "money") return Number.isInteger(Math.round(value * 100) / 100) ? groupedWhole.format(value) : grouped.format(value);
  return String(value);
}

/** The largest figure a field takes: beyond this a projection overflows to Infinity and NaN. */
const LARGEST = 1e13;

/**
 * Reads what was typed: "1,250,000", "$80k", "1.25m", "7.5" (a percent field stores it ÷100).
 * null when it isn't a number, is outside min/max, or is too large to plan with. Commas must
 * group thousands, so a decimal comma ("1,5") is refused instead of read as 15.
 */
export function parseNumber(raw: string, kind: NumberFieldProps["kind"] = "plain", min?: number, max?: number): number | null {
  const cleaned = raw.replace(/[$%\s]/g, "").toLowerCase();
  if (cleaned.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d*)?[km]?$/.test(cleaned)) return null;
  const match = /^(-?(?:\d+\.?\d*|\.\d+))([km]?)$/.exec(cleaned.replace(/,/g, ""));
  if (!match) return null;
  const scale = match[2] === "m" ? 1e6 : match[2] === "k" ? 1e3 : 1;
  let n = Number(match[1]) * scale;
  if (kind === "percent") n = Number((n / 100).toPrecision(12));
  if (!Number.isFinite(n) || Math.abs(n) > LARGEST) return null;
  if (min !== undefined && n < min) return null;
  if (max !== undefined && n > max) return null;
  return n + 0; // no negative zero
}

/** What a good entry looks like, for the message that says it wasn't one. */
const EXAMPLE = { money: "85,000 or 85k", percent: "7.5", plain: "62" } as const;

/** A limit as the field shows it: $85,000, 7.50%, 62. Whole dollars: a limit has no cents to check. */
function limit(n: number, kind: NumberFieldProps["kind"]): string {
  return kind === "money" ? money(n).replace(/\.00$/, "") : kind === "percent" ? rate(n) : String(n);
}

/**
 * The range every field has when its caller names none: a limit that keeps a slip of the finger (an extra zero, a
 * minus sign) from reaching the plan, wide enough that no real household meets it. A caller with a tighter range names it.
 */
const ANY = { money: { min: 0, max: 1e9 }, percent: { min: -1, max: 1 }, plain: { min: 0, max: 1e6 } } as const;

/**
 * Says what is wrong with what was typed, in a few words, or null when it is a good entry.
 * An empty box is not a number either: the field keeps its last value until this is fixed.
 */
export function explainNumber(raw: string, kind: NumberFieldProps["kind"] = "plain", min?: number, max?: number): string | null {
  if (parseNumber(raw, kind, min, max) !== null) return null;
  const example = EXAMPLE[kind];
  const cleaned = raw.replace(/[$%\s]/g, "").toLowerCase();
  if (cleaned === "") return `Enter a number, like ${example}.`;
  // Letters or symbols among the digits ("6,5oo") are not a comma slip: say what a number looks like.
  if (!/^[\d,.\-km]*$/.test(cleaned) || /[km]./.test(cleaned)) return `Use digits, like ${example}.`;
  if (cleaned.includes(",") && !/^-?\d{1,3}(,\d{3})+(\.\d*)?[km]?$/.test(cleaned)) return "Commas group thousands, like 85,000.";
  if (!/^-?(?:\d+\.?\d*|\.\d+)[km]?$/.test(cleaned.replace(/,/g, ""))) return `Use digits, like ${example}.`;
  if (parseNumber(raw, kind) === null) return "That is too large to plan with.";
  if (min !== undefined && max !== undefined) return `Between ${limit(min, kind)} and ${limit(max, kind)}.`;
  if (min !== undefined) return `${limit(min, kind)} or more.`;
  return `${limit(max!, kind)} or less.`;
}

/**
 * What typing does to the plan. A text that reads whole as a number in range is committed at once, so the figures move
 * as you type. A text that doesn't read puts the plan back to `start`, the value the field had when it was focused, and
 * says what is wrong: half of 12x4 is never left behind. Text equal to what the box showed at focus is that value
 * again, untouched, so a figure the plan holds more exactly than the box displays is not rounded by passing through.
 * `commit` is null when the plan already holds the right value.
 */
export function typedEntry(
  raw: string,
  held: number,
  start: number,
  kind: NumberFieldProps["kind"] = "plain",
  min?: number,
  max?: number,
): { commit: number | null; error: string | null } {
  const to = (n: number) => (n !== held ? n : null);
  if (raw === display(start, kind)) return { commit: to(start), error: null };
  const error = explainNumber(raw, kind, min, max);
  if (error !== null) return { commit: to(start), error };
  return { commit: to(parseNumber(raw, kind, min, max)!), error: null };
}

/**
 * Text input that accepts "1,250,000" or "1.25m". Figures follow as you type, whenever the whole text is a number in
 * range. When it isn't, the field shows what is wrong beneath it and the plan holds the value the field had when it was
 * focused (also after leaving the box); Escape goes back to that value.
 */
export function NumberField({ value, onChange, kind = "plain", min = ANY[kind].min, max = ANY[kind].max, label, width, unit, empty, onTyped }: NumberFieldProps) {
  const shown = empty ? "" : display(value, kind);
  const [text, setText] = useState(shown);
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);
  /** The value when the box was focused: what an invalid or abandoned entry goes back to. */
  const start = useRef(value);
  const errorId = useId();

  // The value moved (an undo, another control): show it, unless the person is in the middle of typing.
  useEffect(() => {
    if (!focused.current) {
      setText(shown);
      setError(null);
    }
  }, [shown]);

  const type = (raw: string) => {
    setText(raw);
    // Emptied again before anything was entered: still nothing, not a mistake.
    if (empty && raw === "") return setError(null);
    const entry = typedEntry(raw, value, start.current, kind, min, max);
    setError(entry.error);
    if (entry.error === null) onTyped?.();
    if (entry.commit !== null) onChange(entry.commit);
  };

  return (
    <span className="num-field-wrap">
      <span className={`num-field num-field--${kind}${unit ? " num-field--unit" : ""}${error ? " is-invalid" : ""}`} style={width ? { width } : undefined}>
        {kind === "money" && <span className="num-field__affix" aria-hidden>$</span>}
        <input
          inputMode="decimal"
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={text}
          onFocus={(e) => {
            focused.current = true;
            start.current = value;
            e.currentTarget.select();
          }}
          onBlur={() => {
            focused.current = false;
            // An entry that isn't a number stays as typed beside its message; the plan already holds the value from before.
            if (!error) setText(shown);
          }}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (!error) setText(shown);
            } else if (e.key === "Escape") {
              setText(display(start.current, kind));
              setError(null);
              if (value !== start.current) onChange(start.current);
            }
          }}
        />
        {kind === "percent" && <span className="num-field__affix" aria-hidden>%</span>}
        {unit && (
          <span className="num-field__affix num-field__unit" aria-hidden>
            {unit}
          </span>
        )}
      </span>
      {error && (
        <span className="num-field__error" id={errorId} role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label className="field__label">
        <span>{label}</span>
        <span className="field__control">{children}</span>
      </label>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

interface SegmentedProps<V extends string> {
  label: string;
  value: V | null;
  options: { value: V; label: ReactNode; title?: string }[];
  onChange: (v: V) => void;
  size?: "sm" | "md";
}

/** A row of mutually exclusive choices: native radios in a fieldset, so arrow keys and legends work. */
export function Segmented<V extends string>({ label, value, options, onChange, size = "md" }: SegmentedProps<V>) {
  const name = useId();
  return (
    <fieldset className={`seg seg--${size}`} data-empty={options.every((o) => o.value !== value) || undefined}>
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <label key={o.value} title={o.title} className={`seg__opt seg__opt--${o.value}`} data-checked={value === o.value}>
          <input type="radio" className="sr-only" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
