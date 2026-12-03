# Otium

### Will we be OK when we stop working, and what should we do about it?

**Otium is a private retirement planner you run on your own computer.** You tell it the life you want after work. It tells you, in plain words, whether you're on track, how sure that is, and what to decide next.

![Otium's Overview: freedom in September 2035, needs safe in 67 of 100 futures, sliders to try a different date or saving, and a grid of 100 possible futures](docs/images/overview.png)

<sub>The sample household that ships with Otium. Every figure is made up.</sub>

## Why Otium?

Most people planning retirement end up with one of two things. One is a spreadsheet that gives a single number and no confidence. The other is an advisor's report built around accounts and products, not around the life they actually want. Big questions stay unanswered:

- *Can we stop at 60? What would it take to stop earlier?*
- *Is our money enough for the things that matter most, even if markets go badly?*
- *Should we claim Social Security early or wait? Keep the house or downsize?*
- *What should we ask our planner, tax advisor or lawyer?*

Otium is built to answer exactly those:

- **It starts from your life, not your accounts.** You list your goals (the home, the trips, helping the kids, what you leave behind) and mark each one a *need*, *want* or *wish*. Otium works out what they cost and whether you can pay for them.
- **It gives you one honest answer.** Instead of a single guess, it replays your plan through 1,000 possible markets: *"Your needs are safe in 67 of 100 futures."*
- **It helps you decide, not just look.** Each decision (when to stop, how much to save, when to claim) shows its options side by side with their effect, recommends one and explains why.
- **It's built for two.** Couples sit at one screen. Each partner says what matters in their own words, and nothing gets decided until both agree.
- **It's completely private.** No account, no cloud, no tracking, no AI. Your plan is one file on your computer.

The name: *otium* is what the Romans called the time after a working life, spent on what you value. Otium calls it **freedom**.

### Who it's for

Couples in the US planning their future together, and individuals too. Otium is designed around two people deciding as one: each says what matters in their own words, differences come out, and decisions are recorded only when both agree. Planning alone works the same way, minus the second voice. Maybe you're doing it yourself. Maybe you have an advisor and want to check the numbers and come with better questions. Otium knows US tax and Social Security rules. You don't need to be a finance expert: if you can roughly say what you have, what you earn and what you want, Otium does the rest.

## Try it in 2 minutes

With [Node.js](https://nodejs.org/) 22.12+ installed:

```sh
git clone https://github.com/scanady/otium-advisor.git && cd otium-advisor
npm install
npm start          # opens http://127.0.0.1:5317 with a sample household to explore
```

When you're ready, click **Set up your plan** to enter your own figures. Full steps: [Quick start](#quick-start).

## Contents

- [Why Otium?](#why-otium) · [Who it's for](#who-its-for)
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

![A decision on Decide: options for freedom date and saving, priced on needs safe, everything funded, freedom date and to heirs, with the advisor's suggestion and a tick box for each partner](docs/images/decision.png)

More screens, page by page: [A tour of Otium](docs/tour.md).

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

Change any goal, figure or decision and the answer updates at once. See [A tour of Otium](docs/tour.md) for every page.

## Key concepts

- **Freedom** — the time after work. Freedom starts when the first of you stops working.
- **Needs, wants and wishes** — how much each goal matters. Otium prices them as layers, so you see which ones today's path pays for.
- **Needs safe in N of 100 futures** — the headline. Your plan is replayed through 1,000 market histories; this is the share in which your needs stay funded.
- **Steady path** — the plan with average returns every year. Useful for "what changes if…", never a substitute for the headline.
- **Today's dollars** — every figure is in today's money, so amounts decades out still mean something.
- **Built-in costs** — costs nearly every household has whether or not they list them. Included by default, sourced, and adjustable.

The full method, including what isn't modelled, is in [How the model works](docs/how-the-model-works.md).

## Private by construction

- Runs on `127.0.0.1` only; nothing on the network can reach it.
- No account, cloud, analytics, third-party fonts or scripts, and no AI calls.
- Your plan is one file, `data/plan.json`, in this folder. It is git-ignored and backed up to `data/backups/` each time the app starts.

Details, backups and how to restore or move your plan: [Your data](docs/your-data.md).

## Quick start

### Prerequisites

- [Node.js](https://nodejs.org/) 22.12 or later (comes with npm). Check with `node -v`.
- [Git](https://git-scm.com/), or download the repository as a ZIP from GitHub.

### Install and run

```sh
git clone https://github.com/scanady/otium-advisor.git
cd otium-advisor
npm install
npm start
```

Your browser opens at **http://127.0.0.1:5317** on a sample household. A banner says *"Sample household. Every figure is made up."*

### Make it yours

Click **Set up your plan** in the banner, choose **Just me** or **The two of us**, and follow the nine steps. Everything saves as you type.

To stop Otium, press Ctrl+C in the terminal. Run `npm start` again whenever you want to come back; your plan is where you left it.

### What to do next

- First time? Follow [Make your first plan](docs/quickstart-first-plan.md): what to have on hand, each setup step, and how to read and act on the answer.
- Want to see every page first? Take [the tour](docs/tour.md).
- Want to know why a figure is what it is? Read [How the model works](docs/how-the-model-works.md).

## Contributing

Otium is young and there's real work to do. Contributions are welcome, especially if you know personal finance, tax or US state rules. Good places to start:

- **Add your state.** State tax has full rules only for Florida and North Carolina; every other state uses a flat rate. Each state is one self-contained module in `src/states/`.
- **Fill a gap in the model.** [How the model works](docs/how-the-model-works.md) lists what isn't modelled yet, such as health-insurance subsidies before 65 and part-year state returns.
- **Check the math.** Find a figure that looks wrong? Open an issue with the sample household or a made-up example. Never share your real plan.

Develop against the made-up household, never your own plan:

```sh
npm run sample     # http://127.0.0.1:5318, saved to .sample/ (runs alongside npm start)
npm test
npm run typecheck
```

Before changing a page, read [`PRODUCT.md`](PRODUCT.md) (who it's for, what it must do) and [`DESIGN.md`](DESIGN.md) (visual and interaction rules). Commands, code map and interface review: [Developing Otium](docs/development.md).

## License

This repository doesn't include a license yet.

## Additional resources

- [Make your first plan](docs/quickstart-first-plan.md)
- [A tour of Otium](docs/tour.md)
- [How the model works](docs/how-the-model-works.md)
- [Your data](docs/your-data.md)
- [Developing Otium](docs/development.md)
- [`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md)

Otium is a planning tool, not financial, tax or legal advice. It points you to the professionals who can give that.
