# Freedom Advisor

A private, goal-first retirement ("freedom") planner that runs only on your computer.

```sh
npm install
npm start          # opens http://127.0.0.1:5317
npm run sample     # made-up household on http://127.0.0.1:5318, saved to .sample/ (for testing)
```

## Privacy

- The app is served on `127.0.0.1` only and rejects requests addressed to any other host.
- Your plan is saved to `data/plan.json` in this folder. `data/` is git-ignored.
- No accounts, cloud, analytics, third-party fonts or scripts, and no LLM calls. A Content-Security-Policy blocks outside connections.
- Back up or move your plan by copying `data/plan.json`.
- Development and testing use `npm run sample`, never your plan. New fields reach your plan through migrations in `normalizePlan` (`src/plan.ts`) when the app loads it; nobody edits the file by hand.

## Pages

- **Set up** (guided): a nine-step session for one or two people, about 20 minutes, that can be paused and resumed: who you are, your picture of freedom in each of your words, goals with each partner's priorities, savings, Social Security and other income, built-in costs, how cautious to be, then your plan and how often to check in.
- **Check-in** (guided): the periodic review an advisor would run, every 3, 6 or 12 months: what was decided last time and how the figures moved, open to-dos from your decisions and any decision worth another look, today's balances against what the plan expected, life changes, a spending check, goals and priorities, assumptions and costs, and a wrap-up that records what changed. Past check-ins are kept as a history.
- **Decisions** (guided): the decisions an advisor walks you through, in the order they depend on each other. First, what "best" means: needs safe in at least a share of market histories you set (85% by default), then everything funded at the earliest date, then the most left for heirs after their tax; and, optionally, the most you could save a month. Then the figures: your home state now and any moves, this year's taxable income, anything impossible or inconsistent (contributions over this year's IRS limits, a joint IRA, Social Security above the maximum, a loan that never amortizes, cover that has ended), and every figure that moves funding by a point or more at ±10% that hasn't been checked in the last year, which hold up the decisions that rest on them. Then the basics (emergency cash, life cover, long-term care, estate documents), goal priorities you see differently, the freedom date and saving, the bridge to 59½ and health cover to 65, where saving goes and whether as Roth or traditional, Social Security claiming, withdrawal order and Roth conversions (with a year-by-year tax table), which state is home, market outlook, stock/bond mix in freedom, fees, a spending guardrail for bad markets, the home, a big purchase and the legacy. Each option is priced on your plan, one is recommended with its reasons and what would change it, and nothing is recorded until each of you agrees. A recorded decision applies its option, adds its to-dos, and asks for another look when what it rested on changes, when the advisor would now choose differently, or after its review period. Decisions that rest on something the model can't see yet (health-insurance subsidies, a state without full rules) are marked provisional.

- **Overview**: the answer in one sentence, what today's path pays for (needs / wants / wishes), the chance the money lasts, the projection, your biggest moves and next steps.
- **Goals**: what freedom should hold, in each of your words. Each goal is a need, want or wish; switch to "Each of you" to give separate views and see where you differ.
- **What if**: try decisions on a draft (date, saving, Social Security age, lifestyle, downsizing, legacy, market outlook) and watch the outcome change; adopt it when you agree.
- **Money**, in four tabs: **People** (who you are, pay, when each of you stops working), **Assets** (savings, your home and other assets: property, a business, anything you could sell), **Income** (Social Security with claiming age, other income) and **Protection** (life insurance). Each tab has its own address, e.g. `#/money/assets`.
- **Assumptions**: cautious / middle / optimistic defaults, and what each assumption moves.
- **Year by year**: the full projection with commentary and the years when things happen.
- **Next steps**: what to decide yourselves and what to take to a fee-only planner, tax advisor, estate attorney or insurance broker, with printable questions.

## Model

Monthly, in today's dollars. Before freedom the balance earns the "while saving" real return, gets the monthly contribution and pays any goals dated before freedom. From freedom, each month's goal costs minus income are withdrawn (grossed up by the withdrawal tax) and the rest earns the "in freedom" real return. Income counts only from the freedom date; Social Security is adjusted for claiming age (70% at 62, 100% at 67, 124% at 70). Inflation is used only to show future-dollar figures.

The withdrawal tax is worked out year by year (`src/taxplan.ts`, `src/tax.ts`) unless you type your own. Savings are kept by how they're taxed (each person's pre-tax accounts, Roth, brokerage, cash, HSA). Each year it takes required withdrawals (from 73, or 75 if born 1960 or later, by the IRS Uniform Lifetime Table), converts to Roth up to a chosen bracket if you choose to, draws the rest in your chosen order (brokerage and cash, then pre-tax, HSA, Roth; or a little from each), and charges federal income tax (2026 brackets, standard and 65+ deductions, the 2025–2028 senior deduction, tax on up to 85% of Social Security, 0/15/20% on gains, the 3.8% investment income tax), the home state's income tax, Medicare's income-related premiums from income two years earlier, and the 10% penalty on pre-tax money drawn before 59½. A couple files jointly, the survivor single from the year after the first death, and pre-tax savings roll to the survivor. Indexed amounts stay level in today's dollars; amounts the law doesn't index (Social Security's thresholds, the investment income tax threshold, the senior deduction) shrink with inflation. The share of withdrawals that goes to tax becomes the projection's withdrawal tax. Sources: IRS Rev. Proc. 2025-32 and 2026-35, CMS 2026 and 2027 Medicare premium fact sheets, IRS Pub. 590-B, IRS fact sheet FS-2025-03. Simplified: brokerage is taken as half gain when sold, dividends aren't taxed as earned, Roth money is reachable any time, the rule of 55 isn't applied, and take-home pay stands in for wages when filling brackets.

State tax follows where you live: a home state now and any moves from a date (Decisions → figures step, and a "which state is home" decision). Each year is taxed by the state that's home mid-year, and the state that's home at the last death sets any estate or inheritance tax on what heirs receive. States with full rules live in `src/states/`, one module each, with sources and limits: Florida (no income, estate or inheritance tax) and North Carolina (flat 3.99% from 2026 on federal AGI less Social Security and a $25,500 joint / $12,750 single deduction that isn't indexed; pensions, IRA withdrawals, conversions and gains taxed; no estate tax). Any other state uses one flat rate you set. To add a state, write its module against `StateRules` (`src/states/types.ts`) and list it in `src/states/index.ts`.

Each person has their own age for stopping work. Freedom starts when the first of you stops; until the other stops too, their take-home pay counts as income and their share of the monthly saving keeps going (their own accounts plus half of joint ones, or half of a single total). Health cover before Medicare starts for each person when they stop working. Goals and income can start or end when a particular person stops working or once you both have.

A pension, annuity or other income can be paid as yearly payments or as one lump sum. A lump sum joins your savings in the month it's paid, before or after freedom, and is taxed as you draw on it like the rest of your savings.

Your home, other property, a business or anything else you could sell is an asset, kept apart from savings: the plan never spends it unless you plan to sell. Each has a value that grows at its own real rate, what you paid, any loan, net rent or distributions (counted from freedom), and a plan: keep it, sell it, or (for the home you live in) downsize. Loan payments are fixed in dollars of the day, so in today's dollars they shrink with inflation; they count as a cost from freedom, since pay covers them before. A sale brings the price less selling costs, the loan and a flat tax on the gain (after the $250,000 each, $500,000 for a couple, home-sale exclusion) into savings that month. Downsizing sells the home and buys the next one at the same time; the next home's price and its own tax, insurance and upkeep are needs you enter, and the old home's upkeep ends with the sale. Goals can be tied to an asset: the goal that buys it later, and upkeep that only runs while you own it. Assets don't move with the market histories: their values are steady estimates.

The home you live in can also be borrowed against with a reverse mortgage: draws as a lump sum or yearly, nothing to repay while you live there, interest building on the balance, repaid from the sale or from what the home leaves, never more than it's worth. A rental's depreciation (claimed so far and each year) is taxed back at 25% when it sells; the rest of the gain at the gains rate.

Each plan runs until both of you reach your plan-through ages. When the first of you dies, their Social Security stops and the survivor gets the larger of the two benefits. Life insurance: premiums are a cost from freedom (fixed in dollars of the day), term cover pays only if the insured dies before it ends, a payout joins savings that month, and a policy that pays at the second death goes to your heirs and counts toward a legacy target. The early-death check on What if replays the plan with one of you dying at a chosen age: their pay (less what it saved and what they no longer spend) and saving stop, living and travel costs drop to the survivor's share (70% by default), their built-in health costs end, and it finds the life cover that would keep the survivor as funded as the plan is now.

The nest egg needed depends on your legacy choice: live off returns (keep the principal), leave a set amount, or spend it all. When leaving a set amount, what your assets are worth at the end, less selling costs and loans, counts toward it unless you switch that off. Needs, wants and wishes are priced as layers so you can see which ones today's path pays for.

Built-in costs are added on top of your goals, because nearly every household has them whether or not they're listed: health insurance before Medicare and health care on Medicare (per person, rising faster than inflation), long-term care late in life, and an unplanned-cost cushion (a share of recurring spending). Each has a sourced default and can be adjusted or switched off on Goals. Investment and advice fees are subtracted from returns, and Overview shows what tax and fees cost in dollars.

Chances come from 1,000 market histories (lognormal monthly returns at your return and swing assumptions) replaying the same cash flows. The histories are fixed, so comparing two plans compares the plans, not the luck.

Social Security for a couple follows the spouse and survivor rules: once both have claimed, a spouse gets up to half the other's full-age benefit less their own (someone with no record of their own claims at 67), reduced if taken before 67 and with no credits for waiting; after the first death the survivor keeps the larger benefit as paid, at least 82.5% of the other's full-age benefit if they claimed early, or with the delayed credits they'd built if they hadn't claimed yet. Not modelled: the reduction for a survivor who takes it before their own full age.

The "in freedom" return and swing describe a 60% stock portfolio. Choosing another mix on Decisions moves the return by an assumed 4-point stock premium over high-quality bonds for the difference, and the swing by the mix's own (stocks 17%, bonds 6%, little correlation). A spending guardrail, if you choose one, is replayed in every market history: each January in freedom, savings more than 20% behind the plan's median path trims wants and wishes by the chosen share for that year; needs are never cut. Decisions shows how often you'd be trimming.

Not modelled: health-insurance premium help before 65, rules for states without a module (a flat rate stands in), part-year state returns, home-equity lines of credit, a permanent policy's cash value. Next steps points to who handles them; Decisions marks the recommendations they affect as provisional.

Figures carry a source: a statement or your estimate, and a date. Changing a figure makes it your estimate as of that day; marking it on Decisions, or importing a spreadsheet with **Source** and **As of** columns, records a statement. IRS contribution limits and the Social Security maximum ship in `src/limits.ts` by year, with their sources (IRS Notice 2025-67 and 2026-66, Rev. Proc. 2025-19 and 2026-24, the SSA 2026 fact sheet); a year not yet there uses the latest known. Heirs are assumed to pay 20% on pre-tax accounts they inherit.

```sh
npm test           # engine invariants
npm run typecheck
```
