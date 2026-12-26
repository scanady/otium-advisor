# The estate rules

<!-- Printed by `npm run rules` from packages/engine/src/rules. Change the rules there, never here. -->

[← Back to the estate playbook](estate-playbook.md)

What Kumiren Estate suggests, and the facts each suggestion rests on, as records the app itself runs on. The pages, the to-do list, the attorney's questions and the drafted papers all read the same records. **No attorney has reviewed any of them.** So far this covers one topic, what goes in a trust. The rest is still in the [playbook](estate-playbook.md).

- When more than one rule fits, the one that takes the others' place wins. A test tries every kind of thing, owner and state, and fails unless exactly one is left.
- Words quoted from a statute are checked against the copy in `packages/engine/law`. `npm run law` compares those copies with what Florida and North Carolina publish today.

## What goes in a trust

| Rule | Suggests | Takes the place of | Rests on |
|---|---|---|---|
| `planned` | Something they plan to buy: buy it in the trust's name. | – | 17, 18, 19 |
| `planned-fl` | Real estate a married couple plans to buy in Florida: ask, then buy it in the trust's name. | `planned` | 1, 2, 3, 17 |
| `planned-nc` | Real estate a married couple plans to buy in North Carolina: ask whether to buy it in both names first, then deed it to the trust. | `planned` | 6, 7, 8, 19 |
| `planned-unknown` | Real estate a married couple plans to buy, with no state given: say so, and ask whose name to buy it in. | `planned` | 2, 3, 6, 7, 8, 17 |
| `planned-home-fl` | The Florida home a married couple plans to live in next: buy it in both names, like the one they live in now. | `planned` | 1, 2, 9, 10 |
| `home` | A home: put it in now, by a new deed. | – | 17, 19 |
| `home-fl` | A Florida home owned any other way: put it in now, with a deed worded to keep the homestead protections. | `home` | 10, 9, 17 |
| `home-fl-couple` | A Florida home a married couple owns together: leave it, and whoever is left moves it in. | `home`, `home-fl` | 1, 2, 9 |
| `property` | Real estate that isn't their home: put it in now, by a new deed. | – | 17, 18, 19 |
| `property-fl` | Real estate a married couple owns together in Florida, other than their home: ask, then put it in. | `property` | 1, 2, 3, 17, 18 |
| `land-nc` | Real estate a married couple owns together in North Carolina: put it in now, with the statement the law allows in the deed. | `property`, `home` | 6, 7, 17, 19 |
| `property-unknown` | Real estate a married couple owns together, with no state given: say so, and ask before putting it in. | `property` | 2, 3, 6, 7, 8, 17 |
| `business` | A business: put it in now, once its own agreement allows it. | – | 20, 17 |
| `things` | Other things worth listing: assign them to the trust in writing. | – | 17 |
| `retirement` | A retirement account: never moved. By its form, the other person first, then the trust. | – | 11, 12, 13, 15 |
| `hsa` | A health savings account: never moved, and never to the trust. By its form, a husband or wife first, then a person or a charity. | `retirement` | 14 |
| `policy` | Life insurance: by its form, to the trust. | – | 15, 18 |
| `investments` | An investment account: put it in now. | – | 17, 16 |
| `investments-fl` | An investment account a married couple in Florida owns together. If part of the trust locks at the first death: ask, then put it in. If nothing locks: keep both names, and name the trust on it for after them both. | `investments` | 1, 2, 3, 4, 18 |
| `lump` | Savings given as one total: list the accounts first. | – | – |
| `cash` | Everyday cash: left out for a couple, put in for one person. | – | 21, 17 |
| `cash-fl` | A bank account a married couple in Florida owns together: keep both names, and make it payable to the trust after them both. | `cash` | 1, 2, 3, 5, 21 |

## The facts

| | Fact | Standing | Source | Last read |
|---|---|---|---|---|
| 1 | In Florida, what a married couple owns together can be owned as one (by the entirety). It passes to whoever is left. | Settled, Florida | [Fla. Stat. §689.15](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0689/Sections/0689.15.html); [Fla. Stat. §655.79(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.79.html) | 2026-12-26 |
| 2 | In Florida, what a married couple owns as one can't be reached for what only one of them owes. This is court-made law. | Settled, Florida | [Beal Bank, SSB v. Almand & Assocs., 780 So. 2d 45 (Fla. 2001), as described in the Florida Bar Journal](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida) | 2026-12-26 |
| 3 | Florida courts disagree about whether that protection lasts once the couple moves the thing into their joint trust. | **Courts disagree**, Florida | [Fla. Bar J., “Turning Straw Into Gold”](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida); [In re Romagnoli, 631 B.R. 807 (kept it), as described there](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida) | 2026-12-26 |
| 4 | In Florida, an investment account can stay owned by a married couple as one and still name who gets it after them both. | Settled, Florida | [Fla. Stat. §711.502](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0711/Sections/0711.502.html); [Fla. Stat. §711.505](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0711/Sections/0711.505.html) | 2026-12-26 |
| 5 | In Florida, a bank account in two names can be payable on death to someone else once both have died, if it has a right of survivorship. | Settled, Florida | [Fla. Stat. §655.82(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.82.html); [Fla. Stat. §655.82(4)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.82.html) | 2026-12-26 |
| 6 | In North Carolina, real estate a married couple owns as one can't be reached for what only one of them owes. | Settled, North Carolina | [N.C.G.S. §41-56](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-56.html); [N.C.G.S. §41-60(a)(1)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-60.html) | 2026-12-26 |
| 7 | In North Carolina, that protection carries on after they deed it into their joint trust, while they are married, both benefit from the trust and it still holds the property. It ends when one of them dies, and the deed can say the law applies. | Settled, North Carolina | [N.C.G.S. §41-65(a)–(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html); [N.C.G.S. §41-65(f)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html) | 2026-12-26 |
| 8 | North Carolina's rule is written for property the couple already owned as one and then deeded in. We found nothing that clearly covers a place bought in the trust's name. | **The law doesn't clearly say**, North Carolina | [N.C.G.S. §41-65(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html) | 2026-12-26 |
| 9 | Florida limits who a married person, or a parent of a child under 18, can leave their home to, in a will or in a trust they can cancel. | Settled, Florida | [Fla. Stat. §732.4015(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.4015.html); [Fla. Stat. §736.1109(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.1109.html) | 2026-12-26 |
| 10 | Florida's homestead tax exemption needs legal title, or beneficial title in equity, so the deed and the trust have to be worded to keep it. | Settled, Florida | [Fla. Stat. §196.031(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0196/Sections/0196.031.html) | 2026-12-26 |
| 11 | Moving a retirement account into a trust while its owner lives counts as taking it all out. | Settled | [26 U.S.C. §408(d)](https://www.law.cornell.edu/uscode/text/26/408); [26 U.S.C. §402(a)](https://www.law.cornell.edu/uscode/text/26/402) | 2026-12-26 |
| 12 | A husband or wife can treat an inherited retirement account as their own. Most other people must empty it within ten years, and a child of the owner has longer. | Settled | [26 U.S.C. §401(a)(9)](https://www.law.cornell.edu/uscode/text/26/401); [IRS Publication 590-B](https://www.irs.gov/publications/p590b) | 2026-12-26 |
| 13 | Most plans at work must pay the husband or wife unless they agree in writing to someone else. | Settled | [29 U.S.C. §1055(c)(2)](https://www.law.cornell.edu/uscode/text/29/1055) | 2026-12-26 |
| 14 | A husband or wife who gets a health savings account keeps it as one. For anyone else it ends that day, and all of it is their income that year. A trust counts as anyone else. | Settled | [26 U.S.C. §223(f)(8)](https://www.law.cornell.edu/uscode/text/26/223) | 2026-12-26 |
| 15 | In Florida, life insurance and retirement accounts can be paid to the trustee of a living trust. | Settled, Florida | [Fla. Stat. §733.808(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0733/Sections/0733.808.html) | 2026-12-26 |
| 16 | A trust you can cancel is taxed as you, so an account in its name can keep your Social Security number. | Settled | [26 CFR §1.671-4(b)](https://www.law.cornell.edu/cfr/text/26/1.671-4) | 2026-12-26 |
| 17 | What one person owns alone, with nobody named on it, usually goes through court when they die, and land in another state through that state's court. | Practice or our own view | – | 2026-12-26 |
| 18 | A trust controls only what is in it or is paid to it. Only that can be locked at the first death. | Practice or our own view | – | 2026-12-26 |
| 19 | A lender and an insurer should hear about a new deed first. | Practice or our own view | – | 2026-12-26 |
| 20 | A business's own agreement may limit who can own a share. | Practice or our own view | – | 2026-12-26 |
| 21 | Whoever is left needs money they can reach the same day. | Practice or our own view | – | 2026-12-26 |
