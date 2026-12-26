import { florida, northCarolina, other, unitedStates, type Source } from "./sources.ts";

/*
 * What is true, apart from what Kumiren suggests because of it. One record for each fact: a law that changes changes it
 * here, and `npm run law` says which advice rests on it. `words` are quoted from the saved copy, and a test finds them there.
 */

export type Kind = "law" | "tax" | "practice" | "judgment";
/**
 * `settled`: the source says it. `disputed`: courts disagree. `silent`: we looked, and the law doesn't clearly say.
 * `ours`: no authority behind it but common practice or our own view.
 */
export type Standing = "settled" | "disputed" | "silent" | "ours";

export interface Fact {
  says: string;
  kind: Kind;
  standing: Standing;
  /** Where it holds; absent when it isn't a matter of state. */
  state?: "FL" | "NC";
  sources: { source: Source; /** The part of it. */ at?: string; words?: string }[];
  /** The day someone last read its sources and found it still true. */
  checked: string;
  /** The attorney who has reviewed it, and when. */
  reviewed: string | null;
}

const READ = "2026-12-26";
const fact = (f: Omit<Fact, "checked" | "reviewed"> & Partial<Pick<Fact, "checked" | "reviewed">>): Fact => ({ checked: READ, reviewed: null, ...f });
const STRAW = other("Fla. Bar J., “Turning Straw Into Gold”", "https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida");

const ALL = {
  /* ---- owning things as a married couple */
  flCouple: fact({
    says: "In Florida, what a married couple owns together can be owned as one (by the entirety). It passes to whoever is left.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("689.15"), words: "except in cases of estates by entirety" }, { source: florida("655.79"), at: "(1)", words: "Any deposit or account made in the name of two persons who are husband and wife shall be considered a tenancy by the entirety unless otherwise specified in writing." }],
  }),
  flShield: fact({
    says: "In Florida, what a married couple owns as one can't be reached for what only one of them owes. This is court-made law.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: other("Beal Bank, SSB v. Almand & Assocs., 780 So. 2d 45 (Fla. 2001), as described in the Florida Bar Journal", STRAW.url) }],
  }),
  flShieldInTrust: fact({
    says: "Florida courts disagree about whether that protection lasts once the couple moves the thing into their joint trust.",
    kind: "law", standing: "disputed", state: "FL",
    sources: [{ source: STRAW }, { source: other("In re Romagnoli, 631 B.R. 807 (kept it), as described there", STRAW.url) }],
  }),
  flRegistered: fact({
    says: "In Florida, an investment account can stay owned by a married couple as one and still name who gets it after them both.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("711.502"), words: "Multiple owners of a security registered in beneficiary form hold as joint tenants with right of survivorship, as tenants by the entireties" }, { source: florida("711.505"), words: "transfer on death" }],
  }),
  flPayable: fact({
    says: "In Florida, a bank account in two names can be payable on death to someone else once both have died, if it has a right of survivorship.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("655.82"), at: "(3)", words: "On the death of one of two or more parties, sums on deposit in the account belong to the surviving party or parties." }, { source: florida("655.82"), at: "(4)", words: "A pay-on-death designation in a multiple-party account without right of survivorship is ineffective." }],
  }),
  ncShield: fact({
    says: "In North Carolina, real estate a married couple owns as one can't be reached for what only one of them owes.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("41-56"), words: "Unless a contrary intention is expressed in the conveyance" }, { source: northCarolina("41-60"), at: "(a)(1)", words: "The property may not be held liable for individual debts of either spouse" }],
  }),
  ncShieldInTrust: fact({
    says: "In North Carolina, that protection carries on after they deed it into their joint trust, while they are married, both benefit from the trust and it still holds the property. It ends when one of them dies, and the deed can say the law applies.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("41-65"), at: "(a)–(c)", words: "shall apply to the property held in trust as if the spouses had continued to hold the property as tenants by the entireties" }, { source: northCarolina("41-65"), at: "(f)", words: "Notice may be given in a statement in the conveyance" }],
  }),
  ncBoughtInTrust: fact({
    says: "North Carolina's rule is written for property the couple already owned as one and then deeded in. We found nothing that clearly covers a place bought in the trust's name.",
    kind: "law", standing: "silent", state: "NC",
    sources: [{ source: northCarolina("41-65"), at: "(a)", words: "Any real property held by spouses as tenants by the entirety and conveyed (i) to a joint trust" }],
  }),

  /* ---- a home */
  flHomeLeft: fact({
    says: "Florida limits who a married person, or a parent of a child under 18, can leave their home to, in a will or in a trust they can cancel.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("732.4015"), at: "(1)", words: "the homestead shall not be subject to devise if the owner is survived by a spouse or a minor child or minor children" }, { source: florida("736.1109"), at: "(1)", words: "If a devise of homestead under a trust violates the limitations on the devise of homestead" }],
  }),
  flHomeTax: fact({
    says: "Florida's homestead tax exemption needs legal title, or beneficial title in equity, so the deed and the trust have to be worded to keep it.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("196.031"), at: "(1)(a)", words: "has the legal title or beneficial title in equity to real property in this state" }],
  }),

  /* ---- tax, and forms */
  retirementMoved: fact({
    says: "Moving a retirement account into a trust while its owner lives counts as taking it all out.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "408(d)") }, { source: unitedStates(26, "402(a)") }],
  }),
  retirementLeft: fact({
    says: "A husband or wife can treat an inherited retirement account as their own. Most other people must empty it within ten years, and a child of the owner has longer.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "401(a)(9)") }, { source: other("IRS Publication 590-B", "https://www.irs.gov/publications/p590b") }],
  }),
  workPlanSpouse: fact({
    says: "Most plans at work must pay the husband or wife unless they agree in writing to someone else.",
    kind: "law", standing: "settled",
    sources: [{ source: unitedStates(29, "1055(c)(2)") }],
  }),
  hsaLeft: fact({
    says: "A husband or wife who gets a health savings account keeps it as one. For anyone else it ends that day, and all of it is their income that year. A trust counts as anyone else.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "223(f)(8)") }],
  }),
  flTrustPaid: fact({
    says: "In Florida, life insurance and retirement accounts can be paid to the trustee of a living trust.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("733.808"), at: "(1)", words: "may be made payable to the trustee under a trust agreement or declaration of trust in existence at the time of the death" }],
  }),
  sameNumber: fact({
    says: "A trust you can cancel is taxed as you, so an account in its name can keep your Social Security number.",
    kind: "tax", standing: "settled",
    sources: [{ source: other("26 CFR §1.671-4(b)", "https://www.law.cornell.edu/cfr/text/26/1.671-4") }],
  }),

  /* ---- practice */
  courtWithout: fact({ says: "What one person owns alone, with nobody named on it, usually goes through court when they die, and land in another state through that state's court.", kind: "practice", standing: "ours", sources: [] }),
  onlyInside: fact({ says: "A trust controls only what is in it or is paid to it. Only that can be locked at the first death.", kind: "practice", standing: "ours", sources: [] }),
  tellLender: fact({ says: "A lender and an insurer should hear about a new deed first.", kind: "practice", standing: "ours", sources: [] }),
  agreementFirst: fact({ says: "A business's own agreement may limit who can own a share.", kind: "practice", standing: "ours", sources: [] }),
  cashSameDay: fact({ says: "Whoever is left needs money they can reach the same day.", kind: "judgment", standing: "ours", sources: [] }),
} satisfies Record<string, Fact>;

export type FactId = keyof typeof ALL;
export const FACTS: Record<FactId, Fact> = ALL;
/** How a fact is cited to an attorney. */
export const cites = (ids: FactId[]) => [...new Set(ids.flatMap((id) => FACTS[id].sources.map((x) => `${x.source.cite}${x.at ?? ""}`)))];
