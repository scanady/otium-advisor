import type { Block, Draft } from "../estateDrafts.ts";
import { and, type Case } from "./case.ts";
import type { StateLaw } from "./law.ts";
import type { TrustPapers } from "./trust.ts";

const HIPAA = "45 CFR §164.508(c)";

/** Whoever speaks for someone's health: the other of them first, then whom they chose. */
export const speakersOf = ({ s, chosen }: Case) => (id: string): string[] => { const partner = s.two ? s.people.find((p) => p.id !== id)!.id : null; const h = chosen("health"); return [...(partner ? [partner] : []), ...(h ? [h] : [])]; };

/** Federal privacy law decides most of this one; each state adds the kinds of record that need a word of their own. */
export function releasePaper(c: Case, law: StateLaw, trust: TrustPapers | null) {
  const { s, full, born, called, chosen, nobody, signLine } = c;
  const speakers = speakersOf(c);
  const releaseFor = (id: string): Draft => ({
    id: `release-${id}`,
    name: `${called(id)}'s release of health records`,
    whose: [id],
    blocks: [
      { is: "heading", text: "Permission to share my health information" },
      { is: "fields", rows: [["Name", full(id)], ["Date of birth", born(id)]] },
      { is: "text", text: "Who may share it: every doctor, hospital, clinic, nursing home, pharmacy, laboratory, health plan, insurer and other health care provider that has my information.", law: [HIPAA] },
      { is: "text", text: `Who may receive it: ${speakers(id).length ? and(speakers(id).map(full)) : nobody("Who speaks for your health", "health")}. Each may act alone.` },
      ...(trust && (chosen("first") ?? chosen("next")) !== null ? [{ is: "text", text: `${and([...new Set([chosen("first"), chosen("next")])].filter((x): x is string => x !== null).map(full))}, named to take over ${trust.name}, may also receive a doctor's written opinion on whether I can manage money, even if I mark No below. The records behind it aren't included.`, law: [HIPAA] } satisfies Block] : []),
      { is: "text", text: "What may be shared: all of my health information, past, present and future, spoken or written, including diagnoses, test results, treatment, medicines, bills and payment. The kinds listed below are shared only if my initials are beside Yes and not beside No." },
      ...law.release.kinds,
      { is: "text", text: `Notes a therapist or a drug or alcohol counselor keeps apart from my record aren't covered either way. Marking No doesn't limit what my ${law.release.agent} may see under that paper.` },
      { is: "text", text: "Why: I am asking for it myself, so the people above can help me and find out how I am." },
      { is: "text", text: "How long it lasts: until two years after I die, unless I cancel it first." },
      ...(s.married ? [{ is: "text", text: `${law.parting.files} this permission ends for my spouse that day. It goes on for anyone else named.` } satisfies Block] : c.partners ? [{ is: "text", text: `If either of us tells the other in a dated, signed paper that we are no longer together, this permission ends for that one that day. It goes on for anyone else named.` } satisfies Block] : []),
      { is: "text", text: "I can cancel this at any time by telling my health care provider or plan in writing. That doesn't undo what was shared before they heard from me." },
      { is: "text", text: "I don't have to sign this. My treatment, payment, enrollment in a health plan and eligibility for benefits don't depend on it." },
      { is: "text", text: "Once shared, my information could be passed on by whoever receives it, and federal privacy rules may no longer protect it. A copy is as good as the original." },
      { is: "sign", lines: signLine(id) },
    ],
    signing: [{ says: law.release.signs, law: [HIPAA] }, { says: "Mark each special kind Yes or No with your initials.", law: [] }, ...(s.married ? [{ says: "If either of you files for divorce, tell your doctors in writing. They won't know this has ended for your spouse.", law: [HIPAA] }] : [])],
  });
  return releaseFor;
}
