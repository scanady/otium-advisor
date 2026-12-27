# Developing Kumiren

For changing Kumiren itself. To use it, the [README quick start](../README.md#quick-start) is all you need.

[← Back to the README](../README.md)

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the app on http://127.0.0.1:5317 with your plan (in `data/`) |
| `npm run sample` | Runs it on http://127.0.0.1:5318 with a made-up household saved in `.sample/`. Use this for development, never your plan |
| `npm run estate` | Runs Kumiren Estate on http://127.0.0.1:5321, on the same `data/` folder. `PLAN_FILE=.sample/plan.json npm run estate` uses the made-up one. On another port, tell the other app where it is with `KUMIREN_ESTATE_PORT` or `KUMIREN_FREEDOM_PORT`, so To do links the two |
| `npm test` | Runs the test suite (engine invariants, tax, persistence, fixtures, …) |
| `npm run typecheck` | Type-checks the project |
| `npm run check` | Type-checks, runs every static check below, then the tests. Run it before handing a change over |
| `npm run check:static` | Runs the six static checks: `check:format`, `check:tokens`, `check:words`, `check:links`, `check:confirm`, `check:rules` |
| `npm run check:format` | Checks that money is formatted only through `packages/engine/src/format.ts` |
| `npm run check:tokens` | Checks that CSS and inline styles take every type size, line height, tracking, radius and colour from the `:root` tokens |
| `npm run check:words` | Checks strings and JSX text against the `never` lists in `apps/freedom/src/glossary.ts`, and button labels (no OK/Submit/Yes/No, sentence case). Escape with `// words-ok: <reason>` |
| `npm run check:links` | Checks that a button which only navigates is a link. Escape with `// links-ok: <reason>` |
| `npm run check:confirm` | Checks that the browser's `confirm` dialog is not used (removing offers Undo instead) |
| `npm run check:rules` | Checks that `docs/estate-rules.md` matches the rules. `npm run rules` prints it again |
| `npm run law` | Compares the laws the estate rules and papers cite with what Florida and North Carolina publish today. Needs the internet, so it isn't part of `check` |
| `npm run check:pages` | Opens every page of both apps in Chrome, out of sight, on made-up households, at desktop and phone sizes, and fails on faults that can be measured. `-- --shots <folder>` saves a picture of each |
| `npm run check:design` | Fails when a screen changed without a finished [design record](design-records/README.md) |
| `npm run build` | Type-checks and builds a static bundle into `dist/` |

`PLAN_FILE=<path> npm start` points the app at any other plan file; the two files it is saved as go beside it.

## Working rules

- Development and testing use `npm run sample`, never your plan. New fields reach your plan through migrations in `normalizePlan` (`packages/engine/src/plan.ts`) when the app loads it; nobody edits the file by hand.
- [`PRODUCT.md`](../PRODUCT.md) is the product truth: who it's for, what it must do, its principles. [`DESIGN.md`](../DESIGN.md) is the visual and interaction authority. Read both before changing a page.

## Workspace

One repository, npm workspaces. Run every command from the project folder.

| Folder | What it is |
|---|---|
| `apps/freedom/` | Kumiren Freedom: pages, decisions, the plan store and assistant access |
| `apps/estate/` | Kumiren Estate: what should happen to what they have, on the household facts the two apps share |
| `packages/engine/` (`@kumiren/engine`) | The plan and the figures worked out from it. No React, browser or file access. The server loads it straight into Node, so its imports name the file (`./tax.ts`) and its TypeScript is only types to strip; `npm run typecheck` enforces it |
| `packages/local-server/` (`@kumiren/local-server`) | The household's files, their backups and lock, and answering this machine only. Loaded straight into Node, like the engine |
| `packages/ui/` (`@kumiren/ui`) | Tokens (`theme.css`), controls (`controls.css`), the shell and page styles (`app.css`), and components that know nothing of a plan |

Apps import packages; packages never import an app. A piece moves to `packages/ui` when a second app needs it.

## Where to look in the code

| Area | Where |
|---|---|
| Plan shape, defaults, sample household, migrations | `packages/engine/src/plan.ts` (`normalizePlan`) |
| Projection engine and market histories | `packages/engine/src/engine.ts`, `apps/freedom/src/*.worker.ts`, `apps/freedom/src/useProjection.ts` |
| Federal tax and withdrawal strategy | `packages/engine/src/tax.ts`, `packages/engine/src/taxplan.ts` |
| State tax, one module per state | `packages/engine/src/states/` |
| Contribution limits and Social Security maximum by year | `packages/engine/src/limits.ts` |
| Decide: decisions, advisor, check-ins | `apps/freedom/src/decisions/`, `apps/freedom/src/decide/`, `apps/freedom/src/pages/decide/`, `apps/freedom/src/review.ts` |
| Pages and guided setup | `apps/freedom/src/pages/`, `apps/freedom/src/pages/setup/` |
| Spreadsheet import and export | `apps/freedom/src/transfer.ts`, `apps/freedom/src/components/ImportExport.tsx` |
| What belongs to the household and what to the freedom plan | `packages/engine/src/household.ts` |
| Who gets what as signed today, and what to settle | `packages/engine/src/estate.ts` |
| The estate plan: what they chose, what Kumiren suggests, a life lived on it, what to do next | `packages/engine/src/estatePlan.ts`, `estateAdvice.ts`, `estateLife.ts`, `estateNext.ts`, from the [estate playbook](estate-playbook.md) |
| Estate rules: the facts with their sources, the figures assumed, and what goes in a trust. The other suggestions name their facts where they are made, in `estateAdvice.ts`, `estateNext.ts` and `estateAfter.ts` | `packages/engine/src/rules/`, the laws quoted in `packages/engine/law/`, printed in [the estate rules](estate-rules.md) |
| The files on disk, shared by both apps | `packages/local-server/src/planFiles.ts` |
| Saving the plan and backups over HTTP (Vite plugin, in the dev server and `vite preview`) | `apps/freedom/server/planStore.ts` |
| Assistant access: the MCP endpoint, tools, proposals store | `apps/freedom/server/assistant/`, `scripts/mcp-bridge.mjs` |
| What an assistant may propose (typed changes), its pricing and approval | `apps/freedom/src/assistant/`, `apps/freedom/src/pages/decide/AssistantPage.tsx` |
| Money formatting | `packages/engine/src/format.ts` |

## Reviewing the interface

`apps/freedom/src/fixtures/households.ts` holds made-up households that put the app in states the sample never reaches: `blank`, `single`, `retired`, `underfunded`, `wellfunded`, `checkin-due`, `checkin-half` (a check-in half done, seeded into browser storage), `long-names` and the `sample` itself. Each is a function of today's date, so they stay current, and a test loads every one with no repairs and no NaN.

`docs/reviewing-the-interface.md` holds two recipes, both run with the eval `browser` tool against a throwaway dev server with a plan file under `/tmp` (there is no `npm run` for them, since no browser driver is a dependency). *Capture* (port 5330, `PLAN_FILE=/tmp/kumiren-capture/plan.json`) opens each household in light and dark at 1440 and 390 wide and saves full-page screenshots to `/tmp/kumiren-review/<household>/<theme>-<width>-<page>.png`. *Checks mode* (port 5420, `PLAN_FILE=/tmp/kumiren-checks/plan.json`) measures instead of photographing: every household × page × width × theme, with the page probe from the design skill, prints a pass/fail table for sideways scroll, tab title, one `<h1>`, `NaN`/`undefined` text, control sizes and names, and text sizes against the `--text-*` tokens, then lists each failure once. Neither touches `data/plan.json` or the other dev servers.
