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
  const { s, asks, ask, full, address, county, born, called, chosen, nobody, fixer, relative, children, minors, heirs, backup, childrenEqually, homeShared, shared, signLine } = c;
  const stops = stopsFor(c, law);
  const drafts: Draft[] = [];
  const checks: Check[] = [];
  /** Set once their living trust is written: the wills then send what was left out to it. */
  let trust: TrustPapers | null = null;

  const wills = !stops.length;
  if (homeShared && s.married) ask({ fact: "deed", label: "How you own your home" }, facts.survivorDeed !== null);
  if (s.two && children.length) ask({ fact: "blended", label: "Whether either of you has children from another relationship" }, estate.plan.blended !== null);
  if (!s.two) ask({ fact: "single", label: "Whether you're married" }, facts.single !== null);
  // Only an answer away from being written: what the wills need is asked for at the same time.
  if (!wills && stops.every((x) => x.at?.startsWith("papers/"))) for (const { id } of s.people) willPapers(c, law, null).willFor(id);
  const first3 = estate.plan.heirs;
  // Said at once, whatever the wills still wait for: answering the rest won't get it written.
  const against = estate.plan.design === "long" || estate.plan.design === "stage" ? trustStops({ s, estate, LAWYER }) : [];
  stops.push(...against);
  if (wills && (estate.plan.design === "long" || estate.plan.design === "stage")) {
    if (!against.length) {
      trust = trustPapers({
        s, estate, full, address, county, born, called, chosen, nobody, fixer, charities: [...new Set([...heirs.map((h) => h.id), ...backup])].filter((id) => relative(id)?.relation === "charity").map(full), childrenEqually, LAWYER, signLine, notarized: (ids, paper) => law.notarized(and(ids.map(full)), paper),
        children: children.map((c) => c.id), people: heirs.filter((h) => !h.charity).map((h) => h.id),
        charity: heirs.some((h) => h.charity) || backup.some((id) => relative(id)?.relation === "charity"),
        sharesOut: childrenEqually ? `to ${s.two ? "our" : "my"} children, in equal shares` : shared(heirs, first3?.firstShares, first3?.first ?? []),
        backupOut: backup.length ? shared(backup.map((id) => ({ id, charity: relative(id)?.relation === "charity" })), first3?.backupShares, backup, "if living then") : null,
        backups: backup.length,
        shares: childrenEqually ? 2 : heirs.length,
      }, law);
      drafts.push(...trust.drafts);
      checks.push(...trust.checks);
    }
  }
  const { willFor, listFor } = willPapers(c, law, trust);
  const releaseFor = releasePaper(c, law, trust);
  const forms = law.forms(c, trust);
  for (const { id } of s.people) {
    if (wills) drafts.push(willFor(id), listFor(id));
    drafts.push(forms.power(id), forms.health(id), forms.living(id), releaseFor(id));
  }
  const parentsAre = s.two && estate.married === true && estate.plan.blended === false;
  if (minors.length && forms.guardian) {
    if (parentsAre) drafts.push(forms.guardian());
    else if (s.two && (estate.married === null || estate.plan.blended === null)) stops.push({ papers: "Who raises your children", why: "Both parents have to sign it, and you haven't said whether either of you has children from another relationship.", instead: "Say so with your details.", at: estate.married === null ? "people" : "papers/blended" });
    else stops.push({ papers: "Who raises your children", why: "Both parents have to sign it, and we can't tell from here who they are.", instead: LAWYER });
  }
  checks.push(...law.look(c, { trust, wills }));
  return { state: law.code, statutes: law.statutes, health: law.health, checked: law.checked, drafts, stops, asks, checks };
}
