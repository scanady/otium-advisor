# Assistant access

Kumiren makes no AI calls. With assistant access on, an AI assistant you run (Claude Desktop, Claude Code, any MCP client) can read your plan, try changes on Kumiren's own engine and suggest them. It can never change the plan.

[← Back to the README](../README.md)

## What you should know first

- **It is off until you turn it on**, in Settings › Assistant access. The footer says "Assistant access on" while it is.
- **What the assistant reads goes wherever it runs.** With a cloud assistant, that is the provider. A local model keeps it on this computer. "Leave out names and what you wrote" replaces names with Person 1 and Person 2 and drops notes, goals' notes and what each person wrote about freedom.
- **It can only suggest.** Each suggestion waits on Decide › From your assistant, priced by Kumiren, until everyone in the plan agrees. You can keep some of its changes and not others, try it in Explore, or say not now.
- **Every call is listed** in Settings and kept in `data/assistant-log.jsonl`. Suggestions are kept in `data/assistant-proposals.json`, never in the plan. A suggestion waits a week.

## Connect Claude Desktop

1. Run Kumiren (`npm start`) and open Settings › Assistant access. Turn it on.
2. Copy the config shown there into Claude Desktop (Settings › Developer › Edit config) and restart it. It runs `scripts/mcp-bridge.mjs`, which carries each call to Kumiren on this computer; it needs Node.
3. Ask: "Review my plan with Kumiren."

Any other MCP client can connect to `http://127.0.0.1:5317/mcp` (Streamable HTTP) with the token as `Authorization: Bearer <token>`. "Make a new token" cuts off every earlier connection.

## What the assistant can do

| Tool | |
|---|---|
| `get_freedom_answer` | Is freedom funded, how often needs last to the end, the date, what is cut, the saving |
| `get_plan` | The plan's inputs, with goal ids (`summary` or `full`) |
| `list_decisions` | What Kumiren's advisor has open on Decide and suggests; with a key, one decision with every option priced |
| `explain_figure` | What a headline figure rests on and how far it moves if each input is worse |
| `what_if` | Prices changes on Kumiren's engine; saves and shows nothing |
| `propose_changes` | Suggests changes to you |
| `get_proposal_status` | What you decided, which changes you kept, what you said |
| `withdraw_proposal` | Takes back a waiting suggestion |

Changes are typed, never free-form: stop-working age, monthly saving, Social Security claiming age, a goal's cost, count or priority, adding or removing a goal, a market assumption, what you leave, the cut order, the needs bar. Figures in a suggestion are always Kumiren's; the assistant's words are shown as its own and checked against Kumiren's glossary.

A suggestion can also carry a layout the assistant composed, in [A2UI](https://a2ui.org) (v1.0) with Kumiren's own catalog: headings, text, notes, rows and columns, single figures, before-and-after comparisons and lists. It is drawn with Kumiren's styles. It can't hold buttons, links or HTML, and it can't contain a figure the assistant typed: any digit, `$` or `%` in its words is turned back, so every figure is bound to one Kumiren worked out. The catalog is the resource `kumiren://a2ui-catalog`.

When you approve, the changes are applied the way any change is (with Undo), and a decision is recorded with who agreed.

## For developers

- Server: `apps/freedom/server/assistant/` (`plugin.ts` routes, `tools.ts` MCP tools, `store.ts` files). Same machine-and-tailnet guard as `/api/plan`, plus a bearer token for `/mcp`.
- Shared with the page: `apps/freedom/src/assistant/` (`ops.ts` the typed changes, `impact.ts` the figures, `approve.ts`, `words.ts`, `surface.ts`).
- The engine runs in the dev server's process, one pricing at a time, about 0.2 seconds each. Vite bundles `vite.config.ts` with this code today, which is why it prints a notice that the `native` config loader (a possible future default) would not handle extensionless imports in `apps/freedom/src/`.
- The A2UI catalog is `apps/freedom/src/assistant/surface.ts` (checks) and `apps/freedom/src/components/A2uiSurface.tsx` (drawing). The page checks a stored layout again before drawing it.
- Waiting suggestions are part of the one count on Decide in the navigation.
- `list_decisions` and `explain_figure` run the page's own advisor and drivers (`apps/freedom/src/assistant/decisions.ts`, `explain.ts`); the first takes a few seconds on a full plan, because it prices every option.
