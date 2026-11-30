# Design

<!-- Visual authority for Haus Advisor. Product truth lives in PRODUCT.md. -->

## World: the private statement

Swiss typographic order meets a private-bank annual statement, with an almanac's habit of writing commentary beside the figures. Calm, exact, trustworthy. Chosen from four mocks in `.impeccable/mocks/decision/` (ledger); the almanac contributed commentary-with-data and the year-by-year table with marked event years, kept off the main view.

## Rules

- **Ground and ink.** White ground, ink `#111` type, hairline rules `#d9d9d6`. Sections open with a full 1px ink rule and a 14px bold title. No cards, no shadows (the chart readout is the one floating surface).
- **One money colour.** Green `#0f5132` means funded / better. Unfunded is shown as ink hatching (`--hatch`), never red. Red `#a11d1d` is reserved for the money running out and for "now" urgency. Amber only for the sample-data notice.
- **Needs / wants / wishes** have fixed treatments everywhere: need = solid green, want = mid green `#3f7d5c`, wish = light hatch. Use `.tag--need|want|wish` and `.seg__opt--need|want|wish`.
- **Answer, then action.** The first screen of a page states where the plan stands and puts the way to act on it beside it (on Overview: the moves that close the gap, combinable, with their joint effect). Secondary detail sits behind `<details>` or an expand control; never stack more than one hairline list per screen.
- **The action panel.** A light wash panel (`--wash`, 2px ink top rule, no shadow) is allowed for the one grouped action area on a page. It's the only grouped surface; everything else stays on the open page.
- **Built-in costs are visible.** Health care, long-term care, an unplanned-cost cushion, tax and fees are shown as their own lines wherever costs are summed; they use the darkest green (`#0a2e1d`) as a layer beneath needs.
- **Answer first.** Each page opens with a sentence-led answer or statement (`.answer`, `.page-head`), in large regular-weight type with the key figures emphasised by colour or weight, not size.
- **Commentary beside data.** Plain-language notes (`.comment`) sit next to the numbers they explain, written from the plan's own figures (`src/narrative.ts`).
- **Every change shows its effect.** Edits update the sticky outcome bar with green/red deltas against the plan as it was when the page opened. Never make a user switch pages to see what an edit did.
- **Type.** Hanken Grotesk (self-hosted), tabular lining numerals everywhere. Scale: 38 answer, 34 page title, 22 statement figures, 15 body, 14 section titles and table text, 12.5 notes.
- **Grid.** 12 columns, 24px gutter, 56px page padding, 1360px max width. Collapses to one column under 760px.
- **Controls.** 2px radius, ink borders, ink primary buttons, green focus ring. Segmented controls for small choices; sliders with the current plan marked in green on the track.
- **Motion.** Only bars and deltas move: 400ms exponential ease-out on width/position; deltas fade up once. Respects reduced motion.

## Components

`src/components/`: `answer.tsx` (Sentence, Delta, TierBar, OutcomeBar), `BalanceChart.tsx` (keyboard and pointer readout, percentile band, markers, age rows), `fields.tsx` (NumberField, Field, WhenPicker, Segmented, Slider). Page-specific CSS lives next to each page as `src/pages/<Page>.css`.
