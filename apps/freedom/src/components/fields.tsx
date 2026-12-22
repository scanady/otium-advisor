import { Pencil } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Person, PersonIndex, Until, When } from "@kumiren/engine/plan";
import { count, money, rate } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { useToday } from "./today";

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
export function NumberField({ value, onChange, kind = "plain", min = ANY[kind].min, max = ANY[kind].max, label, width, unit }: NumberFieldProps) {
  const [text, setText] = useState(() => display(value, kind));
  const [error, setError] = useState<string | null>(null);
  const focused = useRef(false);
  /** The value when the box was focused: what an invalid or abandoned entry goes back to. */
  const start = useRef(value);
  const errorId = useId();

  // The value moved (an undo, another control): show it, unless the person is in the middle of typing.
  useEffect(() => {
    if (!focused.current) {
      setText(display(value, kind));
      setError(null);
    }
  }, [value, kind]);

  const type = (raw: string) => {
    setText(raw);
    const entry = typedEntry(raw, value, start.current, kind, min, max);
    setError(entry.error);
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
            if (!error) setText(display(value, kind));
          }}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (!error) setText(display(value, kind));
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

/** How much of a text limit is used, once it is near: "1,650 of 2,000". Silent while there is plenty of room. */
export function CharCount({ value, max }: { value: string; max: number }) {
  if (value.length < max * 0.8) return null;
  return (
    <p className={`field__hint char-count${value.length >= max ? " is-full" : ""}`} aria-live="polite">
      {count(value.length)} of {count(max)}
      {value.length >= max ? ": that is the most it holds." : ""}
    </p>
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

interface WhenPickerProps<T extends When | Until> {
  value: T;
  onChange: (v: T) => void;
  people: Person[];
  allowEnd?: boolean;
  label: string;
}

/** "At freedom" / "When {person} stops working" / "Once you've both stopped" / "In year …" / "At {person}'s age …" (/ "For life"). */
export function WhenPicker<T extends When | Until>({ value, onChange, people, allowEnd, label }: WhenPickerProps<T>) {
  const key = value.type === "age" ? `age-${value.person}` : value.type === "retire" ? `retire-${value.person}` : value.type;
  const thisYear = useToday().getFullYear();
  const couple = people.length > 1;
  return (
    <span className="when">
      <select
        aria-label={label}
        value={key}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "freedom" || v === "end" || v === "all-retired") onChange({ type: v } as T);
          else if (v === "year") onChange({ type: "year", year: value.type === "year" ? value.year : thisYear + 5 } as T);
          else if (v.startsWith("retire-")) onChange({ type: "retire", person: Number(v.slice(7)) as PersonIndex } as T);
          else {
            const person = Number(v.slice(4)) as PersonIndex;
            onChange({ type: "age", person, age: value.type === "age" ? value.age : 65 } as T);
          }
        }}
      >
        <option value="freedom">{couple ? "When the first of you stops working" : "At freedom"}</option>
        {couple &&
          people.map((p, i) => (
            <option key={`r${i}`} value={`retire-${i}`}>
              When {nameOf(p, i)} stops working
            </option>
          ))}
        {couple && <option value="all-retired">Once you've both stopped working</option>}
        {allowEnd && <option value="end">For life</option>}
        <option value="year">In year</option>
        {people.map((p, i) => (
          <option key={i} value={`age-${i}`}>
            At {nameOf(p, i)}'s age
          </option>
        ))}
      </select>
      {value.type === "year" && (
        <NumberField label={`${label} year`} value={value.year} min={1900} max={2200} width="5.5rem" onChange={(year) => onChange({ ...value, year })} />
      )}
      {value.type === "age" && (
        <NumberField label={`${label} age`} value={value.age} min={0} max={120} width="4.5rem" onChange={(age) => onChange({ ...value, age })} />
      )}
    </span>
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
    <fieldset className={`seg seg--${size}`}>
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

/** A limit under a slider reads "$40,000", not "$40,000.00". */
const whole = (text: string) => text.replace(/\.00$/, "");

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  /** Formats the current value shown beside the slider. */
  format: (n: number) => string;
  /** A reference value (e.g. the current plan) marked on the track. */
  mark?: number;
}

/** The most often a slider reports a new value to the page: once a frame. */
const REPORT_MS = 16;

/**
 * Range input with the value printed beside it and an optional mark for the current plan. The
 * thumb and the printed value follow the hand at once; the change is reported to the page at most
 * once a frame (first move at once, then the newest value), so a burst of input events costs the
 * page one update, not one each.
 */
export function Slider({ label, value, min, max, step, onChange, format, mark }: SliderProps) {
  // The value under the thumb while its report to the page is waiting.
  const [held, setHeld] = useState<number | null>(null);
  const newest = useRef(value);
  const reportedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => () => clearTimeout(timer.current), []);
  const shown = held ?? value;
  const pos = (v: number) => `${max > min ? ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100 : 0}%`;
  const flush = () => {
    timer.current = undefined;
    reportedAt.current = performance.now();
    setHeld(null);
    report.current(newest.current);
  };
  const move = (n: number) => {
    newest.current = n;
    setHeld(n);
    const wait = REPORT_MS - (performance.now() - reportedAt.current);
    if (wait <= 0) {
      clearTimeout(timer.current);
      flush();
    } else timer.current ??= setTimeout(flush, wait);
  };
  return (
    <span className="slider">
      <span className="slider__track">
        <input
          type="range"
          aria-label={label}
          aria-valuetext={format(shown)}
          min={min}
          max={max}
          step={step}
          value={shown}
          onChange={(e) => move(Number(e.target.value))}
          style={{ ["--fill" as string]: pos(shown) }}
        />
        {mark !== undefined && mark !== shown && <i className="slider__mark" style={{ left: pos(mark) }} title={`Current plan: ${format(mark)}`} />}
        <span className="slider__limits" aria-hidden>
          <span>{whole(format(min))}</span>
          <span>{whole(format(max))}</span>
        </span>
      </span>
      <output className="slider__value">{format(shown)}</output>
    </span>
  );
}

interface AutoNameProps {
  /** Your own name, or "" for automatic. */
  value: string;
  /** The name the app works out. */
  auto: string;
  onChange: (name: string) => void;
  /** What's being named, for screen readers, e.g. "account". */
  thing: string;
}

/**
 * A name shown as a label, not a field, so nobody feels they must fill it in. The name itself is the
 * control: pressing it opens a small input (a pencil says so on hover and focus); clearing it goes
 * back to the derived name. No "Rename" or "Use …" links beside every name.
 */
export function AutoName({ value, auto, onChange, thing }: AutoNameProps) {
  const [editing, setEditing] = useState(false);
  const custom = value.trim() !== "";
  if (editing) {
    return (
      <span className="autoname autoname--editing">
        <input
          className="text-input"
          aria-label={`${thing} name`}
          placeholder={auto}
          value={value}
          autoFocus
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Escape") setEditing(false);
          }}
        />
        <small>Leave empty to use "{auto}"</small>
      </span>
    );
  }
  const shown = custom ? value.trim() : auto;
  return (
    <button type="button" className="autoname" onClick={() => setEditing(true)} aria-label={`Rename ${shown}`} title="Rename">
      <b>{shown}</b>
      <Pencil className="autoname__icon" size={13} strokeWidth={2} aria-hidden />
    </button>
  );
}

export type Period = "month" | "year";

const PERIOD_KEY = "kumiren-amount-period";
const PERIOD_EVENT = "kumiren-amount-period";

/**
 * Whether the household prefers to type recurring amounts per month or per year. A UI
 * preference, kept in this browser only; the plan always stores yearly amounts.
 */
export function usePeriod(): [Period, (p: Period) => void] {
  const period = useSyncExternalStore(
    (onChange) => {
      addEventListener(PERIOD_EVENT, onChange);
      addEventListener("storage", onChange);
      return () => {
        removeEventListener(PERIOD_EVENT, onChange);
        removeEventListener("storage", onChange);
      };
    },
    () => (localStorage.getItem(PERIOD_KEY) === "year" ? "year" : "month"),
  );
  const set = (p: Period) => {
    localStorage.setItem(PERIOD_KEY, p);
    dispatchEvent(new Event(PERIOD_EVENT));
  };
  return [period, set];
}

interface AnnualAmountProps {
  /** Yearly amount, as stored in the plan. */
  value: number;
  onChange: (yearly: number) => void;
  label: string;
  width?: string;
  /** The most it can be, a year. The default is far above any household; name a tighter one where a real ceiling exists. */
  maxYearly?: number;
}

/** A recurring amount above this a year is a slip of the finger, not a plan. */
const MOST_YEARLY = 1e8;

/**
 * A recurring amount typed per month or per year, whichever is easier to think in,
 * with the other shown alongside. Switching period on one field switches them all.
 */
export function AnnualAmount({ value, onChange, label, width, maxYearly = MOST_YEARLY }: AnnualAmountProps) {
  const [period, setPeriod] = usePeriod();
  const monthly = period === "month";
  const shown = monthly ? Math.round(value / 12) : value;
  return (
    <span className="annual">
      <span className="annual__row">
        <NumberField
          kind="money"
          label={`${label}, ${monthly ? "a month" : "a year"}`}
          min={0}
          max={monthly ? Math.floor(maxYearly / 12) : maxYearly}
          width={width}
          value={shown}
          onChange={(n) => onChange(monthly ? n * 12 : n)}
        />
        <Segmented
          size="sm"
          label={`${label}: enter by the month or by the year`}
          value={period}
          options={[
            { value: "month", label: <>/mo<span className="sr-only"> for {label}</span></> },
            { value: "year", label: <>/yr<span className="sr-only"> for {label}</span></> },
          ]}
          onChange={setPeriod}
        />
      </span>
      <span className="annual__other">
        = {money(monthly ? value : value / 12)} {monthly ? "a year" : "a month"}
      </span>
    </span>
  );
}

/** An `AnnualAmount` with its visible label, which names the period being typed: "Take-home pay a month", "…a year". */
export function AnnualField({ label, amountLabel = label, hint, ...amount }: Omit<AnnualAmountProps, "label"> & { label: string; amountLabel?: string; hint?: ReactNode }) {
  const [period] = usePeriod();
  return (
    <Field label={`${label} a ${period}`} hint={hint}>
      <AnnualAmount label={amountLabel} {...amount} />
    </Field>
  );
}
