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
7. **The rules live in the engine, not in the screens:** `packages/engine/src/estatePlan.ts` (the choices), `estateAdvice.ts` (the suggestions) and `estateLife.ts` (the year-by-year figures). A change here is made there too, with a test.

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

| Thing | Suggest | Why |
|---|---|---|
| Property that isn't your home | In now, by a new deed | No court process where it stands, and your rules apply |
| Investments | In now | Change the owner's name. Used as before |
| A business | In now | Check first that its agreement allows it |
| Retirement accounts and HSAs | Never moved. By form: the other person, then the trust | Moving one counts as taking it all out, and it is taxed. A husband or wife can treat it as their own. Most others must empty it within 10 years **[law: 6]** |
| Life insurance | By form, to the trust | It fills the locked part |
| A home in Florida, owned by a married couple | Later, by whoever is left | Florida limits who a married person can leave a home to, and owning it as a married couple protects it from one person's creditors **[law: 7]** |
| Any other home | In now | Ask how to keep the protection married owners have |
| Everyday cash | Out for a couple, in for one person | Whoever is left needs money the same day. One person's account would go through court |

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
- **Heirs' income tax** is on retirement accounts and HSAs, spread over ten years on top of $100,000 a year of their own **[thumb]**, or at the rate typed in the freedom plan. A charity owes none. Money in a trust is taken to be taxed as if it had been paid out to them; kept in the trust, it can be taxed more.
- **Property holds its value.** It is never sold to pay for living costs, unless the freedom plan sells it.
- **Hard events:** whoever is left marries again (everything they control goes elsewhere, the most it could be), one of the family divorces (half of what's in their own hands goes), four years of care at $120,000 a year **[thumb]**.
- **The same life runs on all three plans**, so what each one buys is clear.
- **Left out:** court and funeral costs, state estate tax, Social Security (without a freedom plan), and what a husband or wife can claim by law.

## 7. Make it real

In this order: fix the forms that are wrong today, sign with an attorney, move things in, tell people, then look again every year and after a birth, death, marriage, divorce, move or new account.

**Documents stay with the attorney.** Kumiren writes the brief: what you want and why, what you turned down, where you differ from the suggestion, everything you own with how it passes today, and what only they can answer.

**The letter is theirs alone.** Documents say what happens, not why. A letter fills that silence, and gives whoever is in charge something to stand on. **[thumb]**

- Kumiren suggests what to write about from what the plan would leave people wondering: why a trust, why different shares, why this person is in charge, whether a loved place may be sold.
- It offers a first line to change. It never puts words in the letter unasked.
- **Leave out** passwords, blame, and anything that disagrees with the documents. The letter isn't binding, but it can start an argument, so the attorney should see it.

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

## For the attorney who reviews this

1. Is dividing the trust by value, with the family place in the locked part first, sound for a joint trust in Florida and North Carolina?
2. When should a married couple in Florida move their home in, and what must each sign first?
3. Is a marital trust the right default below the federal limit, given the return it needs?
4. How should the trust be named on retirement accounts, given the 10-year rule?
5. Do the three answers on extra money give the protection we describe, in Florida and North Carolina? Does being able to replace the trustee with someone independent weaken it?
