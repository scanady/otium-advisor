import { nameOf } from "@kumiren/engine/people";
import type { Plan } from "@kumiren/engine/plan";

/** A label or an action after a colon: small first letter, unless it starts with a name. */
export const inSentence = (label: string, plan: Plan): string =>
  plan.people.some((p, i) => label.startsWith(nameOf(p, i))) || /^(Roth|Social Security|Medicare|Medicaid|Kumiren|[A-Z]{2})/.test(label) ? label : `${label.charAt(0).toLowerCase()}${label.slice(1)}`;
