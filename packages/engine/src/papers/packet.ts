import type { Estate } from "../estate.ts";
import type { Check, Draft, DraftFacts, Packet } from "../estateDrafts.ts";
import type { Household } from "../household.ts";
import { and, openCase } from "./case.ts";
import type { StateLaw } from "./law.ts";
import { releasePaper } from "./release.ts";
import { LAWYER, stopsFor } from "./stops.ts";
import { trustPapers, trustStops, type TrustPapers } from "./trust.ts";
import { willPapers } from "./will.ts";

/** Every paper a household's plan needs, by the law of the state they live in. */
export function writePapers(law: StateLaw, household: Household, estate: Estate, facts: DraftFacts, today: Date): Packet {
  const c = openCase(household, estate, facts, today);
  const { s, asks, ask, full, address, county, born, called, chosen, nobody, fixer, relative, children, minors, heirs, backup, childrenEqually, homeShared, parentsAre, mixed, before, shared, signLine } = c;
  // Said at once, whatever the wills still wait for: answering the rest won't get it written.
  const wantsTrust = estate.plan.design === "long" || estate.plan.design === "stage";
  const against = wantsTrust ? trustStops({ s, estate, LAWYER }) : [];
  const byTrust = wantsTrust && !against.length;
  const stops = stopsFor(c, law, byTrust);
  const drafts: Draft[] = [];
  const checks: Check[] = [];
  /** Set once their living trust is written: the wills then send what was left out to it. */
  let trust: TrustPapers | null = null;

  const wills = !stops.length;
  if (homeShared && estate.married !== null) ask({ fact: "deed", label: "How you own your home" }, facts.survivorDeed !== null);
  if (s.two && children.length) ask({ fact: "blended", label: estate.plan.blended ? "Whose child each one is" : "Whether either of you has children from another relationship" }, estate.plan.blended !== null && children.every((r) => c.whose(r) !== null));
  if (s.two && estate.plan.blended && children.length) {
    if (mixed && !byTrust && s.people.some((p) => before(p.id).length)) ask({ fact: "early", label: "Whether children from before get a share early" }, facts.early !== null);
  }
  if (s.two ? estate.married === false : true) ask({ fact: "single", label: s.two ? "Whether either of you is married to someone else" : "Whether you're married" }, facts.single !== null);
  // Only an answer away from being written: what the wills need is asked for at the same time.
  if (!wills && stops.every((x) => x.at?.startsWith("papers/"))) for (const { id } of s.people) willPapers(c, law, null).willFor(id);
  const first3 = estate.plan.heirs;
  stops.push(...against);
  if (wills && byTrust) {
      trust = trustPapers({
        s, estate, full, address, county, born, called, chosen, nobody, fixer, charities: [...new Set([...heirs.map((h) => h.id), ...backup])].filter((id) => relative(id)?.relation === "charity").map(full), childrenEqually, LAWYER, signLine, notarized: (ids, paper) => law.notarized(and(ids.map(full)), paper),
        children: children.map((c) => c.id), people: heirs.filter((h) => !h.charity).map((h) => h.id),
        charity: heirs.some((h) => h.charity) || backup.some((id) => relative(id)?.relation === "charity"),
        sharesOut: childrenEqually ? `to ${s.two ? "our" : "my"} children, in equal shares` : shared(heirs, first3?.firstShares, first3?.first ?? []),
        backupOut: backup.length ? shared(backup.map((id) => ({ id, charity: relative(id)?.relation === "charity" })), first3?.backupShares, backup, "if living then") : null,
        backups: backup.length,
        early: (id) => before(id).map((r) => r.id),
        shares: childrenEqually ? 2 : heirs.length,
      }, law);
      drafts.push(...trust.drafts);
      checks.push(...trust.checks);
  }
  const { willFor, listFor } = willPapers(c, law, trust);
  const releaseFor = releasePaper(c, law, trust);
  const forms = law.forms(c, trust);
  for (const { id } of s.people) {
    if (wills) drafts.push(willFor(id), listFor(id));
    drafts.push(forms.power(id), forms.health(id), forms.living(id), releaseFor(id));
  }
  if (minors.length && forms.guardian) {
    if (parentsAre) drafts.push(forms.guardian());
    else if (s.two && (estate.married === null || estate.plan.blended === null || minors.some((r) => c.whose(r) === null))) stops.push({ papers: "Who raises your children", why: `Both parents have to sign it, and you haven't said ${estate.plan.blended ? "whose child each one is" : "whether either of you has children from another relationship"}.`, instead: "Say so with your details.", at: estate.married === null ? "people" : "papers/blended" });
    else stops.push({ papers: "Who raises your children", why: s.two ? `Both parents have to sign it, and ${and(minors.filter((r) => c.whose(r) !== "both").map((r) => called(r.id)))} ${minors.filter((r) => c.whose(r) !== "both").length > 1 ? "have" : "has"} a parent who isn't in this plan.` : "Both parents have to sign it, and we can't tell from here who they are.", instead: LAWYER });
  }
  checks.push(...law.look(c, { trust, wills }));
  return { state: law.code, statutes: law.statutes, health: law.health, checked: law.checked, drafts, stops, asks, checks };
}
