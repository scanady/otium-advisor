import { Pencil } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Person, PersonIndex, Until, When } from "@kumiren/engine/plan";
import { count, money } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { useToday } from "./today";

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
