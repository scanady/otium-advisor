# The estate rules

<!-- Printed by `npm run rules` from packages/engine/src. Change the advice there, never here. -->

[← Back to the estate playbook](estate-playbook.md)

Everything Kumiren Estate can suggest, and the facts each suggestion rests on. This page is printed by running the app's own advice for made-up households of every shape (Alex, Jordan, Sky and the others), so it can't say something the app doesn't. Why the advice was built this way is in the [playbook](estate-playbook.md).

**No attorney has reviewed any of it.**

- **Rests on** gives the number of each [fact](#the-facts). "Our view" means nothing backs it but common sense and practice.
- Words quoted from a Florida or North Carolina statute are checked against the copy in `packages/engine/law`. `npm run law` compares those copies with what each state publishes today.

## Will or trust, and which kind

| Suggestion | Rests on |
|---|---|
| Set up a living trust that becomes a long-term trust for your family | 18, 19, 23, 28, 29, 30, 31, 34, 39, 40, 45 |
| Set up a living trust that hands over when they're ready | 18, 19, 23, 28, 29, 30, 31, 33, 39, 40 |
| You don't need a trust. Two good wills will do | 18, 19, 30, 31, 32, 39, 40 |

**What makes a trust worth having.** One that is enough on its own, or any two.

| When | Enough on its own | Rests on |
|---|---|---|
| Kit is under 18 | Enough | 28 |
| Ellis gets SSI or Medicaid | Enough | 29 |
| There are children from another relationship | Enough | 19 |
| You want the cabin kept | Enough | 31 |
| You want what they get protected | Enough | 39, 40 |
| You own property in North Carolina | Counts | 18 |
| You want to stay out of court | Counts | 18 |

**Other kinds of trust**

| Kind | What we say | Rests on |
|---|---|---|
| Life insurance trust | Keeps a policy out of federal estate tax. You're well below the limit, so it adds cost for nothing. | 25 |
| Bypass trust | The older way to lock a share at the first death. A marital trust usually does better for tax: with a choice made on an estate tax return, what it holds gets a new tax value at the second death too. | 25, 26, 27 |
| Special needs trust | Yes, for Ellis, whichever plan you choose. It holds their share without ending their benefits. | 29 |
| Asset protection trust | Meant to shield you from your own creditors. Most states, Florida and North Carolina among them, let creditors reach a trust you made for yourself. | 24 |
| Charitable trust | Ask, since giving matters to you. The simplest start is naming the charity on a retirement account: it owes no income tax on it. | 32 |
| A trust you can never change, made today | Gives up control now, to save a tax you won't owe. | 25 |

## What goes in a trust

When more than one rule fits, the one that takes the others' place wins. A test tries every kind of thing, owner and state, and fails unless exactly one is left.

| Rule | Suggests | Takes the place of | Rests on |
|---|---|---|---|
| `planned` | Something they plan to buy: buy it in the trust's name. | – | 18, 19, 20 |
| `planned-fl` | Real estate a married couple plans to buy in Florida: ask, then buy it in the trust's name. | `planned` | 1, 2, 3, 18 |
| `planned-nc` | Real estate a married couple plans to buy in North Carolina: ask whether to buy it in both names first, then deed it to the trust. | `planned` | 6, 7, 8, 20 |
| `planned-unknown` | Real estate a married couple plans to buy, with no state given: say so, and ask whose name to buy it in. | `planned` | 2, 3, 6, 7, 8, 18 |
| `planned-home-fl` | The Florida home a married couple plans to live in next: buy it in both names, like the one they live in now. | `planned` | 1, 2, 9, 10 |
| `home` | A home: put it in now, by a new deed. | – | 18, 20 |
| `home-fl` | A Florida home owned any other way: put it in now, with a deed worded to keep the homestead protections. Married, or with a child under 18: ask first. | `home` | 9, 10, 18, 70 |
| `home-fl-couple` | A Florida home a married couple owns together: leave it, and whoever is left moves it in. | `home`, `home-fl` | 1, 2, 9 |
| `property` | Real estate that isn't their home: put it in now, by a new deed. | – | 18, 19, 20 |
| `property-fl` | Real estate a married couple owns together in Florida, other than their home: ask, then put it in. | `property` | 1, 2, 3, 18, 19 |
| `land-nc` | Real estate a married couple owns together in North Carolina: put it in now, with the statement the law allows in the deed. | `property`, `home` | 6, 7, 18, 20 |
| `property-unknown` | Real estate a married couple owns together, with no state given: say so, and ask before putting it in. | `property` | 2, 3, 6, 7, 8, 18 |
| `business` | A business: put it in now, once its own agreement allows it. | – | 18, 21 |
| `things` | Other things worth listing: assign them to the trust in writing. | – | 18 |
| `retirement` | A retirement account: never moved. By its form, the other person first, then the trust. | – | 11, 12, 14, 16 |
| `hsa` | A health savings account: never moved, and never to the trust. By its form, a husband or wife first, then a person or a charity. | `retirement` | 15 |
| `policy` | Life insurance: by its form, to the trust. | – | 16, 19 |
| `investments` | An investment account: put it in now. | – | 17, 18 |
| `investments-fl` | An investment account a married couple in Florida owns together. If part of the trust locks at the first death: ask, then put it in. If nothing locks: keep both names, and name the trust on it for after them both. | `investments` | 1, 2, 3, 4, 19 |
| `lump` | Savings given as one total: list the accounts first. | – | Our view |
| `cash` | Everyday cash: left out for a couple, put in for one person. | – | 18, 22 |
| `cash-fl` | A bank account a married couple in Florida owns together: keep both names, and make it payable to the trust after them both. | `cash` | 1, 2, 3, 5, 22 |

## Who runs it

| Job | What it is | Do we suggest someone | Rests on |
|---|---|---|---|
| When you've both died | Runs the trust: pays the bills, invests, and pays people what the terms allow. | We do | 36 |
| If they can't, or can't go on | This trust could run for longer than anyone you know will live. | We do | 36, 37 |
| Money, if neither of you can manage | Pays the bills and looks after what you own while neither of you can. Without papers, the family may have to ask a court. | We do | 35 |
| Health, if the other can't speak for you | Speaks to the doctors and says what you'd want. | Never: it's theirs to choose | 35 |
| Who raises Kit | If neither parent can. A court has the last word, and gives your choice great weight. | Never: it's theirs to choose | 38 |
| And if they can't | Name someone, not a couple: couples can part. | Never: it's theirs to choose | 38 |

## The terms

| Term | Suggested | Or | Rests on |
|---|---|---|---|
| What whoever is left gets | All the income, and more if they need it | Everything, with no strings | 19, 26, 27 |
| Something for the family at the first death | Nothing until you've both died | 10% of the savings; 30% of the savings | Our view |
| How Ellis's share is held | In a special needs trust | The same as everyone else | 29 |
| What Sky and Kit are paid every year | About 4% of it | About 3% of it; About 6% of it; Nothing regular | 47, 48 |
| When they want more than that | They ask, and someone independent agrees | They decide, for health, school, a home and living costs; They decide, for any reason | 39, 40, 41, 42 |
| Whether you say what it's for | No. It's their money | Health, school, a home and living costs; Only a list you write | 40 |
| Who decides how it's invested | They do, from 30 | A professional adviser they can change; Whoever runs the trust | 44 |
| Who can replace whoever runs it | They can, for someone else independent | Only the person you name to fix it; Only a court | 43 |
| Money to keep the cabin going | About 30 years | About 10 years; Nothing | 49 |
| When the cabin can be sold | If all agree, or nobody uses it for three years | Only if all agree; If anyone wants to | 31, 49 |
| Where that money goes | The family, in the same shares | A cause you choose; Half and half | Our view |
| If one of them has died | Their own children | The others | Our view |
| How it ends | It carries on for their children | They choose, in their own will; It's shared out and closed | 45, 46 |
| Who can fix it later | Someone you name, within limits | Only a court | 44 |
| When they own it outright | A third at 25, 30 and 35 | A third at 30, 35 and 40; All of it at 30 | 34 |
| Whether you say what it's for | Health, school, a home and living costs | No. It's their money; Only a list you write | 40 |

## What if

What the figures assume. All of it is our view, and none of it comes from a law.

| What | Assumed |
|---|---|
| Under this for each person, yearly costs eat a trust that carries on | $250,000 |
| The oldest age by which a trust that finishes has handed everything over | Age 35 |
| How much of the estate tax limit counts as near it | 80% |
| The first death of a couple, without a freedom plan | Age 82 |
| The second, without a freedom plan | Age 90 |
| The death of one person, without a freedom plan | Age 88 |
| What savings earn a year above inflation, without a freedom plan | 3% |
| What wears down life insurance's fixed payment, without a freedom plan | 3% |
| How much of the couple's spending whoever is left goes on with, without a freedom plan | 80% |
| A year of care, when they try it | $120,000 |
| How long that care lasts | 4 years |
| How long after getting it someone divorces, when they try it | 8 years |
| How long the plan is followed after the last death | 30 years |
| What a trust costs a year with a person in charge | 0.5% |
| What it costs with a trust company in charge | 1% |
| What a place costs to run a year, as a share of its value, until they say | 3% |

## After a death

| When | Step | By | Rests on |
|---|---|---|---|
| The first few days | Ask someone to be with you | – | Our view |
| The first few days | If it happened at home, call hospice, or 911 | – | Our view |
| The first few days | Choose a funeral home, and look for any wishes | – | 72 |
| The first few days | Keep the house and any pets looked after | – | Our view |
| The first two weeks | Ask the funeral home for about 11 certified copies of the death certificate | – | Our view |
| The first two weeks | Find Alex's will and the trust | Within 10 days of hearing; Within 60 days | 50, 51 |
| The first two weeks | Call the estate attorney | – | 59 |
| The first two weeks | Check that Social Security knows | – | 71 |
| The first two weeks | Call Alex's work, if Alex was still working | – | Our view |
| The first two weeks | Check your own health insurance | From 30 days after it ends | 54, 55 |
| The first two weeks | Keep Alex's phone and email working | – | Our view |
| The first two weeks | Tell the banks and a credit bureau | – | 66 |
| The first three months | Before you claim or move anything, decide whether to turn any of it down | Within 9 months | 59 |
| The first three months | Claim the life insurance | – | 62 |
| The first three months | Write down what everything was worth that day | – | 67 |
| The first three months | Have the attorney divide the trust | – | 19 |
| The first three months | Tell Sky, Kit and Ellis about the trust in writing | Within 60 days | 52, 53 |
| The first three months | Move Alex's retirement accounts to your name | – | 12, 13 |
| The first three months | Move Alex's health savings account to your name | – | 15 |
| The first three months | Ask Social Security what you can get | Within 2 years, for the $255 | 63 |
| The first three months | Ask what the law sets aside for you | Ask within 4 months; 6 months from the court's letter | 57, 58 |
| The first year | Ask whether to file an estate tax return, even if no tax is due | Within 9 months | 25, 26, 27, 60 |
| The first year | File Alex's last income tax return | By April 15 next year | 61 |
| The first year | Ask the attorney about moving Home into your part of the trust | – | 9, 10, 18, 70 |
| The first year | Bring your own papers up to date | – | Our view |
| The first year | Look at what you have to live on | – | Our view |
| What can wait | Moving, selling the house, or lending money | 2 years, for the larger tax break | 64, 73 |
| What can wait | Going through belongings | – | Our view |
| What can wait | Anyone selling you something | – | 73 |
| The first few days | Make sure Kit is with someone they know and trust | Within 20 days | 38, 69 |
| The first three months | Ask for Savings to be paid to the trust | – | 4, 5 |
| The first year | Pay what's owed, then hand things over | – | 65 |
| The first year | Agree how the cabin will be shared | – | 49 |
| The first year | Ask before paying Ellis anything | – | 29 |
| The first three months | Open the court process for what needs it | – | 18 |
| The first three months | Ask whether this year's withdrawal was taken | By December 31 | 56 |
| The first three months | Check who owns Home and the cabin now | – | 68 |

## If someone can't manage

| When | Step | Rests on |
|---|---|---|
| The first few days | Take the health papers to the hospital, and speak for them | 74, 75 |
| The first few days | Find the power of attorney for money | 76 |
| The first few days | Don't move or sell anything yet | Our view |
| The first month | Show the power of attorney to each bank and firm | 35, 77 |
| The first month | Go on running the trust | 19 |
| The first month | List every bill, and keep the insurance paid | Our view |
| The first month | Ask Social Security to pay someone for them | 78 |
| The first month | Call their work, if they were working | Our view |
| The first month | Look for cover that pays for care | Our view |
| For as long as it lasts | Write down everything that comes in and goes out | 79 |
| For as long as it lasts | Keep their money apart from yours | 79 |
| For as long as it lasts | Leave who gets what alone | 79 |
| For as long as it lasts | Show someone else the accounts once a year | 89 |
| For as long as it lasts | Get help for yourself | Our view |
| When it ends | If they recover, hand it back | Our view |
| When it ends | If they die, stop using any power of attorney that day | 80 |

## Running the trust each year

| When | Step | Rests on |
|---|---|---|
| Before you pay anyone | Read the trust twice, and the family letter once | Our view |
| Before you pay anyone | Give it accounts of its own | 81 |
| Before you pay anyone | Write one page on how it's invested | 84 |
| Before you pay anyone | Never buy from it, sell to it or borrow from it yourself | 82 |
| January to April | Ask the tax preparer whether to pay more out for last year | 47, 88 |
| January to April | File the trust's own tax return | 61, 87 |
| Once a year, in a month you choose | Send the year's account to Sky, Kit and Ellis | 83 |
| Once a year, in a month you choose | Work out the regular payment for Sky and Kit | 48 |
| Once a year, in a month you choose | Go over what Ellis needs | 29 |
| Once a year, in a month you choose | Check the investments against your page | 84 |
| Once a year, in a month you choose | Settle the year for the cabin | 49 |
| Once a year, in a month you choose | Pay yourself, and write down what for | 85 |
| Once a year, in a month you choose | Have someone else go through the accounts | 89 |
| Before December 31 | Take what has to come out of any inherited retirement account | 12, 13 |
| Before December 31 | Ask the tax preparer what to do before the year ends | Our view |
| When someone asks for money | Get it in writing: how much, and by when | Our view |
| When someone asks for money | Read what the trust says about it | 40 |
| When someone asks for money | If it's for Ellis, never pay Ellis directly | 29 |
| When someone asks for money | Answer within two weeks, and keep a note of why | Our view |
| When to get help, or stop | Call the attorney before you act, if there's a quarrel | Our view |
| When to get help, or stop | Hand over to the trust company when it's too much | 86 |
| Once a year, in a month you choose | Check whether a share is due to be handed over | 34 |

## Practice runs and outside checks

| Kind | What | Again after | Rests on |
|---|---|---|---|
| Practice run | Ask Robin to find everything without you | 12 months | 90 |
| Practice run | Swap who pays the bills for a month | 24 months | 90 |
| Practice run | Read After a death aloud with each other | 24 months | 90 |
| Practice run | Try a hard request on Robin | 36 months | 40, 90 |
| Outside check | Ask your main bank to accept the power of attorney | 36 months | 77, 90 |
| Outside check | See the trust's name on every statement and deed | 12 months | 19, 81 |
| Outside check | Have an attorney read your papers again | 36 months | 91 |
| Outside check | Ask a tax preparer what this plan would cost in tax | 36 months | 60, 67 |
| Outside check | Ask your insurer whose names are on the policy | 12 months | 20 |

## What only an attorney can answer

| Question | Rests on |
|---|---|
| Our home is in Florida. When and how can it go into the trust, and does either of us have to sign away a right first? | 1, 2, 9 |
| Can the deed for the cabin in North Carolina say it is held under G.S. 41-65, so we keep the protection married owners have? | 6, 7, 18, 20 |
| What does the business's own agreement say about a trust owning a share, and about my death? | 18, 21 |
| How should the trust be named on retirement accounts, when most of it must come out within 10 years? | 11, 12, 14, 16 |
| We own Brokerage together as a married couple. Would moving it into the trust lose the protection from what only one of us owes, and is there a better way? | 1, 2, 3, 4, 19 |
| When the first of us dies, does a marital trust fit? Which election or tax return does it need, and does it change if one of us isn't a U.S. citizen? | 26, 27 |
| Can the trust be divided by value at the first death, so that the cabin is in the locked part? | 19 |
| There are children from another relationship. How do we make sure each side is treated as we intend? | Our view |
| Who prepares and records the deed in North Carolina? | 18 |
| How should the special needs trust for Ellis be written? | 29 |
| How much can each person decide about their own share (payments, investing, replacing the trustee) before it stops being protected? | 40, 41, 42 |
| How long may it run, and which state's law should govern it? | 45 |
| What have we missed? | Our view |
| Could federal estate tax reach us if this grows for decades, and what would you change now? | 25 |
| Our home is in Florida. How do we keep its homestead protection and tax cap? | 9, 10, 18, 70 |
| We aren't married. What does each of us lose by law, and what must be in writing? | 30 |
| We own the cabin in Florida together as a married couple. Would a deed to the trust lose the protection from what only one of us owes? | 1, 2, 3, 18, 19 |
| Do we lose any protection from creditors by moving our home into a trust? | 18, 20 |

## The facts

|  | Fact | Standing | Source | Last read |
|---|---|---|---|---|
| 1 | In Florida, what a married couple owns together can be owned as one (by the entirety). It passes to whoever is left. A bank account can be, even when one of them opened it alone. | Settled, Florida | [Fla. Stat. §689.15](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0689/Sections/0689.15.html); [Fla. Stat. §655.79(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.79.html); [Loumpos v. Bank One, No. SC2024-1256 (Fla. Dec. 11, 2025)](https://flcourts-media.flcourts.gov/content/download/2482383/opinion/Opinion_SC2024-1256.pdf) | 2026-12-26 |
| 2 | In Florida, most people one of them owes can't reach what a married couple owns as one. The IRS, and anyone they both owe, still can. This is court-made law. | Settled, Florida | [Beal Bank, SSB v. Almand & Assocs., 780 So. 2d 45 (Fla. 2001), as described in the Florida Bar Journal](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida); [United States v. Craft, 535 U.S. 274 (2002)](https://www.law.cornell.edu/supremecourt/text/535/274) | 2026-12-26 |
| 3 | Florida courts disagree about whether that protection lasts once the couple moves the thing into their joint trust. | **Courts disagree**, Florida | [Fla. Bar J., “Turning Straw Into Gold”](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida); [In re Romagnoli, 631 B.R. 807 (kept it), as described there](https://www.floridabar.org/the-florida-bar-journal/turning-straw-into-gold-a-comprehensive-guide-to-tenants-by-the-entirety-in-florida) | 2026-12-26 |
| 4 | In Florida, an investment account can stay owned by a married couple as one and still name who gets it after them both. | Settled, Florida | [Fla. Stat. §711.502](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0711/Sections/0711.502.html); [Fla. Stat. §711.505](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0711/Sections/0711.505.html) | 2026-12-26 |
| 5 | In Florida, a bank account in two names can be payable on death to someone else once both have died, if it has a right of survivorship. | Settled, Florida | [Fla. Stat. §655.82(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.82.html); [Fla. Stat. §655.82(4)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0655/Sections/0655.82.html) | 2026-12-26 |
| 6 | In North Carolina, most people one of them owes can't reach real estate a married couple owns as one. The IRS, and anyone they both owe, still can. | Settled, North Carolina | [N.C.G.S. §41-56](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-56.html); [N.C.G.S. §41-60(a)(1)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-60.html); [United States v. Craft, 535 U.S. 274 (2002)](https://www.law.cornell.edu/supremecourt/text/535/274) | 2026-12-26 |
| 7 | In North Carolina, that protection carries on after they deed it into their joint trust, or half each into two trusts, while they are married, both benefit and the trust still holds it. It ends when one of them dies, and the deed can say the law applies. | Settled, North Carolina | [N.C.G.S. §41-65(a)–(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html); [N.C.G.S. §41-65(f)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html) | 2026-12-26 |
| 8 | North Carolina's rule is written for property the couple already owned as one and then deeded in. We found nothing that clearly covers a place bought in the trust's name. | **The law doesn't clearly say**, North Carolina | [N.C.G.S. §41-65(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-65.html) | 2026-12-26 |
| 9 | Florida limits who a married person, or a parent of a child under 18, can leave their home to, in a will or in a trust they can cancel. | Settled, Florida | [Fla. Stat. §732.4015(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.4015.html); [Fla. Stat. §736.1109(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.1109.html) | 2026-12-26 |
| 10 | Florida's homestead tax exemption needs legal title, or beneficial title in equity, so the deed and the trust have to be worded to keep it. | Settled, Florida | [Fla. Stat. §196.031(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0196/Sections/0196.031.html) | 2026-12-26 |
| 11 | A retirement account can't be owned by a trust while its owner lives. Moving one means taking the money out, which is taxed. | Settled | [26 U.S.C. §408(d)](https://www.law.cornell.edu/uscode/text/26/408); [26 U.S.C. §402(a)](https://www.law.cornell.edu/uscode/text/26/402) | 2026-12-26 |
| 12 | A husband or wife named alone on the form can treat an inherited retirement account as their own, but not when the form names a trust. Most other people, grown children included, must empty it by the end of the tenth year after the death. The owner's child has until ten years after turning 21, and someone disabled, chronically ill, or no more than ten years younger may have longer. | Settled | [26 U.S.C. §401(a)(9)](https://www.law.cornell.edu/uscode/text/26/401); [IRS Publication 590-B](https://www.irs.gov/publications/p590b); [26 CFR §1.408-8(c)](https://www.law.cornell.edu/cfr/text/26/1.408-8); [26 CFR §1.401(a)(9)-4(e)](https://www.law.cornell.edu/cfr/text/26/1.401(a)(9)-4) | 2026-12-26 |
| 13 | If the owner had already reached the age for yearly withdrawals, whoever inherits usually has to go on taking money out every year too. | Settled | [26 CFR §1.401(a)(9)-5(d)(1)](https://www.law.cornell.edu/cfr/text/26/1.401(a)(9)-5) | 2026-12-26 |
| 14 | Most private employers' plans must pay the husband or wife, unless they agree to someone else in writing, in front of a notary or someone from the plan. Government plans, and many church plans, have their own rules and may pay whoever the form names. | Settled | [29 U.S.C. §1055(c)(2)](https://www.law.cornell.edu/uscode/text/29/1055); [29 U.S.C. §1003(b)](https://www.law.cornell.edu/uscode/text/29/1003); [5 U.S.C. §8433(e)](https://www.law.cornell.edu/uscode/text/5/8433) | 2026-12-26 |
| 15 | A husband or wife named on its form keeps a health savings account as one. For anyone else, a trust included, it ends that day and is their income that year, less the owner's medical bills they pay within a year. If it goes to the estate, it is taxed on the owner's last return. | Settled | [26 U.S.C. §223(f)(8)](https://www.law.cornell.edu/uscode/text/26/223) | 2026-12-26 |
| 16 | In Florida, life insurance and retirement accounts can be paid to the trustee of a living trust. | Settled, Florida | [Fla. Stat. §733.808(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0733/Sections/0733.808.html) | 2026-12-26 |
| 17 | A trust you can cancel is taxed as you, so an account in its name can keep your Social Security number. | Settled | [26 CFR §1.671-4(b)](https://www.law.cornell.edu/cfr/text/26/1.671-4) | 2026-12-26 |
| 18 | What one person owns alone, with nobody named on it, usually goes through court when they die, and land in another state through that state's court. | Practice or our own view | – | – |
| 19 | A trust controls only what is in it or is paid to it. Only that can be locked at the first death. | Practice or our own view | – | – |
| 20 | A lender and an insurer should hear about a new deed first. | Practice or our own view | – | – |
| 21 | A business's own agreement may limit who can own a share. | Practice or our own view | – | – |
| 22 | Whoever is left needs money they can reach the same day. | Practice or our own view | – | – |
| 23 | What is in a trust you can cancel is still yours: your creditors can reach it, except what the law would protect anyway, and its income is taxed as yours. | Settled | [Fla. Stat. §736.0505(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0505.html); [N.C.G.S. §36C-5-505](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-505.html); [26 U.S.C. §676](https://www.law.cornell.edu/uscode/text/26/676) | 2026-12-26 |
| 24 | In Florida and North Carolina, your creditors can reach what a trust you made could pay to you, even one you can't cancel. Some trusts made for a husband or wife are treated differently. | Settled | [Fla. Stat. §736.0505(1)(b)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0505.html); [N.C.G.S. §36C-5-505(a)(2)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-505.html) | 2026-12-26 |
| 25 | One person can leave $15,000,000 free of federal estate tax in 2026, and $15,480,000 in 2027. | Settled | [26 U.S.C. §2010(c)(3)](https://www.law.cornell.edu/uscode/text/26/2010); [Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf); [Rev. Proc. 2026-35](https://www.irs.gov/pub/irs-drop/rp-26-35.pdf) | 2026-12-26 |
| 26 | The usual marital trust (a QTIP) must pay all its income, at least yearly, to the husband or wife who is left, for nobody else's benefit while they live. It needs a choice made on an estate tax return. If they aren't a U.S. citizen, it has to be a special kind. | Settled | [26 U.S.C. §2056(b)(7)](https://www.law.cornell.edu/uscode/text/26/2056); [26 U.S.C. §2056(d)](https://www.law.cornell.edu/uscode/text/26/2056) | 2026-12-26 |
| 27 | If that choice is made on a return, what a marital trust holds counts as the second one's for estate tax, and gets a new tax value when they die. Without it, it usually gets neither. Retirement accounts never get a new value. | Settled | [26 U.S.C. §2044](https://www.law.cornell.edu/uscode/text/26/2044); [26 U.S.C. §1014(b)(10)](https://www.law.cornell.edu/uscode/text/26/1014); [26 U.S.C. §1014(c)](https://www.law.cornell.edu/uscode/text/26/1014) | 2026-12-26 |
| 28 | In Florida, parents can look after up to $15,000 left to a child without a court. More usually needs a guardian the court appoints, unless a will, trust or form names a custodian for it. | Settled, Florida | [Fla. Stat. §744.301(2)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0744/Sections/0744.301.html); [Fla. Stat. §710.104(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0710/Sections/0710.104.html) | 2026-12-26 |
| 29 | SSI allows one person $2,000 of their own, and Medicaid for age, disability or long-term care has limits too. Money left to them directly counts. A trust someone else makes for them usually doesn't, if they can't end it or take the money for themselves. Medicaid based only on income has no such limit. | Settled | [42 U.S.C. §1382(a)(3)](https://www.law.cornell.edu/uscode/text/42/1382); [Social Security POMS SI 01120.200](https://secure.ssa.gov/apps10/poms.nsf/lnx/0501120200); [42 U.S.C. §1396a(e)(14)](https://www.law.cornell.edu/uscode/text/42/1396a) | 2026-12-26 |
| 30 | With no will, Florida and North Carolina leave everything to relatives when there is no husband or wife. A partner isn't one. | Settled | [Fla. Stat. §732.103](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.103.html); [N.C.G.S. §29-15](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_29/GS_29-15.html) | 2026-12-26 |
| 31 | Any one of several people who own a place together can ask a court to divide or sell it. A married couple who own it as one can't be made to that way. | Settled | [Fla. Stat. §64.031](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0000-0099/0064/Sections/0064.031.html); [N.C.G.S. §46A-21](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_46A/GS_46A-21.html) | 2026-12-26 |
| 32 | A charity owes no income tax on a retirement account left to it. | Settled | [26 U.S.C. §501(a)](https://www.law.cornell.edu/uscode/text/26/501); [IRS: exempt organization types](https://www.irs.gov/charities-non-profits/exempt-organization-types) | 2026-12-26 |
| 33 | Running a trust for decades costs money every year, so a small one isn't worth it. | Practice or our own view | – | – |
| 34 | Parents who live long leave grown children, so ages like 25, 30 and 35 protect only when they die young. | Practice or our own view | – | – |
| 35 | A trust doesn't cover retirement accounts or doctors, so someone needs written authority for each. | Practice or our own view | – | – |
| 36 | Someone who doesn't inherit can say no to anyone. | Practice or our own view | – | – |
| 37 | A trust company doesn't die or move, and costs more. | Practice or our own view | – | – |
| 38 | Parents can name who should raise a child if neither parent can. In Florida it takes a declaration, signed with two witnesses and filed with the court clerk. In North Carolina it goes in a will. The court gives it great weight and has the last word. | Settled | [Fla. Stat. §744.3046(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0744/Sections/0744.3046.html); [N.C.G.S. §35A-1225(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_35A/GS_35A-1225.html); [Fla. Stat. §744.3046(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0744/Sections/0744.3046.html) | 2026-12-26 |
| 39 | A trust can say a share can't be promised or taken. Child support can still reach it in both states, and in Florida so can support owed to a husband or wife, or a former one. | Settled | [Fla. Stat. §736.0502(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0502.html); [Fla. Stat. §736.0503(2)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0503.html); [N.C.G.S. §36C-5-502(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-502.html); [N.C.G.S. §36C-5-503(b)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-503.html) | 2026-12-26 |
| 40 | Most people someone owes can't force a payment that is up to the trustee. Support is the exception: in North Carolina a court can order child support paid when the trustee misused their choice. In both states child support, and in Florida alimony, may be taken from payments as they are made. | Settled | [Fla. Stat. §736.0504(2)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0504.html); [N.C.G.S. §36C-5-504(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-504.html); [N.C.G.S. §36C-5-504(d)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-504.html) | 2026-12-26 |
| 41 | Someone who runs their own trust can pay themselves for health, education, maintenance and support without it counting as theirs for estate tax, and both states protect it from most people they owe within that limit. Ordinary housing can count as support. They can't use it for someone the law already makes them support. | Settled | [Fla. Stat. §736.0504(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0504.html); [Fla. Stat. §736.0814(2)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0814.html); [N.C.G.S. §36C-8-814(b)(2)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-814.html); [26 U.S.C. §2041(b)(1)(A)](https://www.law.cornell.edu/uscode/text/26/2041); [N.C.G.S. §36C-5-504(f)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-504.html) | 2026-12-26 |
| 42 | What someone can take for any reason counts as theirs for estate tax. In Florida, people they owe can reach all of it while they can take it. In North Carolina, only what they do take. A right to take a small part each year is treated more gently. | Settled | [26 U.S.C. §2041(b)(1)](https://www.law.cornell.edu/uscode/text/26/2041); [Fla. Stat. §736.0505(2)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0505.html); [N.C.G.S. §36C-5-505(b)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-505.html) | 2026-12-26 |
| 43 | If the trust doesn't say how, removing someone who won't go takes a court, and a reason. If they resign or die with nobody named next, those it is for can usually choose someone together, if all agree. | Settled | [Fla. Stat. §736.0706(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0706.html); [N.C.G.S. §36C-7-706(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-7-706.html); [Fla. Stat. §736.0704(3)(b)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0704.html); [N.C.G.S. §36C-7-704(c)(2)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-7-704.html) | 2026-12-26 |
| 44 | A trust can give someone who doesn't run it the power to direct or fix parts of it. | Settled | [Fla. Stat. §736.1406(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.1406.html); [N.C.G.S. §36C-8A-2(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8A-2.html) | 2026-12-26 |
| 45 | A trust can carry on for generations: up to 1,000 years for one made in Florida since July 2022 (360 for one made from 2001), and with no set limit in North Carolina while whoever runs it can sell what it holds. | Settled | [Fla. Stat. §689.225(2)(f)–(g)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0689/Sections/0689.225.html); [N.C.G.S. §41-23(e), (h)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-23.html) | 2026-12-26 |
| 46 | Whoever runs a trust worth less than $50,000 can close it if it isn't worth its cost, after telling those it is for, unless the trust says otherwise. | Settled | [Fla. Stat. §736.0414(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0414.html); [N.C.G.S. §36C-4-414(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-4-414.html) | 2026-12-26 |
| 47 | A trust that keeps its income pays the top federal rate on what is above $16,000 (2026), so income is usually paid out. | Settled | [Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) | 2026-12-26 |
| 48 | Paying out about 4% a year helps now and is likely to last for decades. | Practice or our own view | – | – |
| 49 | Most quarrels over a family place are about its costs, whose turn it is, and when to let it go. | Practice or our own view | – | – |
| 50 | In Florida, whoever has the original will gives it to the court clerk within 10 days of hearing of the death. | Settled, Florida | [Fla. Stat. §732.901(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.901.html) | 2026-12-26 |
| 51 | In North Carolina, if the person named in the will hasn't asked to prove it within 60 days, anyone with an interest in the estate can, after giving them 10 days' notice. | Settled, North Carolina | [N.C.G.S. §28A-2A-2](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_28A/GS_28A-2A-2.html) | 2026-12-26 |
| 52 | In Florida, whoever runs a trust that can no longer be changed has 60 days to tell those it is for. A notice of the trust also goes to the court when either of the people who made it dies. | Settled, Florida | [Fla. Stat. §736.0813(1)(b)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0813.html); [Fla. Stat. §736.05055(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.05055.html); [Fla. Stat. §733.707(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0733/Sections/0733.707.html) | 2026-12-26 |
| 53 | In North Carolina, whoever runs a trust gives those it is for reasonable information, and a copy when asked. No number of days is set. | Settled, North Carolina | [N.C.G.S. §36C-8-813(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-813.html) | 2026-12-26 |
| 54 | Someone who loses health cover through a husband or wife has several clocks: 30 days to join a plan at their own work, 60 days from losing it to buy a Marketplace plan, and usually 60 days from losing it or the notice, whichever is later, to keep the old one. Keeping it doesn't extend the time to join Medicare. | Settled | [29 U.S.C. §1181(f)](https://www.law.cornell.edu/uscode/text/29/1181); [45 CFR §155.420(c)](https://www.law.cornell.edu/cfr/text/45/155.420); [29 U.S.C. §1165](https://www.law.cornell.edu/uscode/text/29/1165); [42 U.S.C. §1395p(i)](https://www.law.cornell.edu/uscode/text/42/1395p) | 2026-12-26 |
| 55 | In Florida, keeping cover from an employer with fewer than 20 people means writing to the insurer within 63 days, then choosing and paying within 30 days of its reply. | Settled, Florida | [Fla. Stat. §627.6692(5)(d)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0627/Sections/0627.6692.html) | 2026-12-26 |
| 56 | The rest of the withdrawal required in the year of the death still has to come out. The penalty is dropped if that is done by the end of the next year, or the tax deadline if later. | Settled | [26 CFR §54.4974-1(g)(3)](https://www.law.cornell.edu/cfr/text/26/54.4974-1) | 2026-12-26 |
| 57 | In Florida, a husband or wife can claim furniture up to $20,000 and two cars (usually within 4 months of the court's notice), up to $18,000 to live on, and 30% of what the other left, less what they already get (within 6 months of the notice, and never more than 2 years from the death). They have 6 months from the death to choose about a home that wasn't in their name. | Settled, Florida | [Fla. Stat. §732.2065](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.2065.html); [Fla. Stat. §732.2135(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.2135.html); [Fla. Stat. §732.401(2)(b)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.401.html); [Fla. Stat. §732.402(6)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.402.html); [Fla. Stat. §732.403](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0732/Sections/0732.403.html) | 2026-12-26 |
| 58 | In North Carolina, a husband or wife can claim $60,000 to live on, a share that grows with the years married, less what they already get, or the home for life instead. The first two have to be asked for within 6 months of the court putting someone in charge. A child under 21 can claim $10,000. | Settled, North Carolina | [N.C.G.S. §30-15](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-15.html); [N.C.G.S. §30-3.1(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-3.1.html); [N.C.G.S. §30-3.4](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-3.4.html); [N.C.G.S. §29-30(b)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_29/GS_29-30.html); [N.C.G.S. §30-17](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-17.html) | 2026-12-26 |
| 59 | Someone can turn down what they're left, in writing, within 9 months and before accepting any of it. Moving it to their name counts as accepting, and they can't choose who gets it instead. Florida doesn't allow it for someone who owes more than they own. | Settled | [26 U.S.C. §2518](https://www.law.cornell.edu/uscode/text/26/2518); [26 CFR §25.2518-2(d)](https://www.law.cornell.edu/cfr/text/26/25.2518-2); [Fla. Stat. §739.402](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0739/Sections/0739.402.html) | 2026-12-26 |
| 60 | An estate tax return is due 9 months after the death. It is also how a husband's or wife's unused limit passes on; if none was required, there are five years. | Settled | [26 U.S.C. §6075(a)](https://www.law.cornell.edu/uscode/text/26/6075); [26 U.S.C. §2010(c)(5)(A)](https://www.law.cornell.edu/uscode/text/26/2010); [Rev. Proc. 2022-32](https://www.irs.gov/pub/irs-drop/rp-22-32.pdf) | 2026-12-26 |
| 61 | The last income tax return is due on April 15 of the year after the death. An estate or trust that earns $600 or more in a year files one of its own. | Settled | [26 U.S.C. §6012(a)](https://www.law.cornell.edu/uscode/text/26/6012); [26 U.S.C. §6072(a)](https://www.law.cornell.edu/uscode/text/26/6072) | 2026-12-26 |
| 62 | What life insurance pays because someone died isn't usually taxed as income. | Settled | [26 U.S.C. §101(a)](https://www.law.cornell.edu/uscode/text/26/101) | 2026-12-26 |
| 63 | Social Security pays $255 once, to a husband or wife or else to a child, if asked for within 2 years. It may pay monthly too, and goes back 6 months at most. A grown child whose disability began before 22 may get payments. | Settled | [20 CFR §404.390](https://www.law.cornell.edu/cfr/text/20/404.390); [20 CFR §404.350](https://www.law.cornell.edu/cfr/text/20/404.350); [20 CFR §404.392](https://www.law.cornell.edu/cfr/text/20/404.392); [20 CFR §404.621](https://www.law.cornell.edu/cfr/text/20/404.621) | 2026-12-26 |
| 64 | A husband or wife who is left can sell the home within two years of the death with up to $500,000 of gain free of tax. After that it is $250,000. | Settled | [26 U.S.C. §121(b)(4)](https://www.law.cornell.edu/uscode/text/26/121) | 2026-12-26 |
| 65 | Once an estate is open and notice is published, people who are owed money usually have about 3 months to ask, and longer if they had to be sent a notice. In Florida with no notice, they have 2 years from the death. | Settled | [Fla. Stat. §733.702(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0733/Sections/0733.702.html); [N.C.G.S. §28A-14-1(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_28A/GS_28A-14-1.html); [N.C.G.S. §28A-19-3(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_28A/GS_28A-19-3.html); [Fla. Stat. §733.710(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0733/Sections/0733.710.html) | 2026-12-26 |
| 66 | Family usually don't owe a relative's debts from their own money, unless they signed for it too. In North Carolina, a husband or wife can owe the other's medical bills. | Settled | [FTC: debts and deceased relatives](https://consumer.ftc.gov/articles/debts-and-deceased-relatives); [N.C. Baptist Hosps. v. Harris, 319 N.C. 347 (1987), read in summary](https://law.justia.com/cases/north-carolina/supreme-court/1987/284pa86-0.html) | 2026-12-26 |
| 67 | What someone leaves gets a new tax value on the day they die. For what a married couple owned together, usually only half does. Retirement accounts get none. | Settled | [26 U.S.C. §1014](https://www.law.cornell.edu/uscode/text/26/1014); [26 U.S.C. §2040(b)](https://www.law.cornell.edu/uscode/text/26/2040) | 2026-12-26 |
| 68 | Two people who aren't married don't automatically get each other's half of a place they own together. The deed has to say it passes to whoever is left. | Settled | [Fla. Stat. §689.15](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0689/Sections/0689.15.html); [N.C.G.S. §41-71(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_41/GS_41-71.html) | 2026-12-26 |
| 69 | In Florida, the person named to raise a child asks the court to confirm them within 20 days. | Settled, Florida | [Fla. Stat. §744.3046(7)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0744/Sections/0744.3046.html) | 2026-12-26 |
| 70 | Florida's homestead protection carries on in a trust that gives the person the right to live there for life. | Settled, Florida | [Fla. Stat. §196.041(2)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0100-0199/0196/Sections/0196.041.html) | 2026-12-26 |
| 71 | Social Security isn't owed for the month someone dies. | Settled | [20 CFR §404.311(b)](https://www.law.cornell.edu/cfr/text/20/404.311) | 2026-12-26 |
| 72 | Funeral homes must give prices by phone, and a printed list in person. | Settled | [16 CFR §453.2(b)](https://www.law.cornell.edu/cfr/text/16/453.2) | 2026-12-26 |
| 73 | Someone grieving shouldn't make a choice they can't undo for about a year. | Practice or our own view | – | – |
| 74 | The person named to speak for someone's health starts when a doctor finds they can't decide for themselves, or in Florida sooner if the paper says so. Until then their own word counts. | Settled | [Fla. Stat. §765.204(1), (3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0765/Sections/0765.204.html); [N.C.G.S. §32A-20(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_32A/GS_32A-20.html) | 2026-12-27 |
| 75 | With no health papers signed, doctors turn to a husband or wife, then to other close family. A friend, or a partner who isn't married to them, comes later or not at all. | Settled | [Fla. Stat. §765.401(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0765/Sections/0765.401.html); [N.C.G.S. §90-21.13(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_90/GS_90-21.13.html) | 2026-12-27 |
| 76 | With no power of attorney, someone who can act on what is only in another adult's name has to be appointed by a court. | Settled | [Fla. Stat. §744.102(9)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0744/Sections/0744.102.html); [N.C.G.S. §35A-1203(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_35A/GS_35A-1203.html) | 2026-12-27 |
| 77 | A bank or brokerage has a reasonable time to accept or turn down a power of attorney. In Florida that is usually 4 business days, with the reason for a no in writing. In North Carolina it is 7 business days to accept, refuse or ask for more, for one signed before a notary. | Settled | [Fla. Stat. §709.2120(1), (3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0709/Sections/0709.2120.html); [N.C.G.S. §32C-1-120(b)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_32C/GS_32C-1-120.html) | 2026-12-27 |
| 78 | A power of attorney doesn't let anyone manage someone's Social Security payments. Social Security has to appoint them as payee. | Settled | [20 CFR §404.2001](https://www.law.cornell.edu/cfr/text/20/404.2001); [Social Security: questions from payees](https://www.ssa.gov/payee/faqrep.htm) | 2026-12-27 |
| 79 | Someone using a power of attorney acts only for the person who signed it, keeps a record of everything in and out, and tries to protect that person's plan for who gets what. | Settled | [Fla. Stat. §709.2114(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0709/Sections/0709.2114.html); [Fla. Stat. §709.2114(1)(a)4](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0709/Sections/0709.2114.html); [N.C.G.S. §32C-1-114(b)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_32C/GS_32C-1-114.html) | 2026-12-27 |
| 80 | A power of attorney ends when the person who signed it dies. | Settled | [Fla. Stat. §709.2109(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0709/Sections/0709.2109.html); [N.C.G.S. §32C-1-110(a)(1)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_32C/GS_32C-1-110.html) | 2026-12-27 |
| 81 | Whoever runs a trust keeps its property apart from their own, in the trust's name, with records of everything. | Settled | [Fla. Stat. §736.0810(1)–(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0810.html); [N.C.G.S. §36C-8-810(a)–(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-810.html) | 2026-12-27 |
| 82 | If whoever runs a trust deals with it for themselves, those it is for can usually have that undone. A deal with their close family or business is presumed to be the same. | Settled | [Fla. Stat. §736.0802(2)–(3)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0802.html); [N.C.G.S. §36C-8-802(b)–(c)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-802.html) | 2026-12-27 |
| 83 | Once a trust can't be changed, Florida asks whoever runs it for an account to those it is for at least once a year. North Carolina asks for information at reasonable intervals, and a full report every year is enough. | Settled | [Fla. Stat. §736.0813(1)(d)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0813.html); [N.C.G.S. §36C-8-813(a)(1), (b)(2)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-813.html) | 2026-12-27 |
| 84 | Whoever runs a trust has to invest it as a careful investor would, looking at the whole of it and at what it is for, unless the trust says otherwise. | Settled | [Fla. Stat. §518.11(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0500-0599/0518/Sections/0518.11.html); [N.C.G.S. §36C-9-901](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-9-901.html) | 2026-12-27 |
| 85 | Whoever runs a trust can be paid for it. If the trust doesn't say how much, state law does: in Florida, what is reasonable. | Settled | [Fla. Stat. §736.0708(1)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0708.html); [N.C.G.S. §36C-7-708(a)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-7-708.html) | 2026-12-27 |
| 86 | Whoever runs a trust can stop, with at least 30 days' notice to those it is for. | Settled | [Fla. Stat. §736.0705(1)(a)](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0700-0799/0736/Sections/0736.0705.html); [N.C.G.S. §36C-7-705(a)(1)](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-7-705.html) | 2026-12-27 |
| 87 | A trust that goes by the calendar year files its return, and sends each person their Schedule K-1, by April 15. | Settled | [IRS: Form 1041 instructions](https://www.irs.gov/instructions/i1041) | 2026-12-27 |
| 88 | What a trust pays out in the first 65 days of a year can be counted as paid the year before, if whoever runs it chooses that on the return. | Settled | [26 U.S.C. §663(b)](https://www.law.cornell.edu/uscode/text/26/663) | 2026-12-27 |
| 89 | Accounts kept by one person should be seen by another. | Practice or our own view | – | – |
| 90 | Something nobody has tried usually has a gap in it. | Practice or our own view | – | – |
| 91 | Papers should be read again by an attorney about every three years, and after a move or a big change. | Practice or our own view | – | – |
