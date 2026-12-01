import type { ReactNode } from "react";
import type { IncomeStream, Person } from "../../plan";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const THIS_YEAR = new Date().getFullYear();
/** The year `blankPlan()` puts everyone in; a birth year is only "given" once someone types it. */
export const PLACEHOLDER_YEAR = THIS_YEAR - 45;
export const MIN_BIRTH_YEAR = 1920;
export const MAX_BIRTH_YEAR = THIS_YEAR - 18;
export const FUND_FEES = 0.0015;

export const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();
export const nameOf = (p: Person, i: number) => p.name.trim() || `Person ${i + 1}`;

export type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
export type OtherIncome = Extract<IncomeStream, { kind: "other" }>;
export const isSocialSecurity = (s: IncomeStream): s is SocialSecurity => s.kind === "social-security";
export const isOther = (s: IncomeStream): s is OtherIncome => s.kind === "other";

export function Avatar({ i, name, size }: { i: number; name: string; size?: "sm" }) {
  return (
    <span className={`su-avatar su-avatar--${i}${size ? ` su-avatar--${size}` : ""}`} aria-hidden>
      {initial(name, i)}
    </span>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <span className="su-switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="su-switch__track" aria-hidden />
    </span>
  );
}

/** A labelled control that is not a single input (so no wrapping <label>). */
export function Q({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <span className="field__control">{children}</span>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}
