# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Local web app: React + TypeScript + Vite, run with one command and used at localhost. Plan data lives in a plain JSON file inside the project folder (`data/plan.json`), excluded from git, read and written by a localhost-only endpoint on the dev server.

## Users

A couple planning their own financial future together, on their own machine. They are disappointed with their human financial advisor and want to see, in plain terms, whether their life goals are funded and what it takes to fund them. Two people: two ages, two incomes, two Social Security benefits.

## Product Purpose

Turn a household's life goals into financial targets, and help the two of them decide. The household describes what their "freedom period" (retirement) should hold: a home kept in Tampa, a family retreat in the North Carolina mountains, two big trips and several small ones each year, a lifestyle equivalent to today's, wealth that outlives them across generations, freedom at 59½. Goals are open-ended; these are illustrative, not a fixed list.

The app helps them:

1. **Plan what freedom should be**: each goal is a need, want or wish, and each partner can give their own view so differences surface and get talked through.
2. **Set assumptions** from sensible defaults (cautious / middle / optimistic), with each assumption's sensitivity shown.
3. **Decide**: try decisions (date, saving, Social Security timing, lifestyle, what you leave) as a what-if and see the impact live before making it the plan; the biggest moves are ranked.
4. **Decide, step by step**: a guided decision session that checks the figures first, then takes each decision in dependency order, prices every option, recommends one against the household's stated objective (needs safe, then everything funded soonest, then most left to heirs after tax) with what would change it, records it only when both agree, and tracks its to-dos and when to look again.
5. **Optimize with help**: rule-based next steps grouped by who can help (the two of them, a fee-only planner, tax advisor, estate attorney, insurance broker), with questions to bring.
6. **Get started and keep it current**: a guided setup session and periodic check-ins (every 3, 6 or 12 months), like a planner's onboarding and reviews, with a saved history of what changed and the decisions and to-dos still open.
7. **See it**: answer-first sentences, a needs/wants/wishes funding bar, how many of 100 futures keep needs safe, and commentary beside the numbers.

Success: the couple can change a goal or a decision and immediately see what it does to the freedom date, the saving needed and how many futures keep the money lasting, and they leave knowing what to do next and whom to ask.

## Positioning

Private by construction. No account, no cloud, no telemetry, no LLM: the numbers never leave the machine. The browser on that machine keeps a few working things beside the plan file, never inside it and never sent anywhere: the theme, changes not yet kept, a recovery copy of an unsaved plan (only while saving is failing), the advisor's and the ranked moves' results cached by plan and day (IndexedDB), progress in Set up and in a check-in, what was set aside on Decide, and question ticks and notes. Goals come first; accounts and products come later.

## Operating Context

Used occasionally and deliberately, often by two people at one screen, revisiting the plan when life changes or once a quarter. Inputs are estimates in today's dollars.

## Capabilities and Constraints

- Goals (needs/wants/wishes, each partner's view), income incl. Social Security claiming age, savings, home and other assets (property, business; value, loan, rent, sale or downsize), assumptions → targets, gap, saving needed, earliest freedom, needs/wants/wishes funded, chance the money lasts, year-by-year projection, ranked decisions, next steps.
- Built-in costs beyond the goals (health before and on Medicare, long-term care, unplanned-cost cushion) are included by default, sourced, visible and adjustable; investment fees reduce returns and are shown in dollars.
- Steady projection in today's (real) dollars. Goal costs grow at a real rate by kind (health above inflation), adjustable per goal; pensions and annuities can be fixed in dollars, so they lose value to inflation. The futures are 1,000 seeded market histories (lognormal returns) replaying the same cash flows, shown as 100; the headline is how many keep needs safe.
- What you leave is modelled: spend it all, leave a target amount (assets count at their end value less selling costs and loans, by default), or live off the returns.
- Life insurance and an early-death check (survivor's Social Security, lost pay and saving, survivor spending, cover needed); reverse mortgages on the home; depreciation recapture on rentals.
- Federal income tax worked out year by year from the accounts, income and strategy (brackets, Social Security taxation, gains rates, required withdrawals, Roth conversions, Medicare income-related premiums, early-withdrawal penalty). State income and estate tax by home state over time, from one pluggable module per state (Florida and North Carolina so far; a flat rate for others). Spousal and survivor Social Security, the stock/bond mix in freedom, and a spending guardrail after bad markets. Out of scope: health-insurance subsidies, part-year state returns, home-equity lines, account aggregation. Guidance points to the professionals who handle these.
- No network requests at runtime beyond localhost. No third-party fonts, scripts, or analytics. What the browser keeps is listed under Positioning, and the app says so in Settings and in its footer.

## Evidence on Hand

None. All shipped example data is synthetic and must be labelled as such. No real figures, testimonials, or performance claims.

## Product Principles

1. Privacy is structural, not a setting: nothing leaves the machine, and what the browser keeps for convenience is named and never part of the plan.
2. Goals before accounts: start from the life, derive the money.
3. Every number explains itself: show the assumption behind each target.
4. Honest about uncertainty: name what a deterministic plan cannot see.
5. Two people, one plan: legible at a shared screen.
6. Do it right by default, override anytime: anything the app can work out (names, owners, start and end dates, a tax rate from the account mix, the check-in rhythm, built-in costs) is filled in and kept up to date; typing your own value always wins, and there's a way back to automatic. Never make someone name or calculate something just to proceed.
