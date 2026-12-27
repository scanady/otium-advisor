# Kumiren

Build your plan together. Refine it as life changes.

Two apps share one name: **Kumiren Freedom**, for the life you want after work, and **Kumiren Estate**, for what happens to what you have. Each uses its full name where it says what it is (the menu, page titles, when one points to the other). Inside a sentence about the advice, "Kumiren" is enough. Everything here up to the Kumiren Estate section is about Kumiren Freedom.

<!-- impeccable:product-schema 1 -->

## Platform

Web. Planned domains: `kumiren.smolderlabs.com` for development and `kumiren.com` for production. The current local server is not for public deployment.

## Stack

Local web app: React + TypeScript + Vite, run with one command and used at localhost. Plan data lives in plain JSON files inside the project folder (`data/household.json` for the household's facts, `data/freedom.json` for the freedom plan), excluded from git, read and written by an endpoint that answers only this machine (and, if the household routes it there with `tailscale serve`, this machine's name on their own Tailscale tailnet).

## Users

A couple planning their own financial future together, on their own machine. They are disappointed with their human financial advisor and want to see, in plain terms, whether their life goals are funded and what it takes to fund them. Two people: two ages, two incomes, two Social Security benefits.

## Product Purpose

Turn a household's life goals into financial targets, and help the two of them decide. The household describes what their "freedom period" (retirement) should hold: a home kept in Tampa, a family retreat in the North Carolina mountains, two big trips and several small ones each year, a lifestyle equivalent to today's, wealth that outlives them across generations, freedom at 59½. Goals are open-ended; these are illustrative, not a fixed list.

The app helps them:

1. **Plan what freedom should be**: each goal is a need, want or wish, and each partner can give their own view so differences surface and get talked through.
2. **Set assumptions** from sensible defaults (cautious / middle / optimistic), with each assumption's sensitivity shown.
3. **Decide**: try decisions (date, saving, Social Security timing, lifestyle, what you leave) as a what-if and see the impact live before making it the plan; the biggest moves are ranked.
4. **Decide, step by step**: a guided decision session that checks the figures first, then takes each decision in dependency order, prices every option, recommends one against the household's stated objective (the core funded on the planned path and needs still met in a worse market; on the freedom date, once both are met, keeping what they have unless something gets freedom sooner or asks less; elsewhere, then the sooner freedom date, then the most added in a better market) with what would change it, records it only when both agree, and when to look again. Each decision's steps then carry it out: how, who, by when, and what shows it is done, and it says what the plan counts on that hasn't happened yet. **To do** puts the steps of both apps, and the jobs that come round every year, in one list and calendar.
5. **Optimize with help**: rule-based next steps grouped by who can help (the two of them, a fee-only planner, tax advisor, estate attorney, insurance broker), with questions to bring.
6. **Get started and keep it current**: a guided setup session and periodic check-ins (every 3, 6 or 12 months), like a planner's onboarding and reviews, with a saved history of what changed and the decisions and to-dos still open.
7. **Know where each goal stands**: on track, at risk, not funded yet or done, with why, and what money beyond every goal could do.
8. **See it**: answer-first sentences, a needs/wants/wishes funding bar, "If things go differently" (the nest egg on your plan, in a worse and in a better market, with a warning line and what you can do now), and commentary beside the numbers.

Success: the couple can change a goal or a decision and immediately see what it does to the freedom date, the saving needed and whether the core is funded and what happens if markets go differently, and they leave knowing what to do next and whom to ask.

## The freedom answer

Kumiren plans a **freedom period**, not a retirement: built-in costs and needs, the wants that make it the life described, what you leave, and wishes if things go well. It answers two questions, each in its own place:

1. **Is our freedom funded?** On the household's assumptions (Cautious, Middle or Optimistic, or their own figures) applied every year, today's steady path. The ring and one sentence: "Freedom funded." or "Freedom 53% funded. Wants are cut (…)". Coverage.
2. **If things go differently, what happens, how would we see it coming, and what can we do now?** The 1,000 seeded market runs that swing around those same assumptions. The preset only sets the planned path, so Cautious plus a worse market is doubly cautious, as those households chose. The section shows the nest egg year by year on three paths (your plan, a worse market, a better market) with freedom, where a worse market starts cutting and a **warning line** marked: a balance for each year, on or above which you're on or near your plan and under which you're on course for a worse market (the balance a quarter of the runs fall below, held between the worse market and the plan; each check-in compares today's nest egg with it). Beneath it: one line per path naming only what differs from the plan, "How you'd see it coming", "What you can do now" (up to three moves the advisor prices, ranked by what they do in the worse market) and the chance that needs last to the end against the household's bar.

- **Core:** built-in costs, needs, wants, and what you leave (when the household chose to live off the returns or leave a set amount; spending it all adds nothing). **Stretch:** wishes.
- **Cut order:** what goes first when money runs short, set by the household (default: wishes, then wants, then what you leave). Built-in costs and needs are never cut. Within a layer, goals are cut lowest priority first.
- **Ranking the runs:** each run is placed by how far down the cut order its money reaches, ties broken by what is left at the end. **A worse market** is the run at the 10th percentile of that ranking (one of the worst 10 in 100) and **a better market** the one at the 75th (it beats three in four); each is one real run. The spending guardrail is part of the cut order: a run that trims is not fully funded. The rarity is said once, where the section introduces the two markets, and never as a tag on them.
- **Two figures, never mixed:** *funded* is coverage; a chance is a percentage of market runs ("needs last to the end in 67% of market runs").
- **Two bars:** the core is funded on your plan; needs are still met in a worse market (its level adjustable, "your bar is 85%"). The advisor ranks options by meeting both, then (if none do) core coverage on plan and needs in the worse market, then what the worse market funds, the sooner freedom date, and what the better market adds. **The freedom date satisfices instead:** a household that already meets both bars is told to keep what it has, unless another option that meets both gives sooner freedom or asks less saving; the better of the rest is named as what choosing it would add (more for heirs, say), never as the answer. When nothing meets both bars there is no recommendation: what would is listed first, and the best compromise is marked and selected until the household picks. An option that needs more saving than today can't be recommended while the most the household could save is unknown; it asks for that figure in place.

## Positioning

Private by construction. No account, no cloud, no telemetry, and Kumiren itself calls no LLM: the numbers never leave the machine unless the household turns on assistant access (off by default, in Settings), which lets an AI assistant they run read the plan, price changes on Kumiren's own engine and suggest them. It can never change the plan: each suggestion waits on Decide until everyone in the plan agrees, and Settings lists every call it made. What it reads goes wherever that assistant runs; a local model keeps it on the machine. The browser on that machine keeps a few working things beside the plan file, never inside it and never sent anywhere: the theme, changes not yet kept, a recovery copy of an unsaved plan (only while saving is failing), the advisor's and the ranked moves' results cached by plan and day (IndexedDB), progress in Set up and in a check-in, what was set aside on Decide, and question ticks and notes. Goals come first; accounts and products come later.

## Operating Context

Used occasionally and deliberately, often by two people at one screen, revisiting the plan when life changes or once a quarter. Inputs are estimates in today's dollars.

## Capabilities and Constraints

- Goals (needs/wants/wishes, each partner's view), income incl. Social Security claiming age, savings, home and other assets (property, business; value, loan, rent, sale or downsize), assumptions → targets, gap, saving needed, earliest freedom, needs/wants/wishes funded, the answer on and off the plan, year-by-year projection, ranked decisions, next steps.
- Built-in costs beyond the goals (health before and on Medicare, long-term care, unplanned-cost cushion) are included by default, sourced, visible and adjustable; investment fees reduce returns and are shown in dollars.
- Steady projection in today's (real) dollars. Goal costs grow at a real rate by kind (health above inflation), adjustable per goal; pensions and annuities can be fixed in dollars, so they lose value to inflation. The market runs are 1,000 seeded market histories (lognormal returns) replaying the same cash flows.
- What you leave is modelled: spend it all, leave a target amount (assets count at their end value less selling costs and loans, by default), or live off the returns.
- Life insurance and an early-death check (survivor's Social Security, lost pay and saving, survivor spending, cover needed); reverse mortgages on the home; depreciation recapture on rentals.
- Federal income tax worked out year by year from the accounts, income and strategy (brackets, Social Security taxation, gains rates, required withdrawals, Roth conversions, Medicare income-related premiums, early-withdrawal penalty). State income and estate tax by home state over time, from one pluggable module per state (Florida and North Carolina so far; a flat rate for others). Spousal and survivor Social Security, the stock/bond mix in freedom, and a spending guardrail after bad markets. Out of scope: health-insurance subsidies, part-year state returns, home-equity lines, account aggregation. Guidance points to the professionals who handle these.
- Assistant access (off by default): an MCP endpoint (`/mcp`, bearer token) beside the plan store lets an assistant read the plan, price typed changes (`what_if`) and propose them (`propose_changes`). Proposals are kept in `data/assistant-proposals.json`, never in the plan; approving one on Decide records a decision (`assistant:<id>`) with who agreed and can be undone like any other. Every call is logged to `data/assistant-log.jsonl`.
- No network requests at runtime beyond localhost. No third-party fonts, scripts, or analytics. What the browser keeps is listed under Positioning, and the app says so in Settings and in its footer.

## Kumiren Estate

A companion app (`apps/estate`) for the same people, and for anyone who wants only this: it needs no freedom plan. It is an advisor for one question, **what should happen to what we have, and what would make that so?**

- **It advises first.** From what the money should do once they're gone, and who and what they have, it suggests wills, a living trust that finishes or one that carries on: why, beside the alternatives, and what would change its mind. Telling someone they don't need a trust is a good result.
- **The plan is one thing they can see and change:** how it works at each moment, what goes in, who runs it, and its terms. Every part starts with a suggestion. A choice against one is allowed, and goes in the attorney's brief.
- **It can be tried on a life:** lifespans, spending, a new marriage, a divorce, years of care, with the same life on all three kinds of plan. Beside a finished freedom plan it runs that plan's own projection, so it says how funded whoever is left would be, and what a gift at the first death would cost them. Without one, simpler figures stand in.
- **It ends in something done, not something to do:** each step has someone, a day, exact instructions and what proves it. Confirming one puts it on record, and the plan counts only what is on record, so a trust that is signed and empty is said to be. Beside it: a brief for the attorney, a page for each person named, a letter, and a yearly look.
- **It helps whoever is left.** A guide to what to do after a death, in order, written to the person who will be doing it. Given the date, it works out the deadlines. It records nothing else about the death, and changes no plan.
- **It helps whoever has to run it.** A handbook for when someone can't manage, and for running a trust year after year, written from this plan's own people and terms. Practice runs and outside checks find out, while there is time to fix it, whether any of it would work.
- **What is signed today stays apart from what they want.** There, no will is "state law decides" and no answer is "you haven't said yet".
- **The advice is rules, written down with sources** in the [estate playbook](docs/estate-playbook.md). No model writes it. No attorney has reviewed it yet. Every suggestion names the facts it rests on, each with its source, how settled it is and when it was last read ([the estate rules](docs/estate-rules.md)).
- It shares the household's facts with the freedom app, reads the rest of the plan, and changes none of it. What it knows about people and wishes stays in its own file, outside assistant access.
- **It drafts the papers most households need, in Florida and North Carolina so far:** a living trust, one that finishes or one that carries on, with the page a bank asks for and how to fill it, a will, a list of belongings, a power of attorney for money, who speaks for them to doctors, a living will, a release of health records, and who raises the children. The clauses are fixed and filled in from their answers, so the same answers always give the same words, and each clause that rests on a law names it. It names only people the household chose, leaves a blank for what it hasn't been told, and doesn't write a paper it can't write well: it says why, and where to get help without paying much. **No attorney has reviewed the clauses, so every page is marked as a draft and not ready to sign.** It doesn't draft a trust that gives something at the first death or keeps a business going: it says so, and an attorney works from the brief.
- It is planning help, not legal advice.

## Evidence on Hand

None. All shipped example data is synthetic and must be labelled as such. No real figures, testimonials, or performance claims.

## Product Principles

1. Privacy is structural: nothing leaves the machine, and what the browser keeps for convenience is named and never part of the plan. The one opening is assistant access, which the household turns on themselves, that is read-and-suggest only, and that says what it read.
2. Goals before accounts: start from the life, derive the money.
3. Every number explains itself: show the assumption behind each target.
4. Honest about uncertainty: name what a deterministic plan cannot see.
5. Two people, one plan: legible at a shared screen.
6. Do it right by default, override anytime: anything the app can work out (names, owners, start and end dates, a tax rate from the account mix, the check-in rhythm, built-in costs) is filled in and kept up to date; typing your own value always wins, and there's a way back to automatic. Never make someone name or calculate something just to proceed.
