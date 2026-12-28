# Kumiren

### Build your plan together. Refine it as life changes.

**Kumiren is a pair of private planners you run on your own computer.** Kumiren Freedom, described first, plans your retirement; [Kumiren Estate](#kumiren-estate) plans what happens to what you have.

**Kumiren Freedom:** You tell it the life you want after work. It tells you, in plain words, whether you're on track, how sure that is, and what to decide next.

![Kumiren Freedom's Overview: freedom in September 2035, how much of the plan is funded on its assumptions, sliders to try a different date or saving, and what happens if things go differently](docs/images/overview.png)

<sub>The sample household that ships with Kumiren. Every figure is made up.</sub>

> **For personal use only.** Kumiren is a planning tool, not financial, tax or legal advice. No attorney has reviewed the papers it drafts, so have one check them before you sign anything. See [USAGE.md](USAGE.md) and the [license](LICENSE.md), which doesn't allow commercial use.

## Why Kumiren?

Most people planning retirement end up with one of two things. One is a spreadsheet that gives a single number and no confidence. The other is an advisor's report built around accounts and products, not around the life they actually want. Big questions stay unanswered:

- *Can we stop at 60? What would it take to stop earlier?*
- *Is our money enough for the things that matter most, even if markets go badly?*
- *Should we claim Social Security early or wait? Keep the house or downsize?*
- *What should we ask our planner, tax advisor or lawyer?*

Kumiren is built to answer exactly those:

- **It starts from your life, not your accounts.** You list your goals (the home, the trips, helping the kids, what you leave behind) and mark each one a *need*, *want* or *wish*. Kumiren works out what they cost and whether you can fund them.
- **It gives you one honest answer.** Instead of a single guess, it shows how much of your freedom is funded on your own assumptions, then replays the plan through 1,000 possible markets to show what happens if things go differently: *"Freedom funded. In a worse market, Small trips and the second car get cut from 2041."* It also shows how you'd see a bad run coming and what you can do now.
- **It helps you decide, not just look.** Each decision (when to stop, how much to save, when to claim) shows its options side by side with their effect, recommends one and explains why.
- **It's built for two.** Couples sit at one screen. Each partner says what matters in their own words, and nothing gets decided until both agree.
- **It's completely private.** No account, no cloud, no tracking, no AI. Your plan is one file on your computer.

Kumiren calls the time when you no longer need to work **freedom**.

### Who it's for

Couples in the US planning their future together, and individuals too. Kumiren is designed around two people deciding as one: each says what matters in their own words, differences come out, and decisions are recorded only when both agree. Planning alone works the same way, minus the second voice. Maybe you're doing it yourself. Maybe you have an advisor and want to check the numbers and come with better questions. Kumiren knows US tax and Social Security rules. You don't need to be a finance expert: if you can roughly say what you have, what you earn and what you want, Kumiren does the rest.

## Try it in 2 minutes

With [Node.js](https://nodejs.org/) 22.12+ installed:

```sh
git clone https://github.com/scanady/otium-advisor.git kumiren && cd kumiren
npm install
npm start          # opens http://127.0.0.1:5317 with a sample household to explore
```

When you're ready, click **Set up your plan** to enter your own figures. Full steps: [Quick start](#quick-start).

## Contents

- [Why Kumiren?](#why-kumiren) · [Who it's for](#who-its-for)
- [What else it does](#what-else-it-does)
- [How it works](#how-it-works)
- [Key concepts](#key-concepts)
- [Private by construction](#private-by-construction)
- [Quick start](#quick-start), then [Make your first plan (20 minutes)](docs/quickstart-first-plan.md)
- [Contributing](#contributing)
- [License](#license) · [Additional resources](#additional-resources)

## What else it does

- **Lets you try anything without risk.** **Explore freely** is a sandbox; your plan changes only when you say so.
- **Sends you to the right professional with the right questions.** Every item names who can help (fee-only planner, tax advisor, estate attorney, insurance broker) and the questions to bring, collected into one printable list.
- **Handles the details that change the answer.** Federal and state tax year by year, required withdrawals and Roth conversions, spousal and survivor Social Security, your home and other assets, life insurance, and costs people forget (health care before and on Medicare, long-term care).
- **Keeps the plan current.** Check-ins every 3, 6 or 12 months walk you through what changed, like an advisor's review.

![A decision on Decide: choices for freedom date and saving, each priced on your plan, on whether needs last to the end, and on freedom date, with the advisor's suggestion and a tick box for each partner](docs/images/decision.png)

More screens, page by page: [A tour of Kumiren](docs/tour.md).

## How it works

```mermaid
flowchart LR
  A[Set up<br/>9 short steps] --> B[Overview<br/>the answer]
  B --> C[Decide<br/>one item at a time]
  C --> B
  C --> D[Check-in<br/>every 3, 6 or 12 months]
  D --> C
```

1. **Set up** (about 20 minutes, pause any time): who you are, your picture of freedom, goals, savings, income, built-in costs, how cautious to be.
2. **Overview** answers in one sentence and shows your biggest moves.
3. **Decide** takes the open decisions in the order they depend on each other. Try any option and see its effect on the plan right there; **Explore freely** is a sandbox for what-ifs.
4. **Check-ins** bring the plan back up to date and surface decisions that are due again.

Change any goal, figure or decision and the answer updates at once. See [A tour of Kumiren](docs/tour.md) for every page.

## Key concepts

- **Freedom** — the time after work. Freedom starts when the first of you stops working.
- **Needs, wants and wishes** — how much each goal matters. Kumiren prices them as layers, so you see which ones today's path pays for.
- **On your plan** — your assumptions applied every year (the steady path). The answer: is your freedom funded?
- **Core** — built-in costs, needs, wants and, if you chose to leave something, what you leave. Wishes are the stretch beyond it.
- **Cut order** — what goes first when money runs short: wishes, then wants, then what you leave, unless you change it. Built-in costs and needs are never cut.
- **A worse market and a better market** — two of the 1,000 made-up market histories your plan is replayed through, picked by how far down your cut order each reaches. A worse market is one of the worst 10 in 100; a better market beats three in four. The worse one names what gets cut and from when; the better one, the wishes it adds.
- **Warning line** — a balance for each year. Under it, you're tracking a worse market; each check-in compares your savings with it.
- **Chance** — how often something holds across the market runs, as a percentage: "needs last to the end in 67% of market runs". Never a share of anything funded.
- **Today's dollars** — every figure is in today's money, so amounts decades out still mean something.
- **Built-in costs** — costs nearly every household has whether or not they list them. Included by default, sourced, and adjustable.

The full method, including what isn't modelled, is in [How the model works](docs/how-the-model-works.md).

## Private by construction

- Runs on `127.0.0.1` only; nothing on the network can reach it. The one way in from another device is your own [Tailscale](https://tailscale.com/) tailnet, if you set it up (see [Run it with Docker](#run-it-with-docker)).
- No account, cloud, analytics, third-party fonts or scripts, and Kumiren makes no AI calls. Nothing you type leaves this computer, unless you turn on [assistant access](docs/assistant.md) so an assistant you run can read your plan and suggest changes. It is off until you turn it on, it can't change your plan, and Settings lists everything it read.
- Your plan is two files in this folder: `data/household.json` (the facts about you) and `data/freedom.json` (the plan). They are git-ignored and backed up to `data/backups/` each time the app starts.
- Your browser, on this computer, also keeps a few working things that are never part of the plan: your theme; changes you haven't kept yet (slider changes on Overview, what-ifs in Explore, the option, ticks and note on a decision before it is decided); where you are in Set up and in a check-in (with a copy of the plan as it was when the check-in began); what you set aside with Not now or Ask a pro; the questions you've ticked and the notes beside them; a recovery copy of your plan, written only while saving is failing and removed when a save goes through; and, in IndexedDB, the last figures the advisor and the ranked moves worked out for your plan, reused only for the same plan on the same day. Clearing this site's data in your browser removes all of it and leaves your plan file as it is.

Details, backups and how to restore or move your plan: [Your data](docs/your-data.md).

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later (comes with npm). Check with `node -v`.
- [Git](https://git-scm.com/), or download the repository as a ZIP from GitHub.

### Install and run

```sh
git clone https://github.com/scanady/otium-advisor.git kumiren
cd kumiren
npm install
npm start
```

Your browser opens at **http://127.0.0.1:5317** on a sample household. A banner says *"Sample household. Every figure is made up."*

### Make it yours

Click **Set up your plan** in the banner, choose **Just me** or **The two of us**, and follow the nine steps. Everything saves as you type.

To stop Kumiren, press Ctrl+C in the terminal. Run `npm start` again whenever you want to come back; your plan is where you left it.

### What to do next

- First time? Follow [Make your first plan](docs/quickstart-first-plan.md): what to have on hand, each setup step, and how to read and act on the answer.
- Want to see every page first? Take [the tour](docs/tour.md).
- Want to know why a figure is what it is? Read [How the model works](docs/how-the-model-works.md).

### Run it with Docker

No Node.js needed, only [Docker](https://docs.docker.com/get-docker/) with Compose. From the project folder:

```sh
docker compose up -d   # builds the image the first time, then serves http://localhost:5317
```

The container serves a built copy of the app and keeps your plan in `data/` in this folder, the same files `npm start` uses, backed up to `data/backups/` each time it starts. The folder is created on first start, and the plan is written as whoever owns it. It is published on this computer only (`127.0.0.1:5317`), and the plan store refuses requests addressed to any other host, so it is no more reachable than `npm start`. Stop it with `docker compose down`; after pulling a new version, `docker compose up -d --build`.

To keep the plan somewhere else, such as your home folder, copy `.env.example` to `.env` and set `KUMIREN_DATA` to that folder (`KUMIREN_DATA=/home/you/Kumiren`). Compose reads `.env` on every run, and git ignores it. For a single run, `KUMIREN_DATA=~/Kumiren docker compose up -d` does the same.

**From your other devices, over Tailscale.** If this computer is on a [Tailscale](https://tailscale.com/) tailnet, run once:

```sh
tailscale serve --bg --https=5317 http://127.0.0.1:5317   # Kumiren Freedom
tailscale serve --bg --https=5321 http://127.0.0.1:5321   # Kumiren Estate
```

The apps are then at `https://<this-computer>.<your-tailnet>.ts.net:5317` and `:5321` on every device signed into your tailnet, with Tailscale's HTTPS certificate, and the route survives restarts. Kumiren answers this machine's tailnet name with nothing to configure, and refuses requests that Tailscale Funnel brings in from the public internet. Anyone on your tailnet can read and change your plans, so share the tailnet only with people you'd hand this computer to. Remove a route with `tailscale serve --https=5317 off` (or `5321`).

Without Compose: `docker build -t kumiren . && docker run -d --init -p 127.0.0.1:5317:5317 -v "$PWD/data:/app/data" kumiren`.

## Kumiren Estate

A second app on the same folder, for what happens to what you have. It suggests wills or a trust and says why, shows how the plan would work through time, lets you try it on a hard life, and ends with a to-do list and a brief for your attorney. In Florida and North Carolina it also drafts the papers from your answers: a living trust, wills, powers of attorney, health papers and who raises the children. It works with or without a freedom plan. Where you have one, it already knows your people, accounts and home.

```sh
npm run estate     # http://127.0.0.1:5321
```

`docker compose up -d` starts both. It is planning help, not legal advice. The papers it drafts are for an attorney to check, not to sign as they are. Its advice and its papers follow the [estate playbook](docs/estate-playbook.md), and no attorney has reviewed either yet: read [Using Kumiren](USAGE.md) first.

## Contributing

Kumiren is young and there's real work to do. Contributions are welcome, especially if you know personal finance, tax or US state rules. Good places to start:

- **Add your state.** State tax has full rules only for Florida and North Carolina; every other state uses a flat rate. Each state is one self-contained module in `packages/engine/src/states/`. For estate papers, see [adding a state](docs/adding-a-state.md).
- **Fill a gap in the model.** [How the model works](docs/how-the-model-works.md) lists what isn't modelled yet, such as health-insurance subsidies before 65 and part-year state returns.
- **Check the math.** Find a figure that looks wrong? Open an issue with the sample household or a made-up example. Never share your real plan.

Develop against the made-up household, never your own plan:

```sh
npm run sample     # http://127.0.0.1:5318, saved to .sample/ (runs alongside npm start)
npm test
npm run typecheck
npm run check     # typecheck, every static check below, and the tests: run this before handing a change over
```

Before changing a page, read [`PRODUCT.md`](PRODUCT.md) (who it's for, what it must do) and [`DESIGN.md`](DESIGN.md) (visual and interaction rules). Commands, code map and interface review: [Developing Kumiren](docs/development.md).

### Reviewing the interface

The findings that kept coming back in design reviews are checked on every change. `npm run check` runs them all, and each also runs alone, naming the file and line it fails on:

| Command | Fails when |
|---|---|
| `npm run check:format` | a number or date is turned into text anywhere but `packages/engine/src/format.ts` (money is exact, an estimate has no cents, a rate has two decimals) |
| `npm run check:tokens` | a stylesheet or inline style types a font size, line height, letter spacing, radius or colour instead of a `:root` token from `packages/ui/src/theme.css` |
| `npm run check:words` | a string or JSX text uses a word `apps/freedom/src/glossary.ts` says is never used for that thing ("retirement", "scenario", "success rate"…), a button says "OK", "Submit", "Yes" or "No", or a button label is in Title Case. Keep a phrase that is right where it is with `// words-ok: <reason>` |
| `npm run check:links` | a `<button>` only changes the address (`onClick={() => go("decide")}`): somewhere to go is an `<a href>`. Keep one with `// links-ok: <reason>` |
| `npm run check:confirm` | the browser's `confirm` dialog is used: removing happens at once and offers Undo |

What only a rendered page can show is measured by the checks recipe in [`docs/reviewing-the-interface.md`](docs/reviewing-the-interface.md) (*Checks mode*). It opens every made-up household in `apps/freedom/src/fixtures/households.ts` on every page, at 1440 and 390 wide, in light and in dark, and prints a pass/fail table: no sideways scroll, the tab title is `<Place> · Kumiren`, one `<h1>`, no `NaN` or `undefined` in the text, no control under 24px (44px on a phone) or without a name, and every text size one of the `--text-*` tokens. It runs with the eval `browser` tool against a throwaway dev server (port 5420, a plan file under `/tmp`), reads the page with the design skill's page probe and never touches `data/plan.json`; there is no `npm run` for it because no browser driver is a dependency. The same file's first recipe photographs the pages for a visual review.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). You may use, change and share Kumiren for any noncommercial purpose. You may not sell it or use it commercially. That makes it source-available, not open source. The packages it depends on, and the copies of state laws in `packages/engine/law/`, keep their own terms.

To use it commercially, ask first: open an issue.

## Additional resources

- [Make your first plan](docs/quickstart-first-plan.md)
- [A tour of Kumiren](docs/tour.md)
- [How the model works](docs/how-the-model-works.md)
- [Your data](docs/your-data.md)
- [Developing Kumiren](docs/development.md)
- [`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md)

Kumiren is a planning tool, not financial, tax or legal advice. It points you to the professionals who can give that.
