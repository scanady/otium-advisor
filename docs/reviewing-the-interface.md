# Reviewing the interface

**Start with `npm run check:pages`.** It opens every page of both apps in a headless browser and fails on faults that can be measured; `-- --shots <folder>` also saves a picture of each. The recipes below go further, for Kumiren alone.

**Before giving anyone a preview link, restart that server and look at the link itself.** `check:pages` starts servers of its own, so it can't see that a long-running preview is still sending out an old stylesheet. That happened on 2026-12-24: Estate's menu lost its background and the scene drew in black.

[← Back to the README](../README.md)

## Capturing every test household

Every household in `apps/freedom/src/fixtures/households.ts` is opened in a throwaway dev server and photographed, so a
change to the interface can be looked at in the states the sample never reaches (blank, one person, retired,
underfunded, a check-in half done, very long names…).

There is no `npm run capture`: `puppeteer-core` isn't a dependency, and none is added for this. The recipe below
is run with the eval `browser` tool (JavaScript cell, Bun), which drives its managed Chromium (`app: "chromium"`). Launching Chrome itself (`app: "/usr/bin/google-chrome-stable"`) works only when no other Chrome is running, so it is not used here.
It only touches `/tmp/kumiren-capture/` (the plan file and its backups), `/tmp/kumiren-review/` (the pictures) and
port 5330.

A second recipe further down, *Checks mode*, measures every household instead of photographing it (sideways scroll, tab title, headings, target sizes, text sizes), on its own server (port 5420, `/tmp/kumiren-checks/`).

### 1. Start the server

```sh
mkdir -p /tmp/kumiren-capture
PLAN_FILE=/tmp/kumiren-capture/plan.json npx vite apps/freedom --port 5330 --strictPort --bypass-lock &
```

(The server reads the plan file on every request, so the recipe swaps households by rewriting it. Never point
`PLAN_FILE` at a real plan. The headless-browser daemon needs the empty folder `/home/sean/_dev/haus-advisor` to exist.)

### 2. Run the recipe

Paste the block into an eval cell (`language: js`, `timeout: 3600`). Set `ONLY` to a list of household ids to
capture a few. It writes `/tmp/kumiren-review/<household>/<theme>-<width>-<page>.png` and prints a summary, with a
line for every page that showed `NaN`, the error boundary, an empty page or a console error.

- 1440 wide: every page: overview, goals (each of 4 tabs), money (each of 4 tabs), advice, decide session, one decision
  item (the first on the agenda), decide/explore, decide/questions, years, assumptions, setup step 1, settings open.
- 390 wide: the main pages only: overview, goals, money, advice, decide session, years, assumptions, setup step 1 (no
  tabs, no decision item, no explore/questions, no settings panel).
- Each page waits until nothing has `[data-settling]` and the Decide count has appeared (a household with
  nothing to decide never shows one, so that wait is 1.5 s once the page has settled), or 10 s.

```js
const ONLY = null; // e.g. ["sample", "retired"]
const BASE = "http://127.0.0.1:5330";
const OUT = "/tmp/kumiren-review";
const PLAN_FILE = "/tmp/kumiren-capture/plan.json";
const THEMES = ["light", "dark"];
const WIDTHS = [1440, 390];
const GOALS_TABS = ["words", "built-in", "goals", "legacy"];
const MONEY_TABS = ["people", "assets", "income", "protection"];

const { HOUSEHOLDS } = await import(`${process.cwd()}/apps/freedom/src/fixtures/households.ts`);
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

        /** A fresh page load of this household: plan file rewritten, kumiren-* storage replaced, then the app opened. */
        const open = async (theme, hash) => {
          await page.goto(`${BASE_URL}/api/plan?load=${++load}`);
          await page.evaluate(
            (theme, storage) => {
              for (const k of Object.keys(localStorage)) if (k.startsWith("kumiren-")) localStorage.removeItem(k);
              localStorage.setItem("kumiren-theme", theme);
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
            await visit(theme, "advice", "advice");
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
            await visit(theme, "advice", "advice");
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

### 3. Stop the server

```sh
pkill -f "vite apps/freedom --port 5330"
```

Then open the pictures under `/tmp/kumiren-review/<household>/` (or diff two runs with `tab.diffScreenshot`).

## Checks mode: measuring every household instead of looking at it

`npm run check` (typecheck, the static checks, the tests) catches what source text can show. This recipe catches what only a
rendered page can: every household × page × {1440, 390 wide} × {light, dark} is opened and measured, and the result is a
pass/fail table. It reads the page and changes nothing in it. It loads the page probe from the design skill
(`/home/sean/.agents/skills/design-ux-application/scripts/page-probe.js`) and calls `uxProbe.scrolling()` and `uxProbe.structure()`;
for controls it uses the probe's own helpers over the whole page, because `uxProbe.controls()` only looks at the first screen.
Text sizes are compared with the `--text-*` tokens that `packages/ui/src/theme.css` defines.

What each column means (a failure names the page and the element):

| Column | Passes when |
|---|---|
| `scroll` | The page does not scroll sideways: `scrollWidth ≤ clientWidth` on `<html>`. |
| `title` | `document.title` is `<navigation label> · Kumiren Freedom`, or `<label> · <place> · Kumiren Freedom` inside Decide and Set up. |
| `h1` | There is exactly one visible `<h1>`. |
| `text` | No `NaN`, `undefined`, `Infinity` or `[object Object]` in the page's text, no error boundary, and the page settles within 10 s. |
| `size` | No interactive control's target is under 24px on either side, or under 44px at 390 wide (at 24px a smaller target passes with the spacing exception of WCAG 2.2 SC 2.5.8: a 24px circle on its centre touches no other control). The target is the control, the label around a visually hidden input, or the control as an absolutely placed `::before`/`::after` enlarges it. Inline links in a sentence are exempt, as the probe exempts them; the controls in `SMALL_OK` are allowed, each with its reason. |
| `name` | Every interactive control has an accessible name. |
| `font` | Every size of text on the page is one of the `--text-*` tokens as it computes at this width (code inside a sentence is `--text-code`, a fraction of its parent, and is skipped). |
| `console` | No console error or uncaught exception while a household's pages were visited. |

### Run it

```sh
mkdir -p /tmp/kumiren-checks
PLAN_FILE=/tmp/kumiren-checks/plan.json npx vite apps/freedom --port 5420 --strictPort --bypass-lock &
```

(The same note as in step 1 applies: the headless-browser daemon needs its empty folder to exist.)

Paste the block into an eval cell (`language: js`, `timeout: 3600`). It uses only `/tmp/kumiren-checks/` and port 5420, never
`data/plan.json`, `.sample/` or the servers on 5317, 5318 and 5319. Set `ONLY` to a list of household ids; set `MAIN_ONLY` to
`true` for just the seven navigation pages (a fifth of the time). The pages are: overview, the four tabs of goals and of money,
decide, its first item, explore and questions, years, assumptions, and the nine steps of set-up.

```js
const ONLY = null; // e.g. ["sample", "retired"]
const MAIN_ONLY = false; // true: only the seven navigation pages
const BASE = "http://127.0.0.1:5420";
const PLAN_FILE = "/tmp/kumiren-checks/plan.json";
const REPO = process.cwd();
const PROBE = "/home/sean/.agents/skills/design-ux-application/scripts/page-probe.js";
const THEMES = ["light", "dark"];
const WIDTHS = [1440, 390];

// Controls allowed under the size limit, each with the reason. Everything else under 24px (44px at 390) fails.
const SMALL_OK = [
  // { selector: ".some-class", reason: "why this one may be small" },
];

const { PAGES: NAV } = await import(`${REPO}/apps/freedom/src/pages/types.ts`);
const { SETUP_STEPS } = await import(`${REPO}/apps/freedom/src/pages/setup/steps.ts`);
const { HOUSEHOLDS } = await import(`${REPO}/apps/freedom/src/fixtures/households.ts`);
const now = new Date();
const households = HOUSEHOLDS.filter((h) => !ONLY || ONLY.includes(h.id)).map((h) => ({
  id: h.id,
  plan: JSON.stringify(h.plan(now)),
  storage: h.storage?.(now) ?? {},
}));

// The probe, with its helpers handed out so the whole page can be measured by the rules of uxProbe.controls().
const probe = await Bun.file(PROBE).text();
const probeSource = probe.replace("window.uxProbe = {", "window.uxProbeParts = { all, shown, describe, accessibleName, INTERACTIVE, text };\n  window.uxProbe = {");
if (probeSource === probe) throw new Error("page-probe.js no longer has `window.uxProbe = {`: update the replace that exposes its helpers");

// A page: its name in the report, its address, and the pattern its title must match ("Goals · Kumiren Freedom", "Decide · Explore freely · Kumiren Freedom").
const page = (name, hash, id) => ({ name, hash, title: `^${NAV.find((p) => p.id === id).label}( · [^·]+)? · Kumiren Freedom$` });
const pages = NAV.map((p) => page(p.id, p.id, p.id));
if (!MAIN_ONLY) {
  pages.push(
    ...["words", "built-in", "goals", "legacy"].map((t) => page(`goals-${t}`, `goals/${t}`, "goals")),
    ...["people", "assets", "income", "protection"].map((t) => page(`money-${t}`, `money/${t}`, "money")),
    page("decide-item", null, "decide"), // the first item on the agenda, found on the page
    page("decide-explore", "decide/explore", "decide"),
    page("decide-questions", "decide/questions", "decide"),
    ...SETUP_STEPS.map((s) => page(`setup-${s.id}`, `setup/${s.id}`, "setup")),
  );
}

const CHECKS = ["scroll", "title", "h1", "text", "size", "name", "font", "console"];
const tab = await browser.open({ name: "checks", url: `${BASE}/api/plan`, app: "chromium", viewport: { width: 1440, height: 900 } });
const started = Date.now();
const failures = []; // { household, width, theme, page, check, detail }
const measured = {}; // household → page cases measured

for (const h of households) {
  for (const width of WIDTHS) {
    await tab.emulate({ viewport: { width, height: width > 600 ? 900 : 844 } });
    for (const theme of THEMES) {
      const out = await tab.run(
        async ({ page: browserPage }, a) => {
          const fs = await import("node:fs");
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const results = [];
          let load = 0;

          // No [data-settling], no boot screen, and the Decide count (or 1.5 s without one once settled): at most 10 s.
          const ready = (warm) =>
            browserPage.evaluate(
              (warm) =>
                new Promise((resolve) => {
                  const t0 = Date.now();
                  let calm = null;
                  const tick = () => {
                    const busy = !!document.querySelector("[data-settling], .boot");
                    const counted = !!document.querySelector(".nav__count") || warm;
                    if (busy) calm = null;
                    else calm ??= Date.now();
                    const done = calm !== null && Date.now() - calm >= 300 && (counted || Date.now() - calm >= 1500);
                    if (done || Date.now() - t0 > 10_000) return document.fonts.ready.then(() => resolve(Date.now() - t0 > 10_000 ? "timeout" : "ok"));
                    setTimeout(tick, 100);
                  };
                  tick();
                }),
              warm,
            );

          /** A fresh load of this household in this theme, with the probe in the page. */
          const open = async (hash) => {
            await browserPage.goto(`${a.base}/api/plan?load=${++load}`);
            await browserPage.evaluate(
              (theme, storage) => {
                for (const k of Object.keys(localStorage)) if (k.startsWith("kumiren-")) localStorage.removeItem(k);
                localStorage.setItem("kumiren-theme", theme);
                for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
              },
              a.theme,
              a.storage,
            );
            fs.writeFileSync(a.planFile, a.plan);
            await browserPage.goto(`${a.base}/?load=${load}#/${hash}`);
            const state = await ready(false);
            await browserPage.evaluate((src) => (0, eval)(src), a.probe);
            return state;
          };

          /** Everything measured on the page as it stands: [{ check, detail }]. Runs in the page. */
          const measure = (m) => {
            const { all, shown, describe, accessibleName, INTERACTIVE, text } = window.uxProbeParts;
            const fails = [];
            const fail = (check, detail, items = []) => fails.push({ check, detail, items });
            // An element as "tag.class", its name and its size: the same control reads the same on every page and household.
            const ident = (el) => {
              const cls = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : "";
              const name = (el.getAttribute("aria-label") || text(el) || el.getAttribute("title") || "").slice(0, 40);
              return { sel: `${el.tagName.toLowerCase()}${cls}`, name };
            };
            const root = document.documentElement;

            if (root.scrollWidth > root.clientWidth) {
              const wide = uxProbe.scrolling().widerThanWindow;
              fail("scroll", `scrollWidth ${root.scrollWidth} > clientWidth ${root.clientWidth}${wide.length ? `; wider: ${wide.slice(0, 3).join(", ")}` : ""}`);
            }
            if (!new RegExp(m.title).test(document.title)) fail("title", `"${document.title}"`);
            const h1 = uxProbe.structure().h1Count;
            if (h1 !== 1) fail("h1", `${h1} visible h1`);
            const bad = document.body.innerText.match(/.{0,30}(?:\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]).{0,30}/);
            if (bad) fail("text", JSON.stringify(bad[0].replace(/\s+/g, " ")));
            if (document.querySelector('.boot[role="alert"]')) fail("text", "the error boundary is showing");

            // Controls: the probe's own list of interactive elements, over the whole page.
            const controls = all(INTERACTIVE).filter((el) => shown(el) && !el.disabled);
            const inline = (el) => el.matches("a") && getComputedStyle(el).display === "inline" && text(el.parentElement).length > text(el).length + 20;
            const allowed = (el) => m.smallOk.some((x) => el.matches(x.selector) || el.closest(x.selector));
            const limit = m.width <= 600 ? 44 : 24;
            // The box a pointer can hit: the control itself; the label of a tick box or radio (a click on it works the control); or the control grown
            // by an absolutely placed ::before / ::after that is there to enlarge its target.
            const target = (el) => {
              let r = el.getBoundingClientRect();
              if (el.matches("input[type=checkbox],input[type=radio]")) {
                const label = el.closest("label") || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`));
                if (label) {
                  const l = label.getBoundingClientRect();
                  r = { width: Math.max(r.width, l.width), height: Math.max(r.height, l.height) };
                }
              }
              let w = r.width;
              let h = r.height;
              for (const pseudo of ["::before", "::after"]) {
                const s = getComputedStyle(el, pseudo);
                if (s.content !== "none" && s.position === "absolute") {
                  w = Math.max(w, parseFloat(s.width) || 0);
                  h = Math.max(h, parseFloat(s.height) || 0);
                }
              }
              return { w: Math.round(w), h: Math.round(h) };
            };
            const boxes = controls.map((el) => {
              const r = el.getBoundingClientRect();
              const t = target(el);
              return { el, t, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
            });
            let small = boxes.filter((b) => !inline(b.el) && !allowed(b.el) && (b.t.w < limit || b.t.h < limit));
            if (m.width > 600) {
              // WCAG 2.2 SC 2.5.8 (24px), spacing exception: a smaller target stands if a 24px circle on its centre touches no other
              // control and no other small target's circle. On a phone the app's own rule applies, 44px, with no exception.
              const clear = (b) =>
                !boxes.some((o) => {
                  if (o === b || b.el.contains(o.el) || o.el.contains(b.el)) return false;
                  const r = o.el.getBoundingClientRect();
                  const dx = Math.max(r.left - b.cx, 0, b.cx - r.right);
                  const dy = Math.max(r.top - b.cy, 0, b.cy - r.bottom);
                  if (dx * dx + dy * dy < 144) return true;
                  return small.includes(o) && Math.hypot(o.cx - b.cx, o.cy - b.cy) < 24;
                });
              small = small.filter((b) => !clear(b));
            }
            const sized = (b) => ({ ...ident(b.el), size: `${b.t.w}x${b.t.h}`, min: Math.min(b.t.w, b.t.h) });
            if (small.length) fail("size", `${small.length} under ${limit}px`, small.map(sized));
            const unnamed = controls.filter((el) => !accessibleName(el));
            if (unnamed.length) fail("name", `${unnamed.length} without a name`, unnamed.map(ident));

            // Text sizes: each must be a --text-* token as it computes at this width.
            const names = new Set();
            const collect = (rules) => {
              for (const r of rules) {
                if (r.cssRules) collect(r.cssRules);
                if (r.selectorText && /^:root\b/.test(r.selectorText)) for (const n of r.style) if (n.startsWith("--text-")) names.add(n);
              }
            };
            for (const sheet of document.styleSheets) {
              try {
                collect(sheet.cssRules);
              } catch {}
            }
            const rootStyle = getComputedStyle(root);
            const rem = parseFloat(rootStyle.fontSize);
            const scale = [...names].map((name) => {
              const value = rootStyle.getPropertyValue(name).trim();
              const match = /^([\d.]+)rem$/.exec(value);
              return match ? Number(match[1]) * rem : null;
            }).filter((size) => size !== null);
            const off = [];
            for (const el of all("body *")) {
              if (!shown(el) || el.closest("code,kbd,samp,pre")) continue;
              const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
              // A field shows text in its own font; a slider, tick box or radio has none.
              if (!own && !el.matches("input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=file],[type=hidden],[type=image]),select,textarea")) continue;
              const size = parseFloat(getComputedStyle(el).fontSize);
              if (!scale.some((s) => Math.abs(s - size) < 0.01)) off.push({ ...ident(el), size: `${size}px` });
            }
            if (off.length) fail("font", `${off.length} off the --text scale`, off);
            return fails;
          };

          for (const [i, m] of a.pages.entries()) {
            let hash = m.hash;
            if (m.name === "decide-item") {
              hash = await browserPage.evaluate(() => {
                const links = [...document.querySelectorAll('a[href^="#/decide/"]')].map((l) => l.getAttribute("href").slice(2));
                return links.find((h) => !/^decide\/(explore|questions)(\/|$)/.test(h)) ?? null;
              });
              if (!hash) continue; // nothing on this household's agenda
            }
            let state;
            if (i === 0) state = await open(hash);
            else {
              await browserPage.evaluate((h) => (location.hash = `#/${h}`), hash);
              await sleep(150);
              state = await ready(true);
            }
            const fails = await browserPage.evaluate(measure, { title: m.title, width: a.width, smallOk: a.smallOk });
            if (state === "timeout") fails.push({ check: "text", detail: "still settling after 10 s" });
            results.push({ page: m.name, fails });
          }
          return results;
        },
        { args: [{ plan: h.plan, storage: h.storage, width, theme, base: BASE, planFile: PLAN_FILE, probe: probeSource, smallOk: SMALL_OK, pages }], timeout: 300 },
      );
      measured[h.id] = (measured[h.id] ?? 0) + out.length;
      for (const r of out) for (const f of r.fails) failures.push({ household: h.id, width, theme, page: r.page, ...f });
    }
    for (const e of (await tab.errors({ clear: true })).entries) failures.push({ household: h.id, width, theme: "-", page: "(any)", check: "console", detail: (e.text ?? JSON.stringify(e)).slice(0, 160) });
    log(`${h.id} @${width}: done`);
  }
}
await tab.close();

// The table: a row per household, a cell per check with how many page × width × theme cases failed ("ok" when none).
console.table(
  households.map((h) => ({
    household: h.id,
    cases: measured[h.id] ?? 0,
    ...Object.fromEntries(CHECKS.map((c) => [c, failures.filter((f) => f.household === h.id && f.check === c).length || "ok"])),
  })),
);
// The failures, once each: the same control (or message) at the same width is one line, with the pages and runs it was seen on.
const merged = new Map();
for (const f of failures) {
  const items = f.items?.length ? f.items.map((i) => ({ what: `${i.sel}${i.min ? ` ${i.min}px` : i.size ? ` ${i.size}` : ""}`, name: i.name })) : [{ what: f.detail, name: "" }];
  for (const i of items) {
    const key = `${f.check} @${f.width} ${i.what}`;
    const m = merged.get(key) ?? { check: f.check, width: f.width, what: i.what, names: new Set(), pages: new Set(), runs: new Set() };
    if (i.name) m.names.add(i.name);
    m.pages.add(f.page);
    m.runs.add(`${f.household}/${f.theme}`);
    merged.set(key, m);
  }
}
const lines = [...merged.values()]
  .sort((a, b) => a.check.localeCompare(b.check) || a.width - b.width || a.what.localeCompare(b.what))
  .map((m) => `${m.check.padEnd(6)} @${m.width} ${m.what}${m.names.size ? `  e.g. ${[...m.names].slice(0, 3).map((n) => `"${n}"`).join(", ")}` : ""}  on ${[...m.pages].join(", ")} (${m.runs.size} of ${households.length * THEMES.length} household/theme runs)`);
return { seconds: Math.round((Date.now() - started) / 1000), failed: failures.length, distinct: merged.size, lines };
```

### Stop the server

```sh
pkill -f "vite apps/freedom --port 5420"
```
