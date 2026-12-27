// Opens every page of Kumiren and Kumiren Estate in a real, headless browser, on made-up households, at desktop and phone sizes, and fails on what
// can be measured: sideways scrolling, a missing or doubled heading, broken text, controls that are too small, unnamed or in
// the wrong typeface, text sizes off the scale, faint text, a current tab that is out of sight, and errors.
//
//   npm run check:pages                          measure
//   npm run check:pages -- --shots <folder>      measure, and save a picture of every page
//   npm run check:pages -- --app estate          one app: estate or freedom
//   npm run check:pages -- --only details,after  some pages (by first word of the address)
//
// Known faults waiting to be fixed are in scripts/check-pages.known.json. The list only gets shorter: a new fault fails, and so
// does one on the list that no longer happens (take it off). It can't judge taste: that is what a design record is for.
import { spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { runnerImport } from "vite";
import * as estate from "./estate-households.mjs";

const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
const shots = arg("--shots");
const only = arg("--only")?.split(",");
const write = process.argv.includes("--write-known");
const KNOWN = join(import.meta.dirname, "check-pages.known.json");
const chrome = process.env.CHROME_PATH ?? ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!chrome) { console.error("check:pages: no Chrome found. Set CHROME_PATH."); process.exit(1); }
const root = join(import.meta.dirname, "..");
const freedom = async (path) => (await runnerImport(join(root, "apps/freedom/src", path), { root, logLevel: "error" })).module;
/** What there is to open: each app's made-up households, with the files, browser storage and pages each one needs. */
async function visits(app) {
  const [{ HOUSEHOLDS }, { PAGES }, { SETUP_STEPS }] = await Promise.all([freedom("fixtures/households.ts"), freedom("pages/types.ts"), freedom("pages/setup/steps.ts")]);
  const both = estate.bothPlans(HOUSEHOLDS.find((h) => h.id === "carrying-out").plan(new Date()));
  if (app === "estate")
    return [...estate.HOUSEHOLDS, { id: "both-plans", ...both }].map((h) => ({
      app, id: h.id, title: "Kumiren Estate", storage: {},
      files: { ...(h.plan && { "plan.json": h.plan }), ...(h.estate && { "estate.json": h.estate }) },
      pages: h.plan ? [...estate.PAGES, ...(h.id === "couple" ? estate.SETUP : [])] : estate.SETUP.slice(0, 1),
      dark: h.id === "couple",
    }));
  const main = PAGES.map((p) => p.id);
  // Every tab and step once, on the sample; the other households show the main pages in their own states.
  const every = [...main, ...["words", "built-in", "goals", "legacy"].map((t) => `goals/${t}`), ...["people", "assets", "income", "protection"].map((t) => `money/${t}`), "years/markets", "years/flow", "decide/explore", "decide/questions", "decide/freedom-date", "decide/social-security"];
  // The sample can't go past the first step of setting up, so the steps are opened on a household of its own.
  const steps = SETUP_STEPS.map((x) => `setup/${x.id}`);
  const today = new Date();
  const together = { app, id: "both-plans", title: "Kumiren Freedom", storage: {}, files: { "plan.json": both.plan, "estate.json": both.estate }, pages: ["overview", "todo", "todo/calendar", "decide/todo"], dark: true };
  return [together, ...HOUSEHOLDS.map((h) => ({ app, id: h.id, title: "Kumiren Freedom", storage: h.storage?.(today) ?? {}, files: { "plan.json": h.id === "underfunded" ? { ...h.plan(today), synthetic: false } : h.plan(today) }, pages: h.id === "sample" ? every : h.id === "underfunded" ? [...main, "decide/freedom-date", ...steps] : h.id === "carrying-out" ? [...main, "decide/todo", "decide/life-cover:1"] : h.id === "single" ? [...main, "decide/freedom-date"] : main, dark: h.id === "sample" }))];
}

/** Any port nobody is using. */
const freePort = () => new Promise((done) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => done(port)); }); });
let browser;
const running = new Set();
/** An app of its own on made-up files: households are opened side by side, and each has its own. */
async function serve(app, files) {
  const dir = mkdtempSync(join(tmpdir(), "kumiren-pages-"));
  const write = () => { for (const f of ["plan.json", "household.json", "freedom.json", "estate.json"]) rmSync(join(dir, f), { force: true }); for (const [f, body] of Object.entries(files)) writeFileSync(join(dir, f), JSON.stringify(body)); };
  write();
  const port = await freePort();
  // BROWSER=none, and never --open: this runs out of the household's sight.
  const child = spawn(process.execPath, ["node_modules/vite/bin/vite.js", `apps/${app}`, "--port", String(port), "--strictPort", "--bypass-lock"], { cwd: root, env: { ...process.env, BROWSER: "none", PLAN_FILE: join(dir, "plan.json") }, stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  child.stderr.on("data", (d) => { said += d; });
  const stop = () => { running.delete(stop); child.kill(); rmSync(dir, { recursive: true, force: true }); };
  running.add(stop);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(base)).ok) break; } catch {} if (i > 160 || child.exitCode !== null) { stop(); throw new Error(`${app} didn't start. ${said}`); } await sleep(250); }
  return { base, write, stop };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page. */
function measure({ phone, title }) {
  const out = [];
  const all = [...document.querySelectorAll("body *")];
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && el.checkVisibility() && !el.closest(".skip-link, .visually-hidden, .sr-only"); };
  const words = (el) => (el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const who = (el) => `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ""}`;
  const add = (check, what, eg = "") => out.push({ check, what, eg });
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) add("scroll", `the page scrolls sideways by ${root.scrollWidth - root.clientWidth}px`);
  const h1 = [...document.querySelectorAll("h1")].filter((el) => el.getClientRects().length).length;
  if (h1 !== 1) add("heading", `${h1} main headings`);
  if (!document.title.endsWith(` · ${title}`)) add("title", document.title);
  const bad = document.body.innerText.match(/.{0,20}(\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]).{0,20}/);
  if (bad) add("text", bad[0]);
  if (document.querySelector('.boot[role="alert"]')) add("text", "the app couldn't open");
  const controls = all.filter((el) => el.matches("a[href],button,input,select,textarea,summary") && shown(el) && !el.disabled);
  const family = getComputedStyle(document.body).fontFamily;
  // What the household writes for itself is set in a typeface of its own (--serif), and nothing else is.
  const theirs = getComputedStyle(document.documentElement).getPropertyValue("--serif").trim();
  const limit = phone ? 44 : 24;
  for (const el of controls) {
    const label = el.labels?.[0];
    const name = el.getAttribute("aria-label") || el.innerText?.trim() || label?.innerText?.trim() || el.getAttribute("title") || el.getAttribute("aria-labelledby");
    if (!name) add("name", who(el));
    const plain = el.matches("input[type=checkbox],input[type=radio],input[type=range]");
    if (!plain && (el.innerText?.trim() || el.matches("input,select,textarea")) && getComputedStyle(el).fontFamily !== family && !(el.matches("textarea") && getComputedStyle(el).fontFamily === theirs)) add("typeface", who(el), words(el));
    const inline = el.matches("a") && getComputedStyle(el).display === "inline" && (el.parentElement.innerText?.length ?? 0) > (el.innerText?.length ?? 0) + 15;
    if (inline) continue;
    let { width, height } = el.getBoundingClientRect();
    if (plain && label) { const l = label.getBoundingClientRect(); width = Math.max(width, l.width); height = Math.max(height, l.height); }
    for (const p of ["::before", "::after"]) { const s = getComputedStyle(el, p); if (s.content !== "none" && s.position === "absolute") { width = Math.max(width, parseFloat(s.width) || 0); height = Math.max(height, parseFloat(s.height) || 0); } }
    if (Math.round(width) < limit || Math.round(height) < limit) add("size", `${who(el)} ${Math.round(Math.min(width, height))}px`, words(el));
  }
  for (const t of document.querySelectorAll(".page-tabs [aria-current=page]")) {
    if (!shown(t)) continue;
    const r = t.getBoundingClientRect(); const box = t.parentElement.getBoundingClientRect();
    if (r.left < box.left - 1 || r.right > Math.min(box.right, innerWidth) + 1) add("tab", "the current tab is partly out of sight", words(t));
  }
  // Type sizes and faint text, on elements with words of their own.
  const sizes = new Set();
  const read = (rules) => { for (const r of rules) { if (r.cssRules) read(r.cssRules); if (r.selectorText && /^:root\b/.test(r.selectorText)) for (const n of r.style) if (n.startsWith("--text-")) sizes.add(n); } };
  for (const s of document.styleSheets) try { read(s.cssRules); } catch {}
  const probe = document.createElement("i"); document.body.append(probe);
  const px = [...sizes].map((n) => { probe.style.fontSize = `var(${n})`; return parseFloat(getComputedStyle(probe).fontSize); }); probe.remove();
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = "#000"; canvas.fillStyle = c; canvas.fillRect(0, 0, 1, 1); const d = canvas.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  for (const el of all) {
    if (!shown(el) || el.closest("svg,code") || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    if (!px.some((p) => Math.abs(p - size) < 0.1)) add("type", `${who(el)} ${size}px`, words(el));
    let bg = null;
    for (let p = el; p; p = p.parentElement) { const b = getComputedStyle(p); if (b.backgroundImage !== "none" || Number(b.opacity) < 1) { bg = null; break; } const c = rgba(b.backgroundColor); if (c[3] > 0.98) { bg = c; break; } if (c[3] > 0) break; }
    if (!bg) continue;
    const [a, b] = [lum(rgba(s.color)), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const need = size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need - 0.05) add("contrast", `${who(el)} ${ratio.toFixed(1)}:1`, words(el));
  }
  return out;
}

/**
 * Settled: nothing still being worked out, the workers' answers in (the count beside Decide comes from the last of them; a
 * household with nothing to decide has none, so that wait ends), and the page no longer changing.
 */
const settled = (page, counts) =>
  page.evaluate((counts) => new Promise((done) => {
    const from = Date.now();
    let calm = 0;
    let was = "";
    const look = () => {
      const text = document.querySelector("main")?.innerText ?? "";
      const waiting = counts && document.querySelector(".nav__count") === null && Date.now() - from < 4000;
      const busy = text !== was || waiting || document.querySelector("[data-settling], .boot:not([role=alert])") !== null || document.querySelector("h1") === null;
      was = text;
      calm = busy ? 0 : calm + 1;
      if (calm >= 6 || Date.now() - from > 12_000) document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(done)));
      else setTimeout(look, 50);
    };
    look();
  }), counts);

const faults = new Map();
let cases = 0;
async function visit(v) {
  const pages = v.pages.filter((p) => !only || only.includes(p.split("/")[0]));
  if (pages.length === 0) return;
  const { base, write, stop } = await serve(v.app, v.files);
  try {
    for (const width of [1440, 390]) for (const theme of v.dark ? ["light", "dark"] : ["light"]) {
      write();
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setViewport({ width, height: width > 600 ? 900 : 844 });
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }]);
      await page.evaluateOnNewDocument((storage) => { for (const [k, x] of Object.entries(storage)) if (localStorage.getItem(k) === null) localStorage.setItem(k, x); }, v.storage);
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 120)));
      page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push(m.text().slice(0, 120)); });
      for (const [n, address] of pages.entries()) {
        if (n === 0) await page.goto(`${base}/#/${address}`, { waitUntil: "networkidle0" });
        else await page.evaluate((a) => { location.hash = `#/${a}`; }, address);
        await settled(page, v.app === "freedom");
        cases++;
        const found = await page.evaluate(measure, { phone: width < 600, title: v.title });
        // The menu fits, whole, without a scrollbar of its own, on this window and on a short one.
        if (width > 600) for (const height of [900, 600]) {
          await page.setViewport({ width: height === 600 ? 1280 : width, height });
          const over = await page.evaluate(() => { const m = document.querySelector(".sidebar"); return m ? Math.max(...[m, ...m.querySelectorAll("*")].map((el) => (el.checkVisibility() && /auto|scroll/.test(getComputedStyle(el).overflowY) ? 999 : 0)), m.scrollHeight - m.clientHeight) : 0; });
          if (over > 1) found.push({ check: "menu", what: `the menu doesn't fit a window ${height}px high`, eg: over === 999 ? "it scrolls" : `${over}px too tall` });
          if (height === 600) await page.setViewport({ width, height: 900 });
        }
        for (const e of errors.splice(0)) found.push({ check: "error", what: e, eg: "" });
        for (const f of found) {
          const key = `${v.app} ${f.check} @${width} ${f.what}`;
          const was = faults.get(key) ?? { eg: f.eg, on: new Set() };
          was.on.add(`${address} (${v.id})`);
          faults.set(key, was);
        }
        if (shots) {
          const folder = join(shots, v.app, v.id);
          mkdirSync(folder, { recursive: true });
          // A WebP can't be taller than this, and a long paper on a phone is. Only the picture stops there: the checks above read it all.
          const tall = await page.evaluate(() => document.documentElement.scrollHeight);
          const whole = tall <= 16_383 ? { fullPage: true } : { clip: { x: 0, y: 0, width, height: 16_383 }, captureBeyondViewport: true };
          await page.screenshot({ path: join(folder, `${address.replaceAll("/", "-")}-${width}-${theme}.webp`), type: "webp", quality: 80, ...whole });
        }
      }
      await context.close();
    }
  } finally {
    stop();
  }
}
const apps = arg("--app") ? [arg("--app")] : ["estate", "freedom"];
try {
  // The longest first, so one doesn't finish alone at the end.
  const queue = (await Promise.all(apps.map(visits))).flat().sort((a, b) => b.pages.length * (b.dark ? 2 : 1) - a.pages.length * (a.dark ? 2 : 1));
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
  const lane = async () => { for (let v = queue.shift(); v; v = queue.shift()) await visit(v); };
  await Promise.all(Array.from({ length: Math.min(6, Math.max(2, Math.floor(availableParallelism() / 2))) }, lane));
} finally {
  await browser?.close().catch(() => {});
  for (const stop of [...running]) stop();
}

// The size and ratio in a fault are for reading; the same control a pixel off is the same fault.
const stable = (key) => key.replace(/ \d+(\.\d+)?(px|:1)$/, "");
const now = new Map([...faults].map(([k, v]) => [stable(k), { key: k, ...v }]));
if (write) { writeFileSync(KNOWN, `${JSON.stringify([...now.keys()].sort(), null, 2)}\n`); console.log(`check:pages: wrote ${now.size} known faults`); process.exit(0); }
const known = new Set(existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, "utf8")) : []);
const fresh = [...now].filter(([k]) => !known.has(k));
const gone = only || apps.length < 2 ? [] : [...known].filter((k) => !now.has(k));
for (const [, f] of fresh) console.log(`  ${f.key}${f.eg ? `  "${f.eg}"` : ""}  on ${[...f.on].slice(0, 4).join(", ")}${f.on.size > 4 ? ` and ${f.on.size - 4} more` : ""}`);
for (const k of gone) console.log(`  fixed, so take it off scripts/check-pages.known.json: ${k}`);
console.log(`check:pages: ${cases} pages opened, ${fresh.length} new faults, ${known.size - gone.length} known and waiting`);
process.exit(fresh.length || gone.length ? 1 : 0);
