# Capturing the interface in every test household

Every household in `src/fixtures/households.ts` is opened in a throwaway dev server and photographed, so a
change to the interface can be looked at in the states the sample never reaches (blank, one person, retired,
underfunded, a check-in half done, very long names…).

There is no `npm run capture`: `puppeteer-core` isn't a dependency, and none is added for this. The recipe below
is run with the eval `browser` tool (JavaScript cell, Bun), which drives its managed Chromium (`app: "chromium"`). Launching Chrome itself (`app: "/usr/bin/google-chrome-stable"`) works only when no other Chrome is running, so it is not used here.
It only touches `/tmp/otium-capture/` (the plan file and its backups), `/tmp/otium-review/` (the pictures) and
port 5330.

## 1. Start the server

```sh
mkdir -p /tmp/otium-capture
PLAN_FILE=/tmp/otium-capture/plan.json npx vite --port 5330 --strictPort --open false --bypass-lock &
```

(The server reads the plan file on every request, so the recipe swaps households by rewriting it. Never point
`PLAN_FILE` at a real plan. The headless-browser daemon needs the empty folder `/home/sean/_dev/haus-advisor` to exist.)

## 2. Run the recipe

Paste the block into an eval cell (`language: js`, `timeout: 3600`). Set `ONLY` to a list of household ids to
capture a few. It writes `/tmp/otium-review/<household>/<theme>-<width>-<page>.png` and prints a summary, with a
line for every page that showed `NaN`, the error boundary, an empty page or a console error.

- 1440 wide: every page: overview, goals (each of 4 tabs), money (each of 4 tabs), decide session, one decision
  item (the first on the agenda), decide/explore, decide/questions, years, assumptions, setup step 1, settings open.
- 390 wide: the main pages only: overview, goals, money, decide session, years, assumptions, setup step 1 (no
  tabs, no decision item, no explore/questions, no settings panel).
- Each page waits until nothing has `[data-settling]` and the Decide count has appeared (a household with
  nothing to decide never shows one, so that wait is 1.5 s once the page has settled), or 10 s.

```js
const ONLY = null; // e.g. ["sample", "retired"]
const BASE = "http://127.0.0.1:5330";
const OUT = "/tmp/otium-review";
const PLAN_FILE = "/tmp/otium-capture/plan.json";
const THEMES = ["light", "dark"];
const WIDTHS = [1440, 390];
const GOALS_TABS = ["words", "built-in", "goals", "legacy"];
const MONEY_TABS = ["people", "assets", "income", "protection"];

const { HOUSEHOLDS } = await import("/home/sean/_dev/otium-advisor/src/fixtures/households.ts");
const now = new Date();
const households = HOUSEHOLDS.filter((h) => !ONLY || ONLY.includes(h.id)).map((h) => ({
  id: h.id,
  plan: JSON.stringify(h.plan(now)),
  storage: h.storage?.(now) ?? {},
}));

const tab = await browser.open({ name: "capture", url: `${BASE}/api/plan`, app: "chromium", viewport: { width: 1440, height: 900 } });
const started = Date.now();
const report = { captures: 0, problems: [], skipped: [] };

for (const h of households) {
  for (const width of WIDTHS) {
    await tab.emulate({ viewport: { width, height: width > 600 ? 900 : 844 } });
    const out = await tab.run(
      async ({ page }, a) => {
        const fs = await import("node:fs");
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const wide = a.width > 600;
        const result = { captures: 0, problems: [], skipped: [] };
        let load = 0;

        // Waits for no [data-settling] and the Decide count (or 1.5 s without one once settled), at most 10 s.
        const ready = (warm) =>
          page.evaluate(
            (warm) =>
              new Promise((resolve) => {
                const t0 = Date.now();
                let calm = null;
                const tick = () => {
                  const settling = !!document.querySelector("[data-settling]");
                  const counted = !!document.querySelector(".nav__count") || warm;
                  const booting = !!document.querySelector(".boot");
                  if (settling || booting) calm = null;
                  else calm ??= Date.now();
                  const done = calm !== null && Date.now() - calm >= 300 && (counted || Date.now() - calm >= 1500);
                  if (done || Date.now() - t0 > 10_000) return document.fonts.ready.then(() => resolve(Date.now() - t0 > 10_000 ? "timeout" : "ok"));
                  setTimeout(tick, 100);
                };
                tick();
              }),
            warm,
          );

        /** A fresh page load of this household: plan file rewritten, otium-* storage replaced, then the app opened. */
        const open = async (theme, hash) => {
          await page.goto(`${BASE_URL}/api/plan?load=${++load}`);
          await page.evaluate(
            (theme, storage) => {
              for (const k of Object.keys(localStorage)) if (k.startsWith("otium-")) localStorage.removeItem(k);
              localStorage.setItem("otium-theme", theme);
              for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
            },
            theme,
            a.storage,
          );
          fs.writeFileSync(a.planFile, a.plan);
          await page.goto(`${BASE_URL}/?load=${load}#/${hash}`);
          return ready(false);
        };
        const BASE_URL = a.base;

        const shoot = async (theme, name, wait) => {
          const state = await page.evaluate(() => {
            const text = document.body.innerText;
            const main = document.querySelector("main, #main");
            return {
              nan: /\bNaN\b|undefined|\[object Object\]|Infinity/.test(text) ? text.match(/.{0,40}(\bNaN\b|undefined|\[object Object\]|Infinity).{0,40}/)?.[0] : null,
              broken: !!document.querySelector('.boot[role="alert"]'),
              empty: !main || main.innerText.trim().length < 20,
            };
          });
          const file = `${a.out}/${a.id}/${theme}-${a.width}-${name}.png`;
          fs.mkdirSync(`${a.out}/${a.id}`, { recursive: true });
          await page.screenshot({ path: file, fullPage: true });
          result.captures++;
          const why = [state.nan && `text "${state.nan}"`, state.broken && "error boundary", state.empty && "empty page"].filter(Boolean);
          if (why.length) result.problems.push(`${a.id} ${theme}-${a.width}-${name}: ${why.join("; ")}`);
          if (wait === "timeout") result.problems.push(`${a.id} ${theme}-${a.width}-${name}: still settling after 10 s`);
        };

        const visit = async (theme, name, hash) => {
          await page.evaluate((h) => (location.hash = `#/${h}`), hash);
          await sleep(150);
          await shoot(theme, name, await ready(true));
        };

        for (const theme of a.themes) {
          const first = await open(theme, "overview");
          await shoot(theme, "overview", first);
          if (wide) {
            for (const t of a.goalsTabs) await visit(theme, `goals-${t}`, `goals/${t}`);
            for (const t of a.moneyTabs) await visit(theme, `money-${t}`, `money/${t}`);
            await visit(theme, "decide-session", "decide");
            // One decision item: the first link on the agenda that isn't Explore or Questions.
            const item = await page.evaluate(() => {
              const links = [...document.querySelectorAll('a[href^="#/decide/"]')].map((l) => l.getAttribute("href").slice(2));
              return links.find((h) => !/^decide\/(explore|questions)(\/|$)/.test(h)) ?? null;
            });
            if (item) await visit(theme, "decide-item", item);
            else result.skipped.push(`${a.id} ${theme}-${a.width}-decide-item: no item on the agenda`);
            await visit(theme, "decide-explore", "decide/explore");
            await visit(theme, "decide-questions", "decide/questions");
            await visit(theme, "years", "years");
            await visit(theme, "assumptions", "assumptions");
            await visit(theme, "setup-1", "setup");
            // The settings panel, open over the overview.
            await page.evaluate(() => (location.hash = "#/overview"));
            await ready(true);
            await page.evaluate(() => document.querySelector(".settings__button")?.click());
            await sleep(300);
            await shoot(theme, "settings", "ok");
          } else {
            await visit(theme, "goals", "goals");
            await visit(theme, "money", "money");
            await visit(theme, "decide-session", "decide");
            await visit(theme, "years", "years");
            await visit(theme, "assumptions", "assumptions");
            await visit(theme, "setup-1", "setup");
          }
        }
        return result;
      },
      { args: [{ id: h.id, plan: h.plan, storage: h.storage, width, themes: THEMES, goalsTabs: GOALS_TABS, moneyTabs: MONEY_TABS, base: BASE, out: OUT, planFile: PLAN_FILE }], timeout: 300 },
    );
    report.captures += out.captures;
    report.problems.push(...out.problems);
    report.skipped.push(...out.skipped);
    log(`${h.id} @${width}: ${out.captures} captures`);
  }
}
const errors = (await tab.errors()).entries.map((e) => e.text ?? JSON.stringify(e));
await tab.close();
return { ...report, seconds: Math.round((Date.now() - started) / 1000), consoleErrors: errors.slice(0, 20) };
```

## 3. Stop the server

```sh
pkill -f "vite --port 5330"
```

Then open the pictures under `/tmp/otium-review/<household>/` (or diff two runs with `tab.diffScreenshot`).
