import type { Check } from "../estateDrafts.ts";
import { byWill, type PlanThing } from "../estatePlan.ts";
import { estimate } from "../format.ts";
import { and, type Case } from "./case.ts";
import type { TrustPapers } from "./trust.ts";

/* What to look at whatever the state. Each state puts these among its own, in the order that matters there. */

export function leftNothing({ s, facts, children, heirs, called, before }: Case, trust: TrustPapers | null): Check[] {
  const checks: Check[] = [];
  const first = trust || !facts.early ? [] : s.people.flatMap((p) => before(p.id).filter((r) => !heirs.some((h) => h.id === r.id)).map((r) => ({ r, p })));
  for (const { r, p } of first) checks.push({ on: "tell", about: `${called(r.id)}, only at the first death`, says: `${called(r.id)} gets something only if ${p.name} dies first. Make sure that is what you mean.`, law: [] });
  const unnamed = children.filter((c) => !heirs.some((h) => h.id === c.id) && !first.some((x) => x.r.id === c.id));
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

/** The state's own part of the notes below. */
export interface FamilyLaw {
  /** What a husband or wife can claim, whatever a will says. */
  claim: string;
  claims: string[];
  /** One sentence on whether a partner who isn't family can settle the estate; null where anyone can. */
  settling: ((name: string) => Check) | null;
  /** What the home adds for two people who aren't married. */
  home: Check | null;
  /** Someone on benefits could be handed part of the home by law. */
  handed: string;
  handedLaw: string[];
  divides: string;
}

/** What to look at when the two of them aren't married, some children are from before, or someone's share has to be kept for them. */
export function theirCase(c: Case, trust: TrustPapers | null, law: FamilyLaw): Check[] {
  const { s, facts, called, before, mixed, minors, home, heirs, backup, helpedLater, chosen, whose } = c;
  const checks: Check[] = [];
  const early = trust ? 0 : (facts.early ?? 0);
  const helped = c.helped.filter((r) => early > 0 || heirs.some((h) => h.id === r.id) || backup.includes(r.id));
  const onBenefits = (id: string) => helped.some((r) => r.id === id);
  const paper = s.two ? "wills" : "will";
  if (helped.length) {
    const names = and(helped.map((r) => called(r.id)));
    const keeper = [chosen("first"), chosen("next")].find((x) => x !== null && !onBenefits(x)) ?? null;
    if (law.handed && home && minors.length && helped.some((r) => r.relation === "child" && !r.parent)) checks.push({ on: "settle", about: `The home, and ${names}'s benefits`, says: law.handed.replace("NAMES", names), law: law.handedLaw });
    checks.push({ on: "settle", about: `${names}'s share, and their benefits`, says: `${trust ? "The trust keeps it for them and pays" : `The ${paper} keep${s.two ? "" : "s"} it for them in a trust, which pays`} for things, so what goes through it shouldn't end SSI or Medicaid. Have an attorney who writes special needs trusts read that part. Never write ${names} on a form for an account or a policy: ${trust ? "name the trust" : "ask the attorney how to name the trust in your will"}. Tell grandparents and others who may leave them something.${!trust && keeper ? ` Ask ${keeper === "company" ? "the trust company" : called(keeper)} first: it can be a job for decades.` : ""}`, law: ["SSA POMS SI 01120.200"] });
    if (!trust && keeper && (heirs.some((h) => h.id === keeper) || backup.includes(keeper))) checks.push({ on: "settle", about: `${called(keeper)}, to run ${names}'s trust`, says: `${called(keeper)} would decide what is spent for ${names}, and could get what is left. Ask whether someone else, or a trust company, should run it.`, law: [] });
  }
  if (!trust && helpedLater.length) checks.push({ about: `${and(helpedLater.map((r) => called(r.id)))}, who gets benefits`, says: `${and(helpedLater.map((r) => called(r.id)))} ${helpedLater.length > 1 ? "get" : "gets"} something only if their parent dies first. If so, the ${paper} keep${s.two ? "" : "s"} it in a trust that protects their benefits.`, law: ["SSA POMS SI 01120.200"] });
  if (s.two && !s.married) {
    checks.push({ on: "settle", about: "You aren't married", says: "The law gives a partner nothing, so what you sign is all either of you has. If you part, the wills read a partner as gone once one of you says so in a dated, signed paper, or after six months apart. That paper also ends the power of attorney and the health papers that name them, but only once people know. Accounts, policies and a deed don't change by themselves. That day, cancel the old papers in writing, in front of a notary, tell each other, your doctors and every bank, and sign new ones. If you marry, sign new wills too.", law: [] });
    if (law.settling) for (const p of s.people.slice(0, 1)) checks.push(law.settling(p.name));
    if (minors.some((r) => whose(r) === "both")) checks.push({ on: "tell", about: "If you weren't married when a child was born", says: "Check that the law counts the father as a parent. It can take a signed acknowledgment, or a court. Do it before you sign who raises your children.", law: [] });
    checks.push({ on: "tell", about: "What a partner may owe", says: "What a husband or wife who is a U.S. citizen inherits is free of federal estate tax. What a partner inherits isn't, though it matters only for very large estates. Retirement money has shorter limits for a partner who is much younger. Ask before relying on either.", law: ["26 U.S.C. §2056(a)", "26 U.S.C. §401(a)(9)(E)"] }); // words-ok: the kind of account
    if (law.home) checks.push(law.home);
  }
  if (!trust && mixed) {
    const own = s.people.filter((p) => before(p.id).length);
    const part = early === 50 ? "half" : "a quarter";
    const other = (id: string) => s.people.find((p) => p.id !== id)!.name;
    // One for each: what would happen first, in dollars, from what they own today. A share of a will that reaches nothing is nothing.
    for (const p of own) {
      const theirs = and(before(p.id).map((r) => called(r.id)));
      const goes = byWill(s, p.id);
      const ill = before(p.id).filter((r) => r.benefits);
      const gets = !early ? `Nothing goes to ${theirs} then.` : goes < 1 ? `It leaves ${theirs} ${part}, but nothing ${p.name} owns goes by it.` : `The will leaves ${theirs} ${part}: about ${estimate((goes * early) / 100)} of the ${estimate(goes)} that goes by it today.`;
      checks.push({ on: "settle", about: early && goes >= 1 ? `What ${theirs} ${before(p.id).length > 1 ? "get" : "gets"} if ${p.name} dies first` : `If ${p.name} dies first, the will gives ${theirs} nothing${early ? " today" : ""}`, says: `${gets} What you own together goes to ${other(p.id)}, and accounts with forms go to whoever is named. ${other(p.id)} could change a will afterwards and leave ${theirs} out. Ask whether life insurance should pay ${ill.length ? `${and(ill.map((r) => called(r.id)))}'s trust, never ${and(ill.map((r) => called(r.id)))} directly` : theirs}, or whether a trust should lock a part.`, law: [] });
    }
    if (s.married) checks.push({ about: "Naming a child on a 401(k)", says: "Most private employers' plans must pay a husband or wife unless they agree to someone else in front of a notary or someone from the plan.", law: ["29 U.S.C. §1055(c)(2)"] });
    const alone = own.find((p) => home?.route.by === "will" && home.owners.length === 1 && home.owners[0] === p.id);
    if (early && alone) checks.push({ on: "settle", about: "The home, at the first death", says: `${alone.name} owns the home alone, so it goes by the will. ${and(before(alone.id).map((r) => called(r.id)))} would own part of it at once and could ask a court to sell it.`, law: [law.divides] });
    if (early) checks.push({ on: "settle", about: "Who shares it out", says: "Whoever is left also settles the estate, and decides what goes in which share. Ask whether someone else should do that instead.", law: [] });
    if (early && s.married) checks.push({ on: "settle", about: "What a husband or wife can claim", says: law.claim, law: law.claims });
  }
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
