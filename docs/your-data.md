# Your data

Kumiren is private by construction: nothing you type leaves your computer. This page says exactly where your plan lives and how to back it up, restore it or move it.

[← Back to the README](../README.md)

## What stays where

- The app is served on `127.0.0.1` only and rejects requests addressed to any other host, except this computer's name on your own Tailscale tailnet when you route it there (see [Run it with Docker](../README.md#run-it-with-docker)). Requests from the public internet through Tailscale Funnel are refused.
- Your plan is saved in this folder, in two files: `data/household.json` (who you are, where you live, what you own and owe, your life insurance, and when you last did each yearly job) and `data/freedom.json` (everything else: goals, dates, saving, decisions). `data/` is git-ignored. Each save replaces the plan whole or not at all, and is refused if it has changed since the page opened (another window, or a restored backup), so an old window can't overwrite a newer plan; reload to pick it up. A file the app can't open is left untouched and the reason shown. Gaps (a missing section, a field added in a later version) are filled with neutral defaults when it loads. Figures that can't be used as saved (a missing or out-of-range number, an unknown choice, a person who isn't in the plan) are replaced with defaults too, and the page lists each one, with what was saved and what it became, in a notice that stays until dismissed. The repaired plan is written only once you change something; until then `data/plan.json` and the backup of it in `data/backups/` still hold the original.
- No accounts, cloud, analytics, third-party fonts or scripts, and no LLM calls. A Content-Security-Policy blocks outside connections.
- Your browser, on this computer, keeps a few working things beside the plan file. They are never part of the plan and never leave the computer: your theme, and whether amounts are typed by the month or the year; changes you haven't kept yet (slider changes on Overview, what-ifs in Explore, the option, ticks and note on a decision before it is decided), dropped after 30 days untouched; where you are in Set up, and a half-finished check-in with a copy of the plan as it was when it began; what you set aside with Not now or Ask a pro, and which items stay in Now; the questions you've ticked and the notes you typed beside them; a recovery copy of your whole plan, written only while saving is failing and removed as soon as a save goes through; and, in the browser's IndexedDB, the last figures the advisor and the ranked moves worked out for your plan, reused only for the same plan, the same day and the same version of Kumiren. Clear this site's data in the browser and all of it goes; `data/plan.json` is untouched.
- Each time the dev server starts, the whole plan is copied to one file, `data/backups/plan-<date>-<time>.json` (skipped if it matches the newest backup; the newest 20 are kept). That captures where the last session left off; changes made during a session are backed up at the next start. To restore, stop the app, copy a backup to `data/plan.json`, and start it again. To move your plan, use **Download a copy**.

- **Kumiren Estate** uses `data/household.json` too, and keeps the rest in `data/estate.json`: the people in your life, who each form and will names, who gets benefits, and your estate plan with your reasons, your letter, who to call and where your papers are, what your draft papers need (full names, birthdays, addresses, phone numbers, your county), and the date of a death if you enter one. It never asks for a Social Security number: where a paper needs one, you write it in by hand. It reads your freedom plan to work out what a death would do to it, and never changes it. An assistant you give access to in Kumiren is never shown `estate.json`. It is copied to `data/backups/estate-<date>-<time>.json` each time the estate app starts; to put a copy back, stop the app and copy it over `data/estate.json`. The two apps can run at once: they take turns saving, and one that has fallen behind is told instead of overwriting the other.
- A whole plan in `data/plan.json` is opened instead of the two files. That is how a copy is put back, and how a plan saved by an earlier Kumiren opens: it is left as it was until you change something, then saved as the two files, with the original kept as `data/plan.before-household.json`.

## Back up, restore or move your plan

**From the app.** Open **Settings** (foot of the sidebar) › **Your plan file**: it shows where the plan is saved, **Download a copy**, **Start over** (a blank plan, with Undo), and the five most recent earlier copies, each with **Restore**. Restoring backs up the current plan first and offers Undo.

**From a terminal.** Run these from the project folder.

**See your backups** (one per start of the app, newest last):

```sh
ls data/backups/
```

**Restore a backup.** Stop the app (Ctrl+C in its terminal), copy the backup to `data/plan.json`, then start again:

```sh
cp data/backups/plan-2026-12-01-093005.json data/plan.json   # use a name from the list above
npm start
```

The app opens on the restored plan.

**Move your plan to another computer.** In **Settings** › **Your plan file** choose **Download a copy**, save it as `data/plan.json` in the other copy of Kumiren, then run `npm start` there.

**Bring figures in from a spreadsheet.** On **Money** (and in Set up's Assets step) open **Use a spreadsheet instead** to paste rows per account, Social Security and other income. Put **Statement** under Source and the statement's date under As of, and the figure counts as checked.
