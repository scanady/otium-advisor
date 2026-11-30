# Haus Advisor

A private, goal-first retirement ("freedom") planner that runs only on your computer.

```sh
npm install
npm start          # opens http://127.0.0.1:5317
```

## Privacy

- The app is served on `127.0.0.1` only and rejects requests addressed to any other host.
- Your plan is saved to `data/plan.json` in this folder. `data/` is git-ignored.
- No accounts, cloud, analytics, third-party fonts or scripts, and no LLM calls. A Content-Security-Policy blocks outside connections.
- Back up or move your plan by copying `data/plan.json`.

## What it answers

1. What your goals cost each year in the freedom period.
2. The nest egg needed on the freedom date, under your legacy choice: live off returns (keep the principal), leave a set amount, or spend it all.
3. Where your current savings and monthly saving land by then.
4. The monthly saving that closes the gap, and the earliest freedom date your current saving reaches.
5. A year-by-year projection.

## Model (v1)

Monthly, deterministic, in today's dollars. Before freedom the balance earns the "while saving" real return, gets the monthly contribution and pays any goals dated before freedom. From freedom, each month's goal costs minus income are withdrawn (grossed up by the flat withdrawal tax) and the rest earns the "in freedom" real return. Income streams count only from the freedom date. Inflation is used only to show future-dollar figures.

Not modelled yet: market volatility (Monte Carlo), account-by-account taxes, Roth conversions, RMDs.

```sh
npm test           # engine invariants
npm run typecheck
```
