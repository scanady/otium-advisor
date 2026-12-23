# Agents

Read before changing or reviewing the interface:

- `PRODUCT.md`: what Kumiren is for, who uses it, and the freedom answer. Product truth.
- `DESIGN.md`: the visual system and the interaction rules (one number one home, act where you look, one call to action per screen, undo not confirm, one scroll per view, words). It wins over any general default.
- `docs/reviewing-the-interface.md`: how to capture and measure every test household before calling a UI change done.

For UX design or review work, use the `design-ux-application` skill. Its wayfinding standard (no view where the user wonders where to go or what to do next) applies to every change.

## Changing a screen

Reading the rules above was once skipped, twice in a row, and it showed. So these are checked, not trusted:

1. Follow `docs/design-records/README.md`: read the rules and the app's closest page, compare layouts, look at your own pictures in every state, have a fresh reviewer try to reject it (`docs/design-records/REVIEWER.md`), then show the household a running preview.
2. **Never ask to merge a screen the household hasn't seen.** "Seen first" in the record is their words. Never write it for them, and never take approval of one screen as approval of another.
3. Run `npm run check:pages` and `npm run check:design` before handing over. GitHub requires both.
4. Never weaken, skip or go around these checks to get a change through: not the scripts, not `scripts/check-pages.known.json` (it only gets shorter), not the required checks on GitHub. If one is wrong, say so and ask.

## Never open the household's browser

Testing happens out of sight. Start a dev server with no `--open` at all: `--open false` opens a page called "false" in their browser, and did so many times. Set `BROWSER=none` as well. Use a headless browser for pictures and checks. When there is something to see, give them a link and let them open it.
