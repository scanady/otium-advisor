import type { Check } from "../estateDrafts.ts";
import type { PlanThing } from "../estatePlan.ts";
import { estimate } from "../format.ts";
import { and, type Case } from "./case.ts";
import type { TrustPapers } from "./trust.ts";

/* What to look at whatever the state. Each state puts these among its own, in the order that matters there. */

export function leftNothing({ children, heirs, called }: Case): Check[] {
  const checks: Check[] = [];
  const unnamed = children.filter((c) => !heirs.some((h) => h.id === c.id));
  if (unnamed.length) checks.push({ on: "tell", about: "A child who gets nothing", says: `${and(unnamed.map((c) => called(c.id)))} ${unnamed.length > 1 ? "aren't" : "isn't"} left anything. Make sure that is what you mean.`, law: [] });
  return checks;
}

/** `act`: the state's law on looking after a child's money. `ends`: what to add about how long that lasts. */
export function ownForms({ s }: Case, trust: TrustPapers | null, act: string, ends: string, law: string[]): Check[] {
  const checks: Check[] = [];
  const byItself = s.things.filter((t) => t.route.by === "form").reduce((a, t) => a + t.value, 0);
  const byForm = s.things.filter((t) => t.route.by === "form" && t.value > 0);
  if (byForm.length) checks.push({ about: "Accounts and policies with their own forms", says: `${estimate(byItself)} in all, ${trust ? "which go by their own forms, not by your wills" : "which the will doesn't touch"}: ${and(byForm.map((t: PlanThing) => t.called))}. Each goes to whoever its form names.${trust ? " How to fill the trust says what to write on each." : ""}${trust ? " Never write a child under 18 on a form: name the trust instead." : ` Never write a child under 18 on a form without a custodian: "[adult], as custodian for [child] under the ${act}".${ends}`}`, law });
  return checks;
}

export function theirBusiness({ s }: Case): Check[] {
  const checks: Check[] = [];
  if (s.things.some((t) => t.sort === "business")) checks.push({ on: "tell", about: "Your business", says: "The will passes on what you own of it. An operating or shareholder agreement may say something different, and that usually wins.", law: [] });
  return checks;
}

export function noTrustYet({ estate }: Case, trust: TrustPapers | null): Check[] {
  const checks: Check[] = [];
  if (!trust && estate.plan.design !== null && estate.plan.design !== "will") checks.push({ about: "Your trust", says: "Your plan is a living trust. These wills don't mention one, because we haven't written it: they leave things to people directly. Once you have a trust, wills that send everything to it replace these.", law: [] });
  return checks;
}
