# Life-first UX review

Kumiren feels most like a life-planning app when it shows the future in each partner’s own words. It feels most like a financial dashboard when it asks them to act. Carry those personal goals into decisions so the couple can discuss what to keep, change, or give up before interpreting figures.

This review complements the [freedom planning review](freedom-planning-review.md). Its financial feasibility and projection consistency findings take precedence over presentation changes. No implementation is included here.

## 1. Make the next conversation visible on Overview (P1)

**Observed:** At 1440 × 900, the sample household saw the destination, sliders, nest egg, and the start of the market chart before “Next up,” about 1,720px down. The due check-in state already surfaces the next step at the top.

**Change:** Put the one next conversation in or directly below the destination card. Say why it matters now and link to the exact decision. Keep the market detail below. Reuse the existing next-step logic so Overview and Decide agree.

**Accept when:** The sample household can identify and open its next decision without scrolling at 1440 × 900. A half-finished check-in still shows progress and resumes at the correct step. The blank plan still offers setup rather than an invented decision.

## 2. Put the life tradeoff first in Decide (P1)

**Observed:** “Save $10,900 a month, freedom in Mar 2043. Both meet your bars.” leads with inputs and thresholds. Working another seven and a half years or spending less on the retreat and trips takes reading across descriptions, dates, and result columns.

**Change:** Lead each option with its consequence, such as “Work longer to keep the retreat and trips” or “Stop sooner if you spend less on the retreat and trips.” Follow with the exact date, monthly saving, and what a worse market would cut. Keep comparison figures aligned and never imply a guarantee.

**Accept when:** Both partners can distinguish the options without reading the comparison columns first. The dates, saving, and market outcomes are still visible. A change handed off from Overview remains selected and distinguishable from Kumiren’s suggestion.

## 3. Discuss disagreements before voting (P1)

**Observed:** In Decide → Agree what each goal is, the mountain retreat shows Need / Want before “What to ask each other.” The folded prompt asks: “For Jordan this is a need. What is it protecting, and could Alex protect that another way?”

**Change:** Start with the largest unresolved goal. Show both views, the discussion prompt, and the effect of changing priority before showing the agreement controls. Keep the other disagreements visible as a short list. This builds on the earlier review’s requirement to show financial consequences and preserve interrupted work.

**Accept when:** The sample couple can see where they differ, discuss why, and see what their choice would change before recording it. Remaining disagreements stay visible, and interrupted work can be resumed.

## 4. Change the tone when the household has enough (P2)

**Observed:** The well-funded fixture showed 100% core funded and needs lasting in 94% of runs against an 85% bar. “What you can do now” still led with leaving out the retreat, delaying a year, and leaving out small trips.

**Change:** When both bars are met, lead with “You can keep the plan you have.” Present earlier freedom, more cushion, more spending, or more to leave as optional tradeoffs. When there is a shortfall, lead with the next decision and say when no single change closes the gap.

**Accept when:** The well-funded fixture does not read as a call to cut goals. The underfunded fixture offers a next step without implying that a small improvement solves the shortfall.

## 5. Keep the writing view quiet (P2)

**Observed:** The four-figure outcome strip appears above Goals → In your own words, even though this view asks partners to write separately before discussing figures.

**Change:** Leave the financial strip off the writing view. Keep it where the household evaluates a plan or tests a change. Use the existing visual system.

**Accept when:** Each person’s words are the first substantive content in the writing view, and forecasts are still available on the relevant plan views.

## Keep and verify

- Keep both named quotes on Overview, the distinction between a what-if and a recorded decision, and the exact resume link for an interrupted check-in.
- The review used ten synthetic households, inspected desktop screens, and exercised the Overview-to-Decide handoff and a disagreement prompt. It was not user research with couples or a full accessibility audit.
- Start implementation with Overview and the freedom-date decision. Use the [interface review procedure](reviewing-the-interface.md) to check desktop and phone layouts with synthetic households. Ask each partner to explain what they would discuss next, what they would give up, and what is still uncertain without opening a glossary or interpreting a chart.
