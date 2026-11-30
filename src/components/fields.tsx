import { useEffect, useState, type ReactNode } from "react";
import type { Person, PersonIndex, Until, When } from "../plan";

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
}

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function display(value: number, kind: NumberFieldProps["kind"]): string {
  if (kind === "percent") return String(Math.round(value * 10000) / 100);
  if (kind === "money") return grouped.format(value);
  return String(value);
}

/** Text input that accepts "1,250,000" or "1.25m" and reports numbers as you type. */
export function NumberField({ value, onChange, kind = "plain", min, max, label, width }: NumberFieldProps) {
  const [text, setText] = useState(() => display(value, kind));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!focused) setText(display(value, kind));
  }, [value, kind, focused]);

  const parse = (raw: string): number | null => {
    const cleaned = raw.replace(/[$,%\s]/g, "").toLowerCase();
    const match = /^(-?\d*\.?\d+)([km]?)$/.exec(cleaned);
    if (!match) return null;
    const scale = match[2] === "m" ? 1e6 : match[2] === "k" ? 1e3 : 1;
    let n = Number(match[1]) * scale;
    if (kind === "percent") n /= 100;
    if (min !== undefined && n < min) return null;
    if (max !== undefined && n > max) return null;
    return n;
  };

  return (
    <span className={`num-field num-field--${kind}${invalid ? " is-invalid" : ""}`} style={width ? { width } : undefined}>
      {kind === "money" && <span className="num-field__affix" aria-hidden>$</span>}
      <input
        inputMode="decimal"
        aria-label={label}
        aria-invalid={invalid || undefined}
        value={text}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={() => {
          setFocused(false);
          setInvalid(false);
          setText(display(value, kind));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const n = parse(e.target.value);
          setInvalid(n === null && e.target.value.trim() !== "");
          if (n !== null) onChange(n);
        }}
      />
      {kind === "percent" && <span className="num-field__affix" aria-hidden>%</span>}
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

interface WhenPickerProps<T extends When | Until> {
  value: T;
  onChange: (v: T) => void;
  people: Person[];
  allowEnd?: boolean;
  label: string;
}

/** "At freedom" / "In year …" / "At {person}'s age …" (/ "For life"). */
export function WhenPicker<T extends When | Until>({ value, onChange, people, allowEnd, label }: WhenPickerProps<T>) {
  const key = value.type === "age" ? `age-${value.person}` : value.type;
  const thisYear = new Date().getFullYear();
  return (
    <span className="when">
      <select
        aria-label={label}
        value={key}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "freedom" || v === "end") onChange({ type: v } as T);
          else if (v === "year") onChange({ type: "year", year: value.type === "year" ? value.year : thisYear + 5 } as T);
          else {
            const person = Number(v.slice(4)) as PersonIndex;
            onChange({ type: "age", person, age: value.type === "age" ? value.age : 65 } as T);
          }
        }}
      >
        <option value="freedom">At freedom</option>
        {allowEnd && <option value="end">For life</option>}
        <option value="year">In year</option>
        {people.map((p, i) => (
          <option key={i} value={`age-${i}`}>
            At {p.name}'s age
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
