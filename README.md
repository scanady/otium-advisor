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
- **Check-in** (guided): the periodic review an advisor would run, every 3, 6 or 12 months: what was decided last time and how the figures moved, today's balances against what the plan expected, life changes, a spending check, goals and priorities, assumptions and costs, and a wrap-up that records what changed. Past check-ins are kept as a history.

- **Overview**: the answer in one sentence, what today's path pays for (needs / wants / wishes), the chance the money lasts, the projection, your biggest moves and next steps.
- **Goals**: what freedom should hold, in each of your words. Each goal is a need, want or wish; switch to "Each of you" to give separate views and see where you differ.
- **What if**: try decisions on a draft (date, saving, Social Security age, lifestyle, downsizing, legacy, market outlook) and watch the outcome change; adopt it when you agree.
- **Money**, in four tabs: **People** (who you are, pay, when each of you stops working), **What you have** (savings, your home and other assets: property, a business, anything you could sell), **What comes in** (Social Security with claiming age, other income) and **Protection** (life insurance). Each tab has its own address, e.g. `#/money/have`.
- **Assumptions**: cautious / middle / optimistic defaults, and what each assumption moves.
- **Year by year**: the full projection with commentary and the years when things happen.
- **Next steps**: what to decide yourselves and what to take to a fee-only planner, tax advisor, estate attorney or insurance broker, with printable questions.

## Model

Monthly, in today's dollars. Before freedom the balance earns the "while saving" real return, gets the monthly contribution and pays any goals dated before freedom. From freedom, each month's goal costs minus income are withdrawn (grossed up by the flat withdrawal tax) and the rest earns the "in freedom" real return. Income counts only from the freedom date; Social Security is adjusted for claiming age (70% at 62, 100% at 67, 124% at 70). Inflation is used only to show future-dollar figures.

Each person has their own age for stopping work. Freedom starts when the first of you stops; until the other stops too, their take-home pay counts as income and their share of the monthly saving keeps going (their own accounts plus half of joint ones, or half of a single total). Health cover before Medicare starts for each person when they stop working. Goals and income can start or end when a particular person stops working or once you both have.

A pension, annuity or other income can be paid as yearly payments or as one lump sum. A lump sum joins your savings in the month it's paid, before or after freedom, and is taxed as you draw on it like the rest of your savings.

Your home, other property, a business or anything else you could sell is an asset, kept apart from savings: the plan never spends it unless you plan to sell. Each has a value that grows at its own real rate, what you paid, any loan, net rent or distributions (counted from freedom), and a plan: keep it, sell it, or (for the home you live in) downsize. Loan payments are fixed in dollars of the day, so in today's dollars they shrink with inflation; they count as a cost from freedom, since pay covers them before. A sale brings the price less selling costs, the loan and a flat tax on the gain (after the $250,000 each, $500,000 for a couple, home-sale exclusion) into savings that month. Downsizing sells the home and buys the next one at the same time; the next home's price and its own tax, insurance and upkeep are needs you enter, and the old home's upkeep ends with the sale. Goals can be tied to an asset: the goal that buys it later, and upkeep that only runs while you own it. Assets don't move with the market histories: their values are steady estimates.

The home you live in can also be borrowed against with a reverse mortgage: draws as a lump sum or yearly, nothing to repay while you live there, interest building on the balance, repaid from the sale or from what the home leaves, never more than it's worth. A rental's depreciation (claimed so far and each year) is taxed back at 25% when it sells; the rest of the gain at the gains rate.

Each plan runs until both of you reach your plan-through ages. When the first of you dies, their Social Security stops and the survivor gets the larger of the two benefits. Life insurance: premiums are a cost from freedom (fixed in dollars of the day), term cover pays only if the insured dies before it ends, a payout joins savings that month, and a policy that pays at the second death goes to your heirs and counts toward a legacy target. The early-death check on What if replays the plan with one of you dying at a chosen age: their pay (less what it saved and what they no longer spend) and saving stop, living and travel costs drop to the survivor's share (70% by default), their built-in health costs end, and it finds the life cover that would keep the survivor as funded as the plan is now.

The nest egg needed depends on your legacy choice: live off returns (keep the principal), leave a set amount, or spend it all. When leaving a set amount, what your assets are worth at the end, less selling costs and loans, counts toward it unless you switch that off. Needs, wants and wishes are priced as layers so you can see which ones today's path pays for.

Built-in costs are added on top of your goals, because nearly every household has them whether or not they're listed: health insurance before Medicare and health care on Medicare (per person, rising faster than inflation), long-term care late in life, and an unplanned-cost cushion (a share of recurring spending). Each has a sourced default and can be adjusted or switched off on Goals. Investment and advice fees are subtracted from returns, and Overview shows what tax and fees cost in dollars.

Chances come from 1,000 market histories (lognormal monthly returns at your return and swing assumptions) replaying the same cash flows. The histories are fixed, so comparing two plans compares the plans, not the luck.

Not modelled: account-by-account taxes, Roth conversions, required minimum distributions, spousal Social Security benefits, home-equity lines of credit, a permanent policy's cash value. Next steps points to who handles them.

```sh
npm test           # engine invariants
npm run typecheck
```
