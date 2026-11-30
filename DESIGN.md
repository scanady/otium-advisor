# Design

<!-- Visual authority for Freedom Advisor. Product truth lives in PRODUCT.md. -->

## World: Summit

Planning toward a destination. A calm, bright workspace (cool light ground, white rounded widgets that each do one job) with one confident blue for the plan and the road, and bold colour spent on the destination and on the things you can act on. Replaces the earlier "private statement" look, which read as an advisor's report. References the household chose: modern operational dashboards (Beterra, Growly by Phenomenon Studio): clean widgets, soft surfaces, saturated hero widget, colourful but legible data.

## Rules

- **Ground and surfaces.** Ground `--bg #f2f4f8`. Content sits in white widgets (`.sec`: 18px radius, soft two-layer shadow, 20–22px padding). No hairline-ledger sections, no ink rules as structure. Inner groupings use `--wash` fills with 12–14px radius, not borders.
- **The destination is the hero.** Overview opens with a saturated blue gradient card (`--hero`) holding the freedom date, how far along you are (ring), and both partners' own words, over layered ridgelines. Only one hero per page; other pages may use a smaller gradient header card for their single most important number.
- **Colour has jobs.** Blue `--primary #2452f1` = the plan, primary actions, the road. Each kind of spending has a fixed colour everywhere (bars, donut, keys, tags, segmented choices): built-in `--tier-base #0f2d6b`, need `--tier-need` (blue), want `--tier-want #f2a516` (amber), wish `--tier-wish #9b6bf2` (violet), tax `--tier-tax` (grey). Green = better/funded/income; red = money running out, "now", worse. Amber soft = sample-data notice and "before freedom".
- **Act where you look.** Every widget that shows a result should offer the control that changes it, or a one-click route to it. Drafts are local until the user chooses "Keep these changes" / "Make this the plan".
- **Numbers.** Onest (self-hosted), tabular lining numerals. Big figures 30–40px weight 700–750, tight tracking; labels 12–13px grey. Deltas are pills (green/red soft fills).
- **Controls.** 10px radius inputs and buttons; primary buttons blue; segmented controls are pill tracks with a raised selection (tier-coloured when choosing need/want/wish); toggles are switches; sliders have a 6px blue track and the current plan marked in amber.
- **Avatars.** People and advisors appear as initial circles (people white-on-blue in the hero; advisors tinted: you=blue, planner=green, tax=amber, estate=violet, insurance=pink).
- **No side accents.** Never mark a card, row or callout with a coloured left (or right) edge bar. Show kind with a tag, dot, icon or tint instead.
- **Density.** One idea per widget; secondary detail in `<details>` or expanders. Grid: 12 columns, 20px gap, max 1320px, sidebar 248px. One column under 860px with a horizontal nav.
- **Motion.** Rings, bars, gauges and switches ease (`--ease`, 400–600ms); deltas fade up once. Reduced motion respected.

## Components

`src/components/`: `answer.tsx` (Sentence, Delta, TierBar, OutcomeBar), `viz.tsx` (Ring, Gauge, Donut), `BalanceChart.tsx`, `fields.tsx` (NumberField, Field, WhenPicker, Segmented, Slider). Page CSS lives next to each page.
