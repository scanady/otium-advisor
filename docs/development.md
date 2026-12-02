# Developing Otium

For changing Otium itself. To use it, the [README quick start](../README.md#quick-start) is all you need.

[← Back to the README](../README.md)

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the app on http://127.0.0.1:5317 with your plan (`data/plan.json`) |
| `npm run sample` | Runs it on http://127.0.0.1:5318 with a made-up household saved to `.sample/plan.json`. Use this for development, never your plan |
| `npm test` | Runs the test suite (engine invariants, tax, persistence, fixtures, …) |
| `npm run typecheck` | Type-checks the project |
| `npm run check:format` | Checks that money is formatted only through `src/format.ts` |
| `npm run build` | Type-checks and builds a static bundle into `dist/` |

`PLAN_FILE=<path> npm start` points the app at any other plan file.

## Working rules

- Development and testing use `npm run sample`, never your plan. New fields reach your plan through migrations in `normalizePlan` (`src/plan.ts`) when the app loads it; nobody edits the file by hand.
- [`PRODUCT.md`](../PRODUCT.md) is the product truth: who it's for, what it must do, its principles. [`DESIGN.md`](../DESIGN.md) is the visual and interaction authority. Read both before changing a page.

## Where to look in the code

| Area | Where |
|---|---|
| Plan shape, defaults, sample household, migrations | `src/plan.ts` (`normalizePlan`) |
| Projection engine and market histories | `src/engine.ts`, `src/*.worker.ts`, `src/useProjection.ts` |
| Federal tax and withdrawal strategy | `src/tax.ts`, `src/taxplan.ts` |
| State tax, one module per state | `src/states/` |
| Contribution limits and Social Security maximum by year | `src/limits.ts` |
| Decide: decisions, advisor, check-ins | `src/decisions/`, `src/decide/`, `src/pages/decide/`, `src/review.ts` |
| Pages and guided setup | `src/pages/`, `src/pages/setup/` |
| Spreadsheet import and export | `src/transfer.ts`, `src/components/ImportExport.tsx` |
| Saving the plan file and backups (dev-server plugin) | `server/planStore.ts` |
| Money formatting | `src/format.ts` |

## Reviewing the interface

`src/fixtures/households.ts` holds made-up households that put the app in states the sample never reaches: `blank`, `single`, `retired`, `underfunded`, `wellfunded`, `checkin-due`, `checkin-half` (a check-in half done, seeded into browser storage), `long-names` and the `sample` itself. Each is a function of today's date, so they stay current, and a test loads every one with no repairs and no NaN.

`scripts/capture.md` is a recipe (run with the eval `browser` tool against a throwaway dev server on port 5330 with `PLAN_FILE=/tmp/otium-capture/plan.json`; there is no `npm run capture`, since `puppeteer-core` isn't a dependency) that opens each household in light and dark at 1440 and 390 wide and saves full-page screenshots to `/tmp/otium-review/<household>/<theme>-<width>-<page>.png`. It never touches `data/plan.json` or the other dev servers.
