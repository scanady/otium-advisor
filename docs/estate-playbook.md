# The estate playbook

Where Kumiren Estate's advice comes from: what it asks, what it suggests, why, and what would change its mind. Read this to check a suggestion, or before changing one.

[← Back to the README](../README.md)

**No attorney has reviewed this.** It is general US practice, with detail for Florida and North Carolina. It is planning help, not legal advice. An attorney should read it before anyone outside the author's household relies on it.

## How the advice is built

1. **Advise, don't interview.** Kumiren suggests a whole plan first. The household changes the parts that don't fit.
2. **Every suggestion carries its reason, its alternatives and what would change it.** A choice against the suggestion is always allowed, and goes in the attorney's brief.
3. **Ask only what changes the advice.** Facts already in the household's file are never asked for again.
4. **Say what doesn't matter.** Most families don't owe estate tax. Hearing that is advice too.
5. **People choose people.** Kumiren suggests who could handle money, with a reason. It never suggests who should raise a child or speak for someone's health.
6. **Never guess.** Something missing is said to be missing.
7. **The rules live in the engine, not in the screens or on this page.** Each suggestion names the facts it rests on, and each fact its source, how settled it is and when it was last read. **[The estate rules](estate-rules.md)** lists them all, printed by running the advice itself. This page says why the advice was built this way. Where the two differ, that one is what the app does.

Each rule below is marked **[law]**, with its source at the end, or **[thumb]**, a rule of thumb with no authority behind it.

## 1. Will or trust, and which kind

One question decides most of it: **what should the money do once you're gone?**

| Answer | Suggest | Why |
|---|---|---|
| Support the family for decades | A living trust that carries on | A will hands everything over and stops |
| Look after them until they're ready | A living trust that finishes | A trust can wait |
| Pass it on and be done | Wills, unless something below needs a trust | Least to set up and run |

**What makes a trust worth it even when you want to be done**

| Factor | Weight |
|---|---|
| A child under 18 would get money | Enough on its own |
| Someone on SSI or Medicaid would get money | Enough on its own. Their share goes to a special needs trust in every plan |
| Children from another relationship | Enough on its own |
| A place or business that must stay in the family | Enough on its own |
| You want what they get protected | Enough on its own |
| Property in another state | Counts. Two of the ones that count are enough |
| You want to stay out of court | Counts |

The weights are **[thumb]**.

**What pulls the other way**

- **Too little to carry on.** Under about $250,000 for each person, yearly costs eat a long trust. Suggest the one that finishes. **[thumb]**
- **Everyone is already past the last age.** If everyone is 35 or older today, stages protect nothing. Treat it as "pass it on".
- **Everything goes to charity.** Forms and wills do it. No trust.
- **"Keep it simple" is one of your priorities.** The suggestion stands, but it is called a close call.

**The point most plans miss:** stages at 25, 30 and 35 only help if you die young. Parents who live into their 80s leave children in their 50s. Kumiren always shows how old each person would be.

**The living trust, in plain words**

- While you live, it is yours: change it, cancel it, use it. It saves no tax and doesn't protect you from your own creditors. **[law: 1, 2]**
- If you can't manage, the next trustee carries on without a court.
- When you die, it can't be changed. What it holds needs no court process.

**Other kinds, and when they'd fit**

| Kind | When it would fit |
|---|---|
| Life insurance trust | Your estate is near the federal limit |
| Bypass trust | A state estate tax applies, or you're near the federal limit. Otherwise a marital trust is better for tax: what it holds gets a new tax value at the second death as well **[law: 3]** |
| Asset protection trust | Seldom. Florida and North Carolina let your creditors reach a trust you made for yourself **[law: 2]** |
| Special needs trust | Someone gets SSI or Medicaid |
| Charitable trust | Giving is a main aim. Otherwise, name the charity on a retirement account: it owes no income tax on it |
| One you can't change, made today | Your estate is well over the limit |

**Federal estate tax:** one person can leave $15,000,000 free of it in 2026 and $15,480,000 in 2027. **[law: 4]** Below that, a trust to save this tax isn't a reason.

## 2. When the first of you dies

**Suggest the locked part.** The share of the one who died stays in the trust. Whoever is left gets all its income, and more for health and living costs. What remains must go to the people you both chose. A new marriage or a new will can't change that.

- For a married couple this is usually a **marital trust (QTIP)**. All the income must go to the one who is left, nobody else may benefit while they live, and it needs an election on a federal estate tax return. **[law: 5]**
- **Only the share of the one who died can lock.** Kumiren divides the trust by value and puts the place you want to keep in the locked part first. If the share is worth less than the place, it says how much isn't covered. An attorney must confirm the trust can be divided that way.
- If you aren't married, the same shape works without the marital tax rules. State law usually gives an unmarried partner nothing, so documents matter more.

**Something for the family at the first death.** Suggest nothing yet, so whoever is left stays secure. Always show what giving some would leave them.

## 3. What goes in

These rules are records the app runs on, printed in **[the estate rules](estate-rules.md)** with the fact, the source, how settled it is and when it was last read. Change them in `packages/engine/src/rules`, never here.

**With wills alone,** a bank or brokerage account can usually name someone on it ("payable on death"), so it needs no court.

A short "pour-over" will sends anything left out to the trust. **An empty trust does nothing**, so moving things in is part of the plan, not an afterthought.

## 4. Who runs it

- **Suggest an adult who doesn't inherit.** They can say no to anyone. If there is nobody, suggest the oldest adult who does, and say what that can cost.
- **A trust that carries on needs a line of people.** Kumiren shows how old each one would be. Its last backup is a trust company.
- **Costs:** about 0.5% a year with a person in charge and 1% with a company. **[thumb]**
- **Children under 18 need two different answers:** who raises them, and who looks after the money. They don't have to be the same person.
- **If you can't decide for yourself:** each of you needs someone for money and someone for health, each with a backup. A trust doesn't cover retirement accounts or doctors.
- **Ask before you name anyone.** Each person gets a page on what it involves, and can say no.

**What running it means:** invest it sensibly (broad, low-cost funds, a written plan), pay what the terms allow, keep records, file its tax return and show the accounts each year. A trust that keeps its income pays the top federal rate above $16,000 a year (2026), so income is usually paid out. **[law: 8]**

## 5. The terms

| Term | Suggest | Why, and the main alternative |
|---|---|---|
| What each person is paid every year (carries on) | About 4%, theirs to spend on anything | 3% lasts longer, 6% shrinks it steadily. "Nothing regular" pays only when they ask **[thumb]** |
| When they want more (carries on) | They ask, and someone independent agrees | See below |
| Whether you say what it's for | Carries on: no, it's their money. Finishes: health, school, a home and living costs, as a guide while they're young | A stated purpose is only needed when someone decides their own payments |
| Who invests it (carries on) | They do, from 30 | An adviser, or whoever runs the trust. Doesn't affect protection |
| Who can replace whoever runs it (carries on) | They can, with someone independent of them | Only the protector, or only a court |
| When they own it (finishes) | A third at 25, 30 and 35 | A mistake costs a part, not all of it |
| Money to keep the place | Enough for 30 years | Most quarrels over a family place are about money and turns. Ask what it costs a year. If unsaid, 3% of its value **[thumb]** |
| When the place can be sold | If all agree, or nobody has used it for three years | Kept while it's loved. "Only if all agree" lets one person block it |
| Where that money goes | To the family, in the same shares | A charity instead means nobody gains by selling |
| If someone has died | To their children | A grandchild is never left out by accident |
| How it ends (carries on) | On to their children, closed when too small. Or they choose in their own will, among family or charity | Florida lets a trust run for up to 1,000 years **[law: 9]** |
| Who can fix it later | A trust protector, within limits | Otherwise only a court |

**How much say can they have?** "Control" is separate jobs, and only one affects protection:

| Who decides on extra money | Need a reason? | Protection |
|---|---|---|
| Someone independent, when asked | No | Strongest. A creditor can't force a payment that is up to the trustee, purpose or not **[law: 12]** |
| The person themselves, for health, school, a home and living costs | Yes, those four | Good. Florida protects it within that limit, and it isn't counted as theirs for estate tax **[law: 12, 13]** |
| The person themselves, for anything | No | Little. It is theirs in all but name **[law: 13]** |

So "it's their money, they shouldn't have to explain" and "protect it" fit together, as long as someone independent says yes. If they must be free to take it all, suggest the trust that finishes.

**Without a trust,** people who share a place can each ask a court to divide or sell it. **[law: 10]**

**Protection from a divorce or a lawsuit** depends on the trust saying a share can't be promised or taken, on who is in charge, and on state law. Some claims, such as child support, can still reach it. Kumiren says "much harder to reach", never "safe". **[law: 11]**

## 6. What if

The figures run one year at a time in today's dollars. What people get is after the income tax they'd owe on it.

**With a finished freedom plan**, the savings are that plan's own projection of the life being tried: pay, spending, Social Security, tax, life insurance, and what it buys and sells. Estate and Kumiren use the same calculation, so they give the same answer.

- **They assume** each of you lives to the age your freedom plan runs to, its growth after fees, and everything it plans being spent. Once one has died, living and travel costs fall to 70% **[thumb]**.
- **A gift at the first death** comes out of the plan as a cost that year, with the tax of taking it out.
- **A place the plan buys later** counts from the year it's bought, and one it sells stops counting. Buy it in the trust's name: it saves a second deed.

**Without one**, simpler figures stand in.


- **They assume** the first death at 82 and the second at 90 (one person: 88), growth of 3% a year above inflation, and spending equal to that growth. All are **[thumb]** and all can be changed.

**Both ways:**

- **Life insurance counts only while its cover lasts**, and its fixed payment buys less each year as prices rise (3% a year **[thumb]** without a freedom plan).
- **Heirs' income tax** is on retirement accounts, spread over ten years on top of $100,000 a year of their own **[thumb]**, and on HSAs, all in the year of the death, or at the rate typed in the freedom plan. A charity owes none. Money in a trust is taken to be taxed as if it had been paid out to them; kept in the trust, it can be taxed more.
- **Property holds its value.** It is never sold to pay for living costs, unless the freedom plan sells it.
- **Hard events:** whoever is left marries again (everything they control goes elsewhere, the most it could be), one of the family divorces (half of what's in their own hands goes), four years of care at $120,000 a year **[thumb]**.
- **The same life runs on all three plans**, so what each one buys is clear.
- **Left out:** court and funeral costs, state estate tax, Social Security (without a freedom plan), and what a husband or wife can claim by law.

## 7. Make it real

In this order: fix the forms that are wrong today, sign with an attorney, move things in, tell people, then look again every year and after a birth, death, marriage, divorce, move or new account.

**Done means confirmed.** A step isn't done because someone sent a form or ticked a box. Each one says who does it, by when, exactly what to ask for, and what proves it: the firm's own confirmation, a recorded deed, a statement in the trust's name.

- Confirming a step puts what they saw on record, on What you own. The app counts only what is on record.
- A step is done while the records agree with the plan. If a form or the plan changes later, it opens again and says why.
- Sent in is its own state, waiting for an answer. It never counts as done.
- A form that names the trust waits until the trust is signed.
- Where a child, someone on benefits, or a charity beside a person would be named, the app doesn't guess the wording: the attorney gives it, and they enter what the form says.
- The suggested days (a week, 60, 90 and 120 days) and who does each errand are **[thumb]**.

**Documents stay with the attorney.** Kumiren writes the brief: what you want and why, what you turned down, where you differ from the suggestion, everything you own with how it passes today, and what only they can answer.

**The letter is theirs alone.** Documents say what happens, not why. A letter fills that silence, and gives whoever is in charge something to stand on. **[thumb]**

- Kumiren suggests what to write about from what the plan would leave people wondering: why a trust, why different shares, why this person is in charge, whether a loved place may be sold.
- It offers a first line to change. It never puts words in the letter unasked.
- **Leave out** passwords, blame, and anything that disagrees with the documents. The letter isn't binding, but it can start an argument, so the attorney should see it.

## 8. After a death

A guide for whoever is left to do it: the survivor of a couple, or whoever is in charge once nobody is. It is written to that person, from this plan's own accounts, places and people. Steps that don't apply are left out.

- **Kind first.** Someone with them, any children safe, a funeral home. Almost nothing else is due in the first days. **[thumb]**
- **Don't move money before the attorney has been called.** Accepting something can end the chance to turn it down. **[law, 14]**
- **Nothing that can't be undone for about a year.** **[thumb]**
- **It goes by what is signed.** Until the new plan is confirmed as signed in Make it real, the steps come from the papers there are today, and nothing from the plan (who runs it, what locks, each person's trust) is mentioned.
- **It is there with no plan at all.** Someone whose partner has just died is never asked a question about their own first.

- **Who to call and where things are is asked, not left to a blank page.** Three first: who to call, the attorney, and where the signed originals are. The rest comes from what the plan holds and who it names. **[thumb]** Never a password: ask where the instructions are kept.

| By when | What | |
|---|---|---|
| 10 days from hearing | Florida: whoever holds the original will gives it to the court clerk | [law, 15] |
| 60 days | North Carolina: after this, someone other than the person named can ask to prove the will | [law, 16] |
| 60 days | Florida: whoever runs a trust that can no longer be changed tells those it is for. A notice of trust also goes to the court | [law, 17] |
| 60 days from losing cover or the notice | Keep the health insurance (COBRA) or buy a Marketplace plan | [law, 18] |
| December 31 | The rest of that year's required withdrawal. The penalty is waived if it's taken by the end of the next year, or the tax deadline if later | [law, 19] |
| 6 months | Florida: a husband's or wife's choice about a home in the other's name alone. The share they can claim: 6 months from the court's notice, and never more than 2 years from the death | [law, 20] |
| 6 months from the court's letter | North Carolina: the $60,000 allowance and the share a husband or wife can claim | [law, 21] |
| 9 months | Turning something down | [law, 14] |
| 9 months, or 15 with an extension | Estate tax return. For a couple it also passes on the unused limit; if none was required, up to 5 years | [law, 22] |
| April 15 after | The last income tax return. A trust or estate that earns $600 or more files its own | [law, 23] |
| 2 years | The $255 from Social Security | [law, 24] |
| No fixed date | A grown child whose disability began before 22 may get payments on a parent's record | [law, 24] |
| 2 years | Selling the home with up to $500,000 of gain free of tax | [law, 25] |

**Kept short on purpose:** vehicles, benefits for veterans, pensions, a business, and state estate tax are left to the attorney.

**A will can set up a trust when someone dies.** Kumiren's wills are the simple kind, so the page says what a simple will won't do, not what no will can. **[thumb]**; not checked against a source for this review.

**Federal estate tax is tested twice:** on what they have today, and on what a long life would leave. **[thumb]** for the second.

**What each job asks** is said by the kind of plan, on the page for the person named: a trust that carries on can last for decades, one that finishes lasts until the youngest reaches the last age, and wills take about a year. **[thumb]**

**Someone on SSI or Medicaid** has a term of their own in every trust: a special needs trust, with no regular payments. The other terms about paying leave them out.

## 9. The handbook

**If someone can't manage.** Health first, then nothing in a hurry. **[thumb]** The rest follows the law on powers of attorney: act only for them, keep a record, protect their plan for who gets what, and stop the day they die. A bank has a set time to answer in Florida and North Carolina. Social Security doesn't accept a power of attorney at all: someone has to be appointed as payee. With nothing signed, the guide says so and changes its steps: doctors turn to close family in the order the state sets, and only a court can put someone in charge of what is in one name.

**Running the trust each year.** Its own accounts, an account to everyone it is for, a tax return by April 15, careful investing, no dealing with it for yourself, and 30 days' notice to stop. Those are law. The month to do it in, a one-page investment plan, answering requests within two weeks, and a second person going through the accounts are **[thumb]**. What it says about paying people is always the household's own terms.

**Practice runs and outside checks.** What to try, and how often (one to three years), is **[thumb]**. Something is "worked" only because they said it did when they tried it. What went wrong stays open until it has been tried again.

**Left out on purpose:** benefits for veterans, Medicaid planning, a guardianship already before a court, a business that has to be run meanwhile, and how to fill in any form.

## Draft papers

**Florida and North Carolina.** The papers are in `packages/engine/src/papers/`. What is the same everywhere is shared: the will, the living trust, the release of health records, and the questions they ask. What a state's law makes different is in a folder of its own, `florida/` and `northCarolina/`: how each paper is signed, the state's own forms, its limits, and the section each clause rests on. Florida's clauses were read against its 2026 Statutes, and North Carolina's against its General Statutes, in December 2026. Where a state prints a form, its words are used and what we added is ours. `node scripts/estate-drafts.mjs [folder]` prints a full set for a made-up couple: add `--trust` or `--long` for a trust, and `--nc` for North Carolina. To add a state: [adding-a-state.md](adding-a-state.md).

| | Florida | North Carolina |
|---|---|---|
| A will | Two witnesses, and a notary so it proves itself **[law]** | The same. A witness who gets something from it loses it **[law]** |
| A living trust | Signed like a will **[law]** | No witnesses. We ask for a notary, for banks and land |
| Power of attorney for money | Two witnesses and a notary **[law]** | A notary, on the state's short form **[law]** |
| Health papers | Two witnesses **[law]** | Two witnesses who aren't family, and a notary **[law]** |
| Who raises the children | The will, and a paper filed with the court **[law]** | The will only **[law]** |
| A list of belongings | Has to be followed **[law]** | A wish |
| A young person's money | A custodian until 25 **[law]** | Until 21 **[law]** |
| A husband or wife's claim | 30%. The locked part counts for 80% **[law]** | 15% to 50% by years married. The locked part counts in full, if the trustee "must" pay **[law]** |
| How long a trust may last | 1,000 years **[law]** | No limit for a trust whose trustee can sell **[law]** |
| Who can get a home | Limited with a husband, wife or child under 18 **[law]** | Not limited, but whoever is left can choose to live there for life **[law]** |

**The living trust** (`trust.ts`, and `longTrust.ts` for what goes on after them) is written for a trust that finishes and for one that carries on, whether whoever is left keeps all of it or part of it locks. With it come a certification for the bank, what to do with each thing they own, and wills that send what was left out to the trust. It is not written, and the app says why, when the plan gives something at the first death, keeps a business going, limits spending to a list, or sends a place's money to a charity nobody has named. Those choices are never nudged away: the page says where each was made, and offers the brief.

**What the long trust fixes for them**, because nobody asked: deciding their own payments starts at 25 and investing at 30; whoever is left uses their own money before more than the locked part's income; a child either of them has later, without the other, shares only in that one's part; what someone leaves goes to the nearest branch of the family; a trust worth less than $50,000 may be closed; a home someone lives in isn't counted in the regular payment; under 18 that payment is used for them or kept; at most half of what there is to divide is set aside for a place, which may be rented out, and sold if its bills go unpaid for a year. The notes with the papers say so. The locked part follows the federal marital deduction's rules (26 U.S.C. §2056(b)(7)) and counts toward a husband or wife's claim: 80% of it in Florida (§732.2095), all of it in North Carolina (§30-3.3A). Every trust ends within 1,000 years, Florida's limit (§689.225(2)(g)), counted from the first death. The protector can't be anyone who shares in it or runs it **[law: 12, 13]**.

**Not written, on purpose:** wills for someone married to a person who isn't in the plan, with a home that may not pass to a husband or wife who lives longer, or that leave out a child under 18. In Florida, also when only one of a married couple owns the home. The app says why.

**Two people who aren't married** get wills, not a trust. Each leaves everything to the other first. Because the law cancels nothing when a couple like that parts, the papers do: a dated, signed paper, a marriage to someone else, or six months apart ends the partner's place in the will **[thumb]**, and the signed paper ends their jobs too.

**Children from before.** The app asks whose child each one is, so that each will names only its own maker's children. It asks what they get at the first death: nothing, a quarter or half of what goes by that will **[thumb]**, and says what that comes to today. If the couple parts, the other's own children drop out. The living trust is written only when a part locks at the first death.

**Someone on SSI or Medicaid.** Their share is held in a trust inside the will, for their life, by a trustee who may pay for things and never has to (SSA POMS SI 01120.200). It is never handed to them, and no state is paid back from it. Florida can still give part of a home straight to them while a child is under 18, with or without a will, so the notes say that first.

## Sources

Read or checked in search in December 2026.

| | Source | Supports |
|---|---|---|
| 1 | [IRS: abusive trust questions, grantor trusts](https://www.irs.gov/businesses/small-businesses-self-employed/abusive-trust-tax-evasion-schemes-questions-and-answers); not opened for this review | A trust you can cancel is taxed as yours |
| 2 | [Fla. Stat. §736.0505](https://www.flsenate.gov/Laws/Statutes/2026/0736.0505); [N.C.G.S. §36C-5-505](https://ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-505.html) | Your creditors can reach a trust you made for yourself |
| 3 | [26 U.S.C. §1014](https://uscode.house.gov/us/usc/t26/s1014) and §2044 | A new tax value at the second death for a marital trust |
| 4 | 26 U.S.C. §2010(c)(3); [Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) (2026); Rev. Proc. 2026-35 (2027) | The federal estate tax limit |
| 5 | [26 U.S.C. §2056(b)(7)](https://uscode.house.gov/us/usc/t26/s2056); [Form 706 instructions](https://www.irs.gov/pub/irs-pdf/i706.pdf) | What a marital trust needs |
| 6 | [IRS Publication 590-B](https://www.irs.gov/publications/p590b) | Treating an account as your own, and the 10-year rule |
| 7 | [Fla. Stat. §732.4015](https://www.flsenate.gov/Laws/Statutes/2026/732.4015) | Limits on leaving a home. The creditor protection is Florida case law, not opened for this review |
| 8 | [Rev. Proc. 2025-32](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf) | Trust income tax rates |
| 9 | [Fla. Stat. §689.225](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0600-0699/0689/Sections/0689.225.html) | 1,000 years, for trusts made since July 1, 2022 |
| 10 | [Fla. Stat. §64.031](https://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&Search_String&URL=0000-0099%2F0064%2FSections%2F0064.031.html); [N.C.G.S. §46A-21](http://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_46A/GS_46A-21.html) | Any co-owner can ask a court to divide a property |
| 11 | [N.C.G.S. §36C-5-502](http://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-5-502.html) | Shares that can't be promised or taken |
| 12 | [Fla. Stat. §736.0504](https://www.flsenate.gov/Laws/Statutes/2026/0736.0504) | Payments up to a trustee can't be forced. Read in search, not in full |
| 13 | [26 U.S.C. §2041(b)(1)](https://uscode.house.gov/us/usc/119-124/t26/s2041) | Taking for any reason counts as owning it. Taking for health, education, support or maintenance doesn't |
| 14 | [26 U.S.C. §2518](https://www.law.cornell.edu/uscode/text/26/2518) | Turning something down: in writing, within 9 months, before accepting any of it |
| 15 | [Fla. Stat. §732.901](https://www.flsenate.gov/Laws/Statutes/2026/732.901) | The will goes to the clerk within 10 days |
| 16 | [N.C.G.S. §28A-2A-2](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_28A/GS_28A-2A-2.html) | Others may apply after 60 days |
| 17 | [Fla. Stat. §736.0813](https://www.flsenate.gov/Laws/Statutes/2026/736.0813) and [§736.05055](https://www.flsenate.gov/Laws/Statutes/2026/736.05055); [N.C.G.S. §36C-8-813](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_36C/GS_36C-8-813.html) | Telling those a trust is for. North Carolina sets no number of days |
| 18 | [29 U.S.C. §1165](https://www.law.cornell.edu/uscode/text/29/1165); [HealthCare.gov](https://www.healthcare.gov/coverage-outside-open-enrollment/special-enrollment-period/) | 60 days to choose |
| 19 | [26 CFR §54.4974-1(g)(3)](https://www.ecfr.gov/current/title-26/section-54.4974-1) | The waiver for the year of the death |
| 20 | [Fla. Stat. §732.401](https://www.flsenate.gov/Laws/Statutes/2026/732.401) and [§732.2135](https://www.flsenate.gov/Laws/Statutes/2026/732.2135) | A husband's or wife's time limits |
| 21 | [N.C.G.S. §30-15](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-15.html) and [§30-3.4](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_30/GS_30-3.4.html) | The allowance and the share |
| 22 | [Form 706 instructions](https://www.irs.gov/instructions/i706); [Rev. Proc. 2022-32](https://www.irs.gov/pub/irs-drop/rp-22-32.pdf) | 9 months, a 6-month extension, and 5 years to pass on the unused limit |
| 23 | [IRS: final returns](https://www.irs.gov/individuals/file-the-final-income-tax-returns-of-a-deceased-person); [Form 1041 instructions](https://www.irs.gov/instructions/i1041); [Tax Topic 356](https://www.irs.gov/taxtopics/tc356) | The last return, a joint return for that year, and a trust's own |
| 24 | [Social Security: when someone dies](https://www.ssa.gov/personal-record/when-someone-dies); [20 CFR §404.392](https://www.law.cornell.edu/cfr/text/20/404.392); [§404.350](https://www.law.cornell.edu/cfr/text/20/404.350) | Who reports it, $255, 2 years, and payments to a disabled grown child |
| 25 | [26 U.S.C. §121(b)(4)](https://www.law.cornell.edu/uscode/text/26/121) | The home sale limit for a surviving husband or wife |
| 26 | [FTC: debts and deceased relatives](https://consumer.ftc.gov/articles/debts-and-deceased-relatives); [Fla. Stat. §733.702](https://www.flsenate.gov/Laws/Statutes/2026/733.702); [N.C.G.S. §28A-14-1](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_28A/GS_28A-14-1.html) | Family usually don't owe the debts. About 3 months for claims after notice |
| | Not opened for this review: the FTC Funeral Rule (prices by phone and in writing), Social Security's age rules for survivors, and that life insurance isn't usually taxed as income | |

## Keeping it current

`npm run law` compares the saved copy of every Florida and North Carolina law the rules and the draft papers cite with what each legislature publishes today. It says what changed and what rests on it. GitHub runs it on the 5th of every month and opens an issue when something changed or couldn't be read.

**Nothing changes by itself.** Someone reads the change, corrects the fact, the advice and the papers, updates the day it was last read, then runs `npm run law -- --save` to keep the new text.

**It can't see everything.** Court decisions, federal tax law, IRS figures and the Florida Bar's articles have no copy to compare: the check lists every fact nobody has read for a quarter, so a person looks.

## For the attorney who reviews this

1. Is dividing the trust by value, with the family place in the locked part first, sound for a joint trust in Florida and North Carolina?
2. When should a married couple in Florida move their home in, and what must each sign first?
3. Is a marital trust the right default below the federal limit, given the return it needs?
4. How should the trust be named on retirement accounts, given the 10-year rule?
5. Do the three answers on extra money give the protection we describe, in Florida and North Carolina? Does being able to replace the trustee with someone independent weaken it?
6. Is the order in section 8 right for a couple with a joint trust in Florida, and what would you add in the first two weeks?
7. In a draft will, can a custodian under Florida's Transfers to Minors Act hold a child's share of the home until 25?
8. The draft wills treat a husband or wife as gone while a divorce case is open. Florida law waits for the decree. Is that sound, and is it wanted?
9. Will banks and title companies accept the draft power of attorney, and what would you change?
10. May the app offer these papers to the public, and with what warnings?
11. When should a married couple in Florida move an account they own together into a joint trust, given the conflicting decisions, and is keeping both names with the trust named on it a better default?
12. Should a married couple buy North Carolina real estate in both names and then deed it to their trust, to keep the protection in G.S. 41-65, or does buying it in the trust's name keep it too?
