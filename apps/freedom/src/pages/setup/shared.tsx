import type { ReactNode } from "react";
import type { IncomeStream } from "@kumiren/engine/plan";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const MIN_BIRTH_YEAR = 1920;

/** Whether typed text is a four-digit birth year someone could have, as of `today`. */
export const birthYearOk = (text: string, today: Date) => /^\d{4}$/.test(text) && Number(text) >= MIN_BIRTH_YEAR && Number(text) <= today.getFullYear() - 18;
export const FUND_FEES = 0.0015;

export type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
export type OtherIncome = Extract<IncomeStream, { kind: "other" }>;
export const isSocialSecurity = (s: IncomeStream): s is SocialSecurity => s.kind === "social-security";
export const isOther = (s: IncomeStream): s is OtherIncome => s.kind === "other";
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
