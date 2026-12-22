# Developing Kumiren

For changing Kumiren itself. To use it, the [README quick start](../README.md#quick-start) is all you need.

[← Back to the README](../README.md)

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the app on http://127.0.0.1:5317 with your plan (`data/plan.json`) |
| `npm run sample` | Runs it on http://127.0.0.1:5318 with a made-up household saved to `.sample/plan.json`. Use this for development, never your plan |
| `npm test` | Runs the test suite (engine invariants, tax, persistence, fixtures, …) |
| `npm run typecheck` | Type-checks the project |
| `npm run check` | Type-checks, runs every static check below, then the tests. Run it before handing a change over |
| `npm run check:static` | Runs the five static checks: `check:format`, `check:tokens`, `check:words`, `check:links`, `check:confirm` |
| `npm run check:format` | Checks that money is formatted only through `src/format.ts` |
| `npm run check:tokens` | Checks that CSS and inline styles take every type size, line height, tracking, radius and colour from the `:root` tokens |
| `npm run check:words` | Checks strings and JSX text against the `never` lists in `src/glossary.ts`, and button labels (no OK/Submit/Yes/No, sentence case). Escape with `// words-ok: <reason>` |
| `npm run check:links` | Checks that a button which only navigates is a link. Escape with `// links-ok: <reason>` |
| `npm run check:confirm` | Checks that the browser's `confirm` dialog is not used (removing offers Undo instead) |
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
| Saving the plan file and backups (Vite plugin, in the dev server and `vite preview`) | `server/planStore.ts` |
| Assistant access: the MCP endpoint, tools, proposals store | `server/assistant/`, `scripts/mcp-bridge.mjs` |
| What an assistant may propose (typed changes), its pricing and approval | `src/assistant/`, `src/pages/decide/AssistantPage.tsx` |
| Money formatting | `src/format.ts` |

## Reviewing the interface

`src/fixtures/households.ts` holds made-up households that put the app in states the sample never reaches: `blank`, `single`, `retired`, `underfunded`, `wellfunded`, `checkin-due`, `checkin-half` (a check-in half done, seeded into browser storage), `long-names` and the `sample` itself. Each is a function of today's date, so they stay current, and a test loads every one with no repairs and no NaN.

`docs/reviewing-the-interface.md` holds two recipes, both run with the eval `browser` tool against a throwaway dev server with a plan file under `/tmp` (there is no `npm run` for them, since no browser driver is a dependency). *Capture* (port 5330, `PLAN_FILE=/tmp/kumiren-capture/plan.json`) opens each household in light and dark at 1440 and 390 wide and saves full-page screenshots to `/tmp/kumiren-review/<household>/<theme>-<width>-<page>.png`. *Checks mode* (port 5420, `PLAN_FILE=/tmp/kumiren-checks/plan.json`) measures instead of photographing: every household × page × width × theme, with the page probe from the design skill, prints a pass/fail table for sideways scroll, tab title, one `<h1>`, `NaN`/`undefined` text, control sizes and names, and text sizes against the `--text-*` tokens, then lists each failure once. Neither touches `data/plan.json` or the other dev servers.
