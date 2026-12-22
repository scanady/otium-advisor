import { ageAt, monthOf } from "@kumiren/engine";
import { nameOf } from "@kumiren/engine/people";
import type { Person } from "@kumiren/engine/plan";
import { NumberField } from "@kumiren/ui/fields";
import { useToday } from "./today";

export const PLAN_THROUGH_MAX = 120;

/** The earliest plan-through age worth entering: the year after the age reached today, never below 60. */
export function planThroughMin(person: Person, today: Date): number {
  const age = ageAt(person, monthOf(today.getFullYear(), today.getMonth() + 1));
  return Math.min(PLAN_THROUGH_MAX, Math.max(60, Math.floor(age) + 1));
}

/** The latest a retire-age slider goes: 75, or a step short of the plan-through age. Ages already past it stay reachable so the slider can show them. */
export function retireAgeMax(person: Person, step: number, ...shown: number[]): number {
  return Math.max(Math.min(75, person.lifeExpectancy - step), ...shown.map(Math.ceil));
}

/** A person's plan-through age. A stored age already below the minimum is flagged, not changed. */
export function PlanThroughField({ person, index, onChange, width = "5rem" }: { person: Person; index: number; onChange: (age: number) => void; width?: string }) {
  const min = planThroughMin(person, useToday());
  const stale = person.lifeExpectancy < min;
  return (
    <>
      <span className={stale ? "is-invalid" : undefined} aria-invalid={stale || undefined}>
        <NumberField label={`${nameOf(person, index)} plan-through age`} value={person.lifeExpectancy} min={min} max={PLAN_THROUGH_MAX} width={width} onChange={onChange} />
      </span>
      {stale && (
        <p className="field__hint" role="alert">
          {person.lifeExpectancy} has already passed. Enter {min} or later.
        </p>
      )}
    </>
  );
}
