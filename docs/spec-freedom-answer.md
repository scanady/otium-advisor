# Spec: the freedom answer

Status: agreed, not built. Replaces "needs safe in N of 100 futures" as Otium's answer to "are we OK?". When built, fold the definitions into `PRODUCT.md` and the rules into `DESIGN.md`, then delete this file.

## Why

Otium plans a **freedom period**, not a retirement: built-in costs and needs, the wants that make it the life you described, what you leave behind, and wishes if things go well. Today the headline only checks built-in costs and needs, "everything funded" ignores what you leave, and the legacy check is shown only on Goals → What you leave.

The headline wording is also misread. "Needs safe in 67 of 100 futures" means *a 67% chance needs are met to the end*, but it reads as *67% of needs are covered*. A chance must read as a chance, and coverage as coverage.

## The answer has two dimensions

1. **On your plan.** Your assumptions (Cautious, Middle or Optimistic preset, or your own figures) applied every year: today's steady path. Question: *is our freedom funded?*
2. **Off your plan.** The 1,000 market histories that swing around those same assumptions. Question: *what if markets do worse, or better?*

The preset only sets the planned path; the market views swing around it. So Cautious plus a worse market is doubly cautious. That's intended, since it's what cautious households chose.

## Layers and cut order

- **Core:** built-in costs, needs, wants, and what you leave (when the household chose *Live off the returns* or *Leave a set amount*; *Spend it all* adds nothing).
- **Stretch:** wishes.
- **Cut order:** what goes first when money runs short. The household sets it. The default cuts wishes first, then wants, then what you leave. Built-in costs and needs are never cut and can't be reordered.
- **Within a layer,** goals are cut in the household's priority order, lowest first.

## Dimension 1: on your plan

- **The sentence:** *"On your plan (Middle assumptions): freedom funded. Built-in, needs, wants and $2M to leave; wishes 40% funded."*
  - When short, it names the first thing cut: *"…except Small trips."*
- **The ring:** how much of the core this path funds. It's a coverage figure, so the number means what it looks like.

## Dimension 2: off your plan

### Ranking the histories

For each of the 1,000 histories:
1. Work out how far down the cut order the money reaches: which goals and how much of what you leave are paid to the end.
2. Rank the histories by that, breaking ties by what's left at the end.

"Worse" therefore means worse for *your goals*, not just a lower balance.

### Named markets

- **Worse market (1 in 10):** the history at the 10th percentile of that ranking. Shows only what gets cut, by name, in cut order. Example: *"Cut: Small trips, Car every 8 years; leave $1.4M instead of $2M."*
- **Better market (1 in 4):** the history at the 75th percentile. Shows only which wishes get added, by name. Example: *"Also: Big trips, Second home."*
- Each is one real history, not a blend of percentiles.

### The chance figure

It stays, as the summary of dimension 2, always worded as a chance and saying what it counts:
- ✓ *"Your core holds in 78 of 100 markets."*
- ✗ "Needs safe in 78 of 100."

### The spending guardrail

It folds into the cut order. Trimming wants or wishes in a bad year is cutting, and a history that trims is not fully funded. This fixes today's overstatement: under a guardrail, "everything funded" counts histories where wants were trimmed for years.

## What the household asks for: two bars

Both are shown, and the advisor ranks on both.

1. **On your plan, the core is funded.** The "we can feel good" bar.
2. **In the worse market, needs are still met.** The "we understand the risk" bar. Its level is adjustable, as today's 85 of 100 is.

## The advisor's ranking (Decide)

Options are ranked in this order:
1. Meets both bars.
2. If none do, comes closest: core coverage on plan first, then needs in the worse market.
3. Funds the most in the worse market.
4. Sooner freedom date.
5. Adds the most in the better market.

**Price columns become:** *On plan | Worse | Better | Freedom date*. Each cell is in goals: "core ✓", "cuts Small trips", "+ Big trips".

**Past decisions.** Decisions recorded under the old "needs safe" rule are re-checked against the new bars. Any whose result changes is flagged **worth another look** and resurfaces in Now (bump the decision basis version so `src/decisions/status.ts` treats old records as stale).

## Screens

| Where | Change |
|---|---|
| Overview hero and ring | "On your plan" sentence; the ring shows core coverage on the planned path; worse and better lines beneath |
| Dot grid ("Across 100 possible futures") | Redrawn: 100 markets sorted by how far down the cut order each reaches, coloured by layer reached, with the worse, planned and better markets marked |
| Decide panel, today "How we'll choose" | Holds the two bars, the cut order and the saving limit. Rename to something plainer, e.g. "What matters to us" |
| Decide price columns and advisor reasons | As above |
| Goals | Cut order set beside needs / wants / wishes (the same setting as on Decide) |
| Explore freely | Same three views, live |
| Setup reveal (last step) | Leads with "on your plan", then worse and better |
| Year by year | Marks where the worse market starts cutting |
| `PRODUCT.md`, `DESIGN.md`, README, `docs/` | New definition of the answer; remove "needs safe" as the headline and the "never replaced" rule |

## Wording rules

- **Name only what changes.** Each view lists only the goals that differ from the planned path. The full per-goal table is one click away.
- **Funded** is coverage. **Holds in N of 100 markets** is chance. Never mix them in one figure.
- **Name the market and its rarity** every time: "a worse market (1 in 10)", "a better market (1 in 4)".

## Model changes

| Area | Change | Where |
|---|---|---|
| Plan | New fields: `cutOrder` (default `["wish", "want", "legacy"]`); objective gains the worse-market needs bar (today's `needsSafe`, migrated) | `src/plan.ts`, with a `normalizePlan` migration |
| Engine | Per history, compute how far down the cut order it funds; replaces the separate needs-only and everything runs | `odds` in `src/engine.ts` |
| Engine | Pick the 10th and 75th percentile histories and report what each funds per goal | `src/engine.ts` |
| Guardrail | Its trims become cuts in cut order | `simulate` in `src/engine.ts` |
| Decisions | `DecisionMetrics` carries on-plan core coverage, worse and better funding, and the chance figure; ranking as above | `src/decisions/objective.ts`, `confidence.ts` and every decision's `advise` |
| Workers | The extra per-history work stays in workers | `usePlanJob` and the projection worker |

## Out of scope

- Changing how the market histories are generated.
- Changing the presets.

## Before building

- The other agent's in-progress work touches `engine.ts`, `answer.tsx`, `decisions/objective.ts`, `PlanFlow.tsx`, `PRODUCT.md` and `DESIGN.md`. Start after it lands on `main`.
- `main` is protected: build on a branch, merge by PR.
