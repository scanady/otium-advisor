# Your data

Otium is private by construction: nothing you type leaves your computer. This page says exactly where your plan lives and how to back it up, restore it or move it.

[← Back to the README](../README.md)

## What stays where

- The app is served on `127.0.0.1` only and rejects requests addressed to any other host.
- Your plan is saved to `data/plan.json` in this folder. `data/` is git-ignored. Each save replaces the file whole or not at all, and is refused if the file has changed since the page opened (another window, or a restored backup), so an old window can't overwrite a newer plan; reload to pick it up. A file the app can't open is left untouched and the reason shown. Gaps (a missing section, a field added in a later version) are filled with neutral defaults when it loads. Figures that can't be used as saved (a number saved as null or out of range, an unknown choice, a person who isn't in the plan) are replaced with defaults too, and the page lists each one, with what was saved and what it became, in a notice that stays until dismissed. The repaired plan is written only once you change something; until then `data/plan.json` and the backup of it in `data/backups/` still hold the original.
- No accounts, cloud, analytics, third-party fonts or scripts, and no LLM calls. A Content-Security-Policy blocks outside connections.
- Each time the dev server starts, the plan is copied to `data/backups/plan-<date>-<time>.json` (skipped if it matches the newest backup; the newest 20 are kept). That captures where the last session left off; changes made during a session are backed up at the next start. To restore, stop the app, copy a backup over `data/plan.json`, and start it again. To move your plan, copy `data/plan.json`.

## Back up, restore or move your plan

Run these from the project folder.

**See your backups** (one per start of the app, newest last):

```sh
ls data/backups/
```

**Restore a backup.** Stop the app (Ctrl+C in its terminal), copy the backup over your plan, then start again:

```sh
cp data/backups/plan-2026-12-01-093005.json data/plan.json   # use a name from the list above
npm start
```

The app opens on the restored plan.

**Move your plan to another computer.** Copy `data/plan.json` into the same place in the other copy of Otium, then run `npm start` there.

**Bring figures in from a spreadsheet.** On **Money** (and in Set up's Assets step) open **Use a spreadsheet instead** to paste rows per account, Social Security and other income. Put **Statement** under Source and the statement's date under As of, and the figure counts as checked.
