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
  /** The day someone last read its sources and found it still true. Null: a source is named but hasn't been opened. */
  checked: string | null;
  /** The attorney who has reviewed it, and when. */
  reviewed: string | null;
}

const READ = "2026-12-26";
const fact = (f: Omit<Fact, "checked" | "reviewed"> & Partial<Pick<Fact, "checked" | "reviewed">>): Fact => ({ checked: READ, reviewed: null, ...f });
const STRAW = other("Fla. Bar J., “Turning Straw Into Gold”", "https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida");

const ALL = {
  /* ---- owning things as a married couple */
  flCouple: fact({
    says: "In Florida, what a married couple owns together can be owned as one (by the entirety). It passes to whoever is left. A bank account can be, even when one of them opened it alone.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("689.15"), words: "except in cases of estates by entirety" }, { source: florida("655.79"), at: "(1)", words: "Any deposit or account made in the name of two persons who are husband and wife shall be considered a tenancy by the entirety unless otherwise specified in writing." }, { source: other("Loumpos v. Bank One, No. SC2024-1256 (Fla. Dec. 11, 2025)", "https://flcourts-media.flcourts.gov/content/download/2482383/opinion/Opinion_SC2024-1256.pdf") }],
  }),
  flShield: fact({
    says: "In Florida, most people one of them owes can't reach what a married couple owns as one. The IRS, and anyone they both owe, still can. This is court-made law.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: other("Beal Bank, SSB v. Almand & Assocs., 780 So. 2d 45 (Fla. 2001), as described in the Florida Bar Journal", STRAW.url) }, { source: other("United States v. Craft, 535 U.S. 274 (2002)", "https://www.law.cornell.edu/supremecourt/text/535/274") }],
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
    says: "In North Carolina, most people one of them owes can't reach real estate a married couple owns as one. The IRS, and anyone they both owe, still can.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("41-56"), words: "Unless a contrary intention is expressed in the conveyance" }, { source: northCarolina("41-60"), at: "(a)(1)", words: "The property may not be held liable for individual debts of either spouse" }, { source: other("United States v. Craft, 535 U.S. 274 (2002)", "https://www.law.cornell.edu/supremecourt/text/535/274") }],
  }),
  ncShieldInTrust: fact({
    says: "In North Carolina, that protection carries on after they deed it into their joint trust, or half each into two trusts, while they are married, both benefit and the trust still holds it. It ends when one of them dies, and the deed can say the law applies.",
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
    says: "A retirement account can't be owned by a trust while its owner lives. Moving one means taking the money out, which is taxed.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "408(d)") }, { source: unitedStates(26, "402(a)") }],
  }),
  retirementLeft: fact({
    says: "A husband or wife named alone on the form can treat an inherited retirement account as their own, but not when the form names a trust. Most other people, grown children included, must empty it by the end of the tenth year after the death. The owner's child has until ten years after turning 21, and someone disabled, chronically ill, or no more than ten years younger may have longer.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "401(a)(9)") }, { source: other("IRS Publication 590-B", "https://www.irs.gov/publications/p590b") }, { source: other("26 CFR §1.408-8(c)", "https://www.law.cornell.edu/cfr/text/26/1.408-8") }, { source: other("26 CFR §1.401(a)(9)-4(e)", "https://www.law.cornell.edu/cfr/text/26/1.401(a)(9)-4") }],
  }),
  retirementYearly: fact({
    says: "If the owner had already reached the age for yearly withdrawals, whoever inherits usually has to go on taking money out every year too.",
    kind: "tax", standing: "settled",
    sources: [{ source: other("26 CFR §1.401(a)(9)-5(d)(1)", "https://www.law.cornell.edu/cfr/text/26/1.401(a)(9)-5") }],
  }),
  workPlanSpouse: fact({
    says: "Most private employers' plans must pay the husband or wife, unless they agree to someone else in writing, in front of a notary or someone from the plan. Government plans, and many church plans, have their own rules and may pay whoever the form names.",
    kind: "law", standing: "settled",
    sources: [{ source: unitedStates(29, "1055(c)(2)") }, { source: unitedStates(29, "1003(b)") }, { source: unitedStates(5, "8433(e)") }],
  }),
  hsaLeft: fact({
    says: "A husband or wife named on its form keeps a health savings account as one. For anyone else, a trust included, it ends that day and is their income that year, less the owner's medical bills they pay within a year. If it goes to the estate, it is taxed on the owner's last return.",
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

  /* ---- which plan */
  yoursWhileLiving: fact({
    says: "What is in a trust you can cancel is still yours: your creditors can reach it, except what the law would protect anyway, and its income is taxed as yours.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0505"), at: "(1)(a)", words: "The property of a revocable trust is subject to the claims of the settlor's creditors" }, { source: northCarolina("36C-5-505"), words: "the property of a revocable trust is subject to claims of the settlor's creditors" }, { source: unitedStates(26, "676") }],
  }),
  selfMadeTrust: fact({
    says: "In Florida and North Carolina, your creditors can reach what a trust you made could pay to you, even one you can't cancel. Some trusts made for a husband or wife are treated differently.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0505"), at: "(1)(b)", words: "a creditor or assignee of the settlor may reach the maximum amount that can be distributed to or for the settlor's benefit" }, { source: northCarolina("36C-5-505"), at: "(a)(2)", words: "may reach the maximum amount that can be distributed to or for the settlor's benefit" }],
  }),
  estateTaxLimit: fact({
    says: "One person can leave $15,000,000 free of federal estate tax in 2026, and $15,480,000 in 2027.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "2010(c)(3)") }, { source: other("Rev. Proc. 2025-32", "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf") }, { source: other("Rev. Proc. 2026-35", "https://www.irs.gov/pub/irs-drop/rp-26-35.pdf") }],
  }),
  maritalTrust: fact({
    says: "The usual marital trust (a QTIP) must pay all its income, at least yearly, to the husband or wife who is left, for nobody else's benefit while they live. It needs a choice made on an estate tax return. If they aren't a U.S. citizen, it has to be a special kind.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "2056(b)(7)") }, { source: unitedStates(26, "2056(d)") }],
  }),
  secondTaxValue: fact({
    says: "If that choice is made on a return, what a marital trust holds counts as the second one's for estate tax, and gets a new tax value when they die. Without it, it usually gets neither. Retirement accounts never get a new value.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "2044") }, { source: unitedStates(26, "1014(b)(10)") }, { source: unitedStates(26, "1014(c)") }],
  }),
  childMoney: fact({
    says: "In Florida, parents can look after up to $15,000 left to a child without a court. More usually needs a guardian the court appoints, unless a will, trust or form names a custodian for it.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("744.301"), at: "(2)", words: "without appointment, authority, or bond if the amounts received in the aggregate do not exceed $15,000" }, { source: florida("710.104"), at: "(1)", words: "may revocably nominate a custodian to receive the property for a minor beneficiary" }],
  }),
  benefitsLimit: fact({
    says: "SSI allows one person $2,000 of their own, and Medicaid for age, disability or long-term care has limits too. Money left to them directly counts. A trust someone else makes for them usually doesn't, if they can't end it or take the money for themselves. Medicaid based only on income has no such limit.",
    kind: "law", standing: "settled",
    sources: [{ source: unitedStates(42, "1382(a)(3)") }, { source: other("Social Security POMS SI 01120.200", "https://secure.ssa.gov/apps10/poms.nsf/lnx/0501120200") }, { source: unitedStates(42, "1396a(e)(14)") }],
  }),
  partnerNothing: fact({
    says: "With no will, Florida and North Carolina leave everything to relatives when there is no husband or wife. A partner isn't one.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("732.103"), words: "or the entire intestate estate if there is no surviving spouse, descends as follows" }, { source: northCarolina("29-15"), words: "or the entire net estate if there is no surviving spouse" }],
  }),
  anyoneCanDivide: fact({
    says: "Any one of several people who own a place together can ask a court to divide or sell it. A married couple who own it as one can't be made to that way.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("64.031"), words: "The action may be filed by any one or more of several joint tenants, tenants in common" }, { source: northCarolina("46A-21"), words: "may petition to partition the property in superior court" }],
  }),
  charityNoTax: fact({ says: "A charity owes no income tax on a retirement account left to it.", kind: "tax", standing: "settled", sources: [{ source: unitedStates(26, "501(a)") }, { source: other("IRS: exempt organization types", "https://www.irs.gov/charities-non-profits/exempt-organization-types") }] }),
  trustWorthCost: fact({ says: "Running a trust for decades costs money every year, so a small one isn't worth it.", kind: "judgment", standing: "ours", sources: [] }),
  agesPass: fact({ says: "Parents who live long leave grown children, so ages like 25, 30 and 35 protect only when they die young.", kind: "judgment", standing: "ours", sources: [] }),
  powersOutsideTrust: fact({ says: "A trust doesn't cover retirement accounts or doctors, so someone needs written authority for each.", kind: "practice", standing: "ours", sources: [] }),

  /* ---- who runs it, and what they may do */
  neutralPerson: fact({ says: "Someone who doesn't inherit can say no to anyone.", kind: "judgment", standing: "ours", sources: [] }),
  companyLasts: fact({ says: "A trust company doesn't die or move, and costs more.", kind: "practice", standing: "ours", sources: [] }),
  choiceForChild: fact({
    says: "Parents can name who should raise a child if neither parent can. In Florida it takes a declaration, signed with two witnesses and filed with the court clerk. In North Carolina it goes in a will. The court gives it great weight and has the last word.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("744.3046"), at: "(1)", words: "may nominate a preneed guardian of the person or property or both of the parent's minor child" }, { source: northCarolina("35A-1225"), at: "(a)", words: "such recommendation shall be a strong guide for the clerk in appointing a guardian, but the clerk is not bound by the recommendation" }, { source: florida("744.3046"), at: "(3)", words: "must file the declaration with the clerk of the court" }],
  }),
  cantBeTaken: fact({
    says: "A trust can say a share can't be promised or taken. Child support can still reach it in both states, and in Florida so can support owed to a husband or wife, or a former one.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0502"), at: "(1)", words: "A spendthrift provision is valid only if the provision restrains both voluntary and involuntary transfer" }, { source: florida("736.0503"), at: "(2)", words: "A beneficiary's child, spouse, or former spouse who has a judgment or court order" }, { source: northCarolina("36C-5-502"), at: "(a)", words: "A spendthrift provision is valid only if it restrains both voluntary and involuntary transfer" }, { source: northCarolina("36C-5-503"), at: "(b)", words: "a beneficiary's child who has a judgment or court order against the beneficiary for support or maintenance may obtain from a court an order attaching present or future distributions" }],
  }),
  upToTrustee: fact({
    says: "Most people someone owes can't force a payment that is up to the trustee. Support is the exception: in North Carolina a court can order child support paid when the trustee misused their choice. In both states child support, and in Florida alimony, may be taken from payments as they are made.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0504"), at: "(2)", words: "Compel a distribution that is subject to the trustee's discretion" }, { source: northCarolina("36C-5-504"), at: "(c)", words: "may not compel a distribution from a trust in which the beneficiary has a discretionary trust interest" }, { source: northCarolina("36C-5-504"), at: "(d)", words: "A distribution may be ordered by the court to satisfy a judgment or court order against the beneficiary for support or maintenance of the beneficiary's child" }],
  }),
  ownWithinLimits: fact({
    says: "Someone who runs their own trust can pay themselves for health, education, maintenance and support without it counting as theirs for estate tax, and both states protect it from most people they owe within that limit. Ordinary housing can count as support. They can't use it for someone the law already makes them support.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0504"), at: "(3)", words: "If the trustee's discretion to make distributions for the trustee's own benefit is limited by an ascertainable standard, a creditor may not reach" }, { source: florida("736.0814"), at: "(2)(a)", words: "except to provide for that trustee's health, education, maintenance, or support" }, { source: northCarolina("36C-8-814"), at: "(b)(2)", words: "the trustee may exercise the power in accordance with an ascertainable standard" }, { source: unitedStates(26, "2041(b)(1)(A)") }, { source: northCarolina("36C-5-504"), at: "(f)", words: "A creditor may not reach the interest of a beneficiary who is also a trustee or cotrustee" }],
  }),
  takeAnyReason: fact({
    says: "What someone can take for any reason counts as theirs for estate tax. In Florida, people they owe can reach all of it while they can take it. In North Carolina, only what they do take. A right to take a small part each year is treated more gently.",
    kind: "law", standing: "settled",
    sources: [{ source: unitedStates(26, "2041(b)(1)") }, { source: florida("736.0505"), at: "(2)", words: "the holder of a power of withdrawal is treated in the same manner as the settlor of a revocable trust to the extent of the property subject to the power" }, { source: northCarolina("36C-5-505"), at: "(b)", words: "shall be subject to the claims of the creditors of the holder only when and to the extent that the holder exercises the power" }],
  }),
  courtReplaces: fact({
    says: "If the trust doesn't say how, removing someone who won't go takes a court, and a reason. If they resign or die with nobody named next, those it is for can usually choose someone together, if all agree.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0706"), at: "(1)", words: "may request the court to remove a trustee" }, { source: northCarolina("36C-7-706"), at: "(a)", words: "may request the court to remove a trustee" }, { source: florida("736.0704"), at: "(3)(b)", words: "unanimous agreement of the qualified beneficiaries" }, { source: northCarolina("36C-7-704"), at: "(c)(2)", words: "unanimous agreement of the qualified beneficiaries" }],
  }),
  protectorAllowed: fact({
    says: "A trust can give someone who doesn't run it the power to direct or fix parts of it.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.1406"), at: "(1)", words: "the terms of a trust may grant a power of direction to a trust director" }, { source: northCarolina("36C-8A-2"), at: "(a)", words: "a power to direct or consent to a duty that would normally be required of a trustee" }],
  }),
  longRunning: fact({
    says: "A trust can carry on for generations: up to 1,000 years for one made in Florida since July 2022 (360 for one made from 2001), and with no set limit in North Carolina while whoever runs it can sell what it holds.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("689.225"), at: "(2)(f)–(g)", words: "by substituting 1,000 years in place of" }, { source: northCarolina("41-23"), at: "(e), (h)", words: "do not apply to trusts created or administered in this State" }],
  }),
  smallTrustCloses: fact({
    says: "Whoever runs a trust worth less than $50,000 can close it if it isn't worth its cost, after telling those it is for, unless the trust says otherwise.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("736.0414"), at: "(1)", words: "having a total value less than $50,000 may terminate the trust" }, { source: northCarolina("36C-4-414"), at: "(a)", words: "having a total value of less than fifty thousand dollars ($50,000) may terminate the trust" }],
  }),
  trustTaxRate: fact({
    says: "A trust that keeps its income pays the top federal rate on what is above $16,000 (2026), so income is usually paid out.",
    kind: "tax", standing: "settled",
    sources: [{ source: other("Rev. Proc. 2025-32", "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf") }],
  }),
  paidEachYear: fact({ says: "Paying out about 4% a year helps now and is likely to last for decades.", kind: "judgment", standing: "ours", sources: [] }),
  placeQuarrels: fact({ says: "Most quarrels over a family place are about its costs, whose turn it is, and when to let it go.", kind: "judgment", standing: "ours", sources: [] }),

  /* ---- after a death */
  willToClerk: fact({
    says: "In Florida, whoever has the original will gives it to the court clerk within 10 days of hearing of the death.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("732.901"), at: "(1)", words: "within 10 days after receiving information that the testator is dead" }],
  }),
  ncWillDays: fact({
    says: "In North Carolina, if the person named in the will hasn't asked to prove it within 60 days, anyone with an interest in the estate can, after giving them 10 days' notice.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("28A-2A-2"), words: "If no executor applies to have the will proved within 60 days after the death of the testator" }],
  }),
  tellAboutTrust: fact({
    says: "In Florida, whoever runs a trust that can no longer be changed has 60 days to tell those it is for. A notice of the trust also goes to the court when either of the people who made it dies.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("736.0813"), at: "(1)(b)", words: "Within 60 days after the date the trustee acquires knowledge of the creation of an irrevocable trust" }, { source: florida("736.05055"), at: "(1)", words: "the trustee must file a notice of trust with the court" }, { source: florida("733.707"), at: "(3)", words: "either alone or in conjunction with any other person" }],
  }),
  ncTellAboutTrust: fact({
    says: "In North Carolina, whoever runs a trust gives those it is for reasonable information, and a copy when asked. No number of days is set.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("36C-8-813"), at: "(a)", words: "Provide a copy of the trust instrument" }],
  }),
  keepHealthCover: fact({
    says: "Someone who loses health cover through a husband or wife has several clocks: 30 days to join a plan at their own work, 60 days from losing it to buy a Marketplace plan, and usually 60 days from losing it or the notice, whichever is later, to keep the old one. Keeping it doesn't extend the time to join Medicare.",
    kind: "law", standing: "settled",
    sources: [{ source: unitedStates(29, "1181(f)") }, { source: other("45 CFR §155.420(c)", "https://www.law.cornell.edu/cfr/text/45/155.420") }, { source: unitedStates(29, "1165") }, { source: unitedStates(42, "1395p(i)") }],
  }),
  flSmallEmployer: fact({
    says: "In Florida, keeping cover from an employer with fewer than 20 people means writing to the insurer within 63 days, then choosing and paying within 30 days of its reply.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("627.6692"), at: "(5)(d)", words: "must give written notice to the insurance carrier within 63 days after the occurrence of a qualifying event" }],
  }),
  lastWithdrawal: fact({
    says: "The rest of the withdrawal required in the year of the death still has to come out. The penalty is dropped if that is done by the end of the next year, or the tax deadline if later.",
    kind: "tax", standing: "settled",
    sources: [{ source: other("26 CFR §54.4974-1(g)(3)", "https://www.law.cornell.edu/cfr/text/26/54.4974-1") }],
  }),
  flSpouseClaims: fact({
    says: "In Florida, a husband or wife can claim furniture up to $20,000 and two cars (usually within 4 months of the court's notice), up to $18,000 to live on, and 30% of what the other left, less what they already get (within 6 months of the notice, and never more than 2 years from the death). They have 6 months from the death to choose about a home that wasn't in their name.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("732.2065"), words: "an amount equal to 30 percent of the elective estate" }, { source: florida("732.2135"), at: "(1)", words: "the date that is 2 years after the date of the decedent's death" }, { source: florida("732.401"), at: "(2)(b)", words: "The election must be made within 6 months after the decedent's death" }, { source: florida("732.402"), at: "(6)", words: "4 months after the date of service of the notice of administration" }, { source: florida("732.403"), words: "18,000" }],
  }),
  ncSpouseClaims: fact({
    says: "In North Carolina, a husband or wife can claim $60,000 to live on, a share that grows with the years married, less what they already get, or the home for life instead. The first two have to be asked for within 6 months of the court putting someone in charge. A child under 21 can claim $10,000.",
    kind: "law", standing: "settled", state: "NC",
    sources: [{ source: northCarolina("30-15"), words: "an allowance having the value of sixty thousand dollars ($60,000)" }, { source: northCarolina("30-3.1"), at: "(a)", words: "The applicable share of the Total Net Assets is as follows" }, { source: northCarolina("30-3.4"), words: "must be made within six months after the issuance of letters testamentary or letters of administration" }, { source: northCarolina("29-30"), at: "(b)", words: "may elect to take a life estate in the usual dwelling house occupied by the surviving spouse" }, { source: northCarolina("30-17"), words: "ten thousand dollars ($10,000)" }],
  }),
  turningDown: fact({
    says: "Someone can turn down what they're left, in writing, within 9 months and before accepting any of it. Moving it to their name counts as accepting, and they can't choose who gets it instead. Florida doesn't allow it for someone who owes more than they own.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "2518") }, { source: other("26 CFR §25.2518-2(d)", "https://www.law.cornell.edu/cfr/text/26/25.2518-2") }, { source: florida("739.402"), words: "insolvent" }],
  }),
  estateReturn: fact({
    says: "An estate tax return is due 9 months after the death. It is also how a husband's or wife's unused limit passes on; if none was required, there are five years.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "6075(a)") }, { source: unitedStates(26, "2010(c)(5)(A)") }, { source: other("Rev. Proc. 2022-32", "https://www.irs.gov/pub/irs-drop/rp-22-32.pdf") }],
  }),
  ownReturn: fact({
    says: "The last income tax return is due on April 15 of the year after the death. An estate or trust that earns $600 or more in a year files one of its own.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "6012(a)") }, { source: unitedStates(26, "6072(a)") }],
  }),
  insuranceUntaxed: fact({
    says: "What life insurance pays because someone died isn't usually taxed as income.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "101(a)") }],
  }),
  survivorPayments: fact({
    says: "Social Security pays $255 once, to a husband or wife or else to a child, if asked for within 2 years. It may pay monthly too, and goes back 6 months at most. A grown child whose disability began before 22 may get payments.",
    kind: "law", standing: "settled",
    sources: [{ source: other("20 CFR §404.390", "https://www.law.cornell.edu/cfr/text/20/404.390") }, { source: other("20 CFR §404.350", "https://www.law.cornell.edu/cfr/text/20/404.350") }, { source: other("20 CFR §404.392", "https://www.law.cornell.edu/cfr/text/20/404.392") }, { source: other("20 CFR §404.621", "https://www.law.cornell.edu/cfr/text/20/404.621") }],
  }),
  homeSaleTax: fact({
    says: "A husband or wife who is left can sell the home within two years of the death with up to $500,000 of gain free of tax. After that it is $250,000.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "121(b)(4)") }],
  }),
  claimsFirst: fact({
    says: "Once an estate is open and notice is published, people who are owed money usually have about 3 months to ask, and longer if they had to be sent a notice. In Florida with no notice, they have 2 years from the death.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("733.702"), at: "(1)", words: "3 months after the time of the first publication of the notice to creditors" }, { source: northCarolina("28A-14-1"), at: "(a)", words: "at least three months from the day of the first publication" }, { source: northCarolina("28A-19-3"), at: "(a)", words: "90 days after the date of the delivery or mailing of the notice" }, { source: florida("733.710"), at: "(1)", words: "2 years after the death of a person" }],
  }),
  notTheirDebts: fact({
    says: "Family usually don't owe a relative's debts from their own money, unless they signed for it too. In North Carolina, a husband or wife can owe the other's medical bills.",
    kind: "law", standing: "settled",
    sources: [{ source: other("FTC: debts and deceased relatives", "https://consumer.ftc.gov/articles/debts-and-deceased-relatives") }, { source: other("N.C. Baptist Hosps. v. Harris, 319 N.C. 347 (1987), read in summary", "https://law.justia.com/cases/north-carolina/supreme-court/1987/284pa86-0.html") }],
  }),
  halfNewValue: fact({
    says: "What someone leaves gets a new tax value on the day they die. For what a married couple owned together, usually only half does. Retirement accounts get none.",
    kind: "tax", standing: "settled",
    sources: [{ source: unitedStates(26, "1014") }, { source: unitedStates(26, "2040(b)") }],
  }),
  notMarriedShares: fact({
    says: "Two people who aren't married don't automatically get each other's half of a place they own together. The deed has to say it passes to whoever is left.",
    kind: "law", standing: "settled",
    sources: [{ source: florida("689.15"), words: "shall create a tenancy in common, unless the instrument creating the estate shall expressly provide for the right of survivorship" }, { source: northCarolina("41-71"), at: "(a)", words: "creates a tenancy in common unless a joint tenancy with right of survivorship is created" }],
  }),
  flGuardianDays: fact({
    says: "In Florida, the person named to raise a child asks the court to confirm them within 20 days.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("744.3046"), at: "(7)", words: "20 days after assumption of duties as guardian, a preneed guardian shall petition for confirmation of appointment" }],
  }),
  homeForLife: fact({
    says: "Florida's homestead protection carries on in a trust that gives the person the right to live there for life.",
    kind: "law", standing: "settled", state: "FL",
    sources: [{ source: florida("196.041"), at: "(2)", words: "beneficial interest for life" }],
  }),
  deathMonth: fact({
    says: "Social Security isn't owed for the month someone dies.",
    kind: "law", standing: "settled",
    sources: [{ source: other("20 CFR §404.311(b)", "https://www.law.cornell.edu/cfr/text/20/404.311") }],
  }),
  funeralPrices: fact({
    says: "Funeral homes must give prices by phone, and a printed list in person.",
    kind: "law", standing: "settled",
    sources: [{ source: other("16 CFR §453.2(b)", "https://www.law.cornell.edu/cfr/text/16/453.2") }],
  }),
  waitAYear: fact({ says: "Someone grieving shouldn't make a choice they can't undo for about a year.", kind: "judgment", standing: "ours", sources: [] }),

  /* ---- when someone can't manage, and running a trust */
  healthSpeaks: fact({
    says: "The person named to speak for someone's health starts when a doctor finds they can't decide for themselves, or in Florida sooner if the paper says so. Until then their own word counts.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("765.204"), at: "(1), (3)", words: "While a principal has decisionmaking capacity, the principal's wishes are controlling" }, { source: northCarolina("32A-20"), at: "(a)", words: "determine in writing that the principal lacks sufficient understanding or capacity" }],
  }),
  healthNoPapers: fact({
    says: "With no health papers signed, doctors turn to a husband or wife, then to other close family. A friend, or a partner who isn't married to them, comes later or not at all.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("765.401"), at: "(1)", words: "health care decisions may be made for the patient by any of the following individuals, in the following order of priority" }, { source: northCarolina("90-21.13"), at: "(c)", words: "The following persons, in the order indicated, are authorized to consent to medical treatment on behalf of a patient" }],
  }),
  courtChooses: fact({
    says: "With no power of attorney, someone who can act on what is only in another adult's name has to be appointed by a court.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("744.102"), at: "(9)", words: "means a person who has been appointed by the court to act on behalf of a ward's person or property" }, { source: northCarolina("35A-1203"), at: "(a)", words: "have original jurisdiction for the appointment of guardians" }],
  }),
  bankDays: fact({
    says: "A bank or brokerage has a reasonable time to accept or turn down a power of attorney. In Florida that is usually 4 business days, with the reason for a no in writing. In North Carolina it is 7 business days to accept, refuse or ask for more, for one signed before a notary.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("709.2120"), at: "(1), (3)", words: "Four days, excluding Saturdays, Sundays, and legal holidays, are presumed to be a reasonable time" }, { source: northCarolina("32C-1-120"), at: "(b)", words: "No later than seven business days after presentation of an acknowledged power of attorney" }],
  }),
  payee: fact({
    says: "A power of attorney doesn't let anyone manage someone's Social Security payments. Social Security has to appoint them as payee.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: other("20 CFR §404.2001", "https://www.law.cornell.edu/cfr/text/20/404.2001") }, { source: other("Social Security: questions from payees", "https://www.ssa.gov/payee/faqrep.htm") }],
  }),
  agentRecords: fact({
    says: "Someone using a power of attorney acts only for the person who signed it, keeps a record of everything in and out, and tries to protect that person's plan for who gets what.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("709.2114"), at: "(1)", words: "Must keep a record of all receipts, disbursements, and transactions made on behalf of the principal" }, { source: florida("709.2114"), at: "(1)(a)4", words: "Must attempt to preserve the principal's estate plan" }, { source: northCarolina("32C-1-114"), at: "(b)", words: "Keep a record of all receipts, disbursements, and transactions made on behalf of the principal" }],
  }),
  agentEnds: fact({
    says: "A power of attorney ends when the person who signed it dies.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("709.2109"), at: "(1)(a)", words: "The principal dies" }, { source: northCarolina("32C-1-110"), at: "(a)(1)", words: "The principal dies" }],
  }),
  trustApart: fact({
    says: "Whoever runs a trust keeps its property apart from their own, in the trust's name, with records of everything.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("736.0810"), at: "(1)–(3)", words: "A trustee shall keep trust property separate from the trustee's own property" }, { source: northCarolina("36C-8-810"), at: "(a)–(c)", words: "A trustee shall keep trust property separate from the trustee's own property" }],
  }),
  noDealing: fact({
    says: "If whoever runs a trust deals with it for themselves, those it is for can usually have that undone. A deal with their close family or business is presumed to be the same.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("736.0802"), at: "(2)–(3)", words: "is voidable by a beneficiary affected by the transaction" }, { source: northCarolina("36C-8-802"), at: "(b)–(c)", words: "without regard to whether the transaction is fair to the beneficiary" }],
  }),
  yearlyAccount: fact({
    says: "Once a trust can't be changed, Florida asks whoever runs it for an account to those it is for at least once a year. North Carolina asks for information at reasonable intervals, and a full report every year is enough.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("736.0813"), at: "(1)(d)", words: "to each qualified beneficiary at least annually" }, { source: northCarolina("36C-8-813"), at: "(a)(1), (b)(2)", words: "by a report sent at least annually" }],
  }),
  investWithCare: fact({
    says: "Whoever runs a trust has to invest it as a careful investor would, looking at the whole of it and at what it is for, unless the trust says otherwise.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("518.11"), at: "(1)(a)", words: "as a prudent investor would considering the purposes, terms, distribution requirements, and other circumstances of the trust" }, { source: northCarolina("36C-9-901"), words: "to comply with the prudent investor rule" }],
  }),
  fairPay: fact({
    says: "Whoever runs a trust can be paid for it. If the trust doesn't say how much, state law does: in Florida, what is reasonable.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("736.0708"), at: "(1)", words: "a trustee is entitled to compensation that is reasonable under the circumstances" }, { source: northCarolina("36C-7-708"), at: "(a)", words: "If the terms of a trust do not specify the trustee's compensation" }],
  }),
  canResign: fact({
    says: "Whoever runs a trust can stop, with at least 30 days' notice to those it is for.",
    kind: "law", standing: "settled", checked: "2026-12-27",
    sources: [{ source: florida("736.0705"), at: "(1)(a)", words: "Upon at least 30 days' notice to the qualified beneficiaries" }, { source: northCarolina("36C-7-705"), at: "(a)(1)", words: "Upon at least 30 days' notice in writing to the qualified beneficiaries" }],
  }),
  trustReturn: fact({
    says: "A trust that goes by the calendar year files its return, and sends each person their Schedule K-1, by April 15.",
    kind: "tax", standing: "settled", checked: "2026-12-27",
    sources: [{ source: other("IRS: Form 1041 instructions", "https://www.irs.gov/instructions/i1041") }],
  }),
  firstDays: fact({
    says: "What a trust pays out in the first 65 days of a year can be counted as paid the year before, if whoever runs it chooses that on the return.",
    kind: "tax", standing: "settled", checked: "2026-12-27",
    sources: [{ source: unitedStates(26, "663(b)") }],
  }),
  secondLook: fact({ says: "Accounts kept by one person should be seen by another.", kind: "judgment", standing: "ours", sources: [] }),
  tryItFirst: fact({ says: "Something nobody has tried usually has a gap in it.", kind: "judgment", standing: "ours", sources: [] }),
  readAgain: fact({ says: "Papers should be read again by an attorney about every three years, and after a move or a big change.", kind: "practice", standing: "ours", sources: [] }),
} satisfies Record<string, Fact>;

export type FactId = keyof typeof ALL;
export const FACTS: Record<FactId, Fact> = ALL;
/** How a fact is cited to an attorney. */
export const cites = (ids: FactId[]) => [...new Set(ids.flatMap((id) => FACTS[id].sources.map((x) => `${x.source.cite}${x.at ?? ""}`)))];
