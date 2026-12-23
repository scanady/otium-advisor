// Opens every Kumiren Estate page in a real browser, on made-up households, at desktop and phone sizes, and fails on what
// can be measured: sideways scrolling, a missing or doubled heading, broken text, controls that are too small, unnamed or in
// the wrong typeface, text sizes off the scale, faint text, a current tab that is out of sight, and errors.
//
//   npm run check:pages                          measure
//   npm run check:pages -- --shots <folder>      measure, and save a picture of every page
//   npm run check:pages -- --only details,after  some pages (by first word of the address)
//
// Known faults waiting to be fixed are in scripts/check-pages.known.json. The list only gets shorter: a new fault fails, and so
// does one on the list that no longer happens (take it off). It can't judge taste: that is what a design record is for.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { HOUSEHOLDS, PAGES, SETUP } from "./estate-households.mjs";

const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
const shots = arg("--shots");
const only = arg("--only")?.split(",");
const write = process.argv.includes("--write-known");
const KNOWN = join(import.meta.dirname, "check-pages.known.json");
/** Any port nobody is using. */
const PORT = await new Promise((done) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => done(port)); }); });
const BASE = `http://127.0.0.1:${PORT}`;
const chrome = process.env.CHROME_PATH ?? ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
if (!chrome) { console.error("check:pages: no Chrome found. Set CHROME_PATH."); process.exit(1); }

const dir = mkdtempSync(join(tmpdir(), "kumiren-pages-"));
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "apps/estate", "--port", String(PORT), "--strictPort", "--open", "false", "--bypass-lock"], { env: { ...process.env, PLAN_FILE: join(dir, "plan.json") }, stdio: ["ignore", "ignore", "pipe"] });
let said = "";
server.stderr.on("data", (d) => { said += d; });
let browser;
const stop = async () => { await browser?.close().catch(() => {}); server.kill(); rmSync(dir, { recursive: true, force: true }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in the page. */
function measure(phone) {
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
  if (!/ · Kumiren Estate$/.test(document.title)) add("title", document.title);
  const bad = document.body.innerText.match(/.{0,20}(\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]).{0,20}/);
  if (bad) add("text", bad[0]);
  if (document.querySelector('.boot[role="alert"]')) add("text", "the app couldn't open");
  const controls = all.filter((el) => el.matches("a[href],button,input,select,textarea,summary") && shown(el) && !el.disabled);
  const family = getComputedStyle(document.body).fontFamily;
  const limit = phone ? 44 : 24;
  for (const el of controls) {
    const label = el.labels?.[0];
    const name = el.getAttribute("aria-label") || el.innerText?.trim() || label?.innerText?.trim() || el.getAttribute("title") || el.getAttribute("aria-labelledby");
    if (!name) add("name", who(el));
    const plain = el.matches("input[type=checkbox],input[type=radio],input[type=range]");
    if (!plain && (el.innerText?.trim() || el.matches("input,select,textarea")) && getComputedStyle(el).fontFamily !== family) add("typeface", who(el), words(el));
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

const faults = new Map();
let cases = 0;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE)).ok) break; } catch {} if (i > 120 || server.exitCode !== null) throw new Error(`the app didn't start. ${said}`); await sleep(250); }
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
  for (const h of HOUSEHOLDS) {
    const pages = (h.plan ? [...PAGES, ...(h.id === "couple" ? SETUP : [])] : SETUP.slice(0, 1)).filter((p) => !only || only.includes(p.split("/")[0]));
    for (const width of [1440, 390]) for (const theme of h.id === "couple" ? ["light", "dark"] : ["light"]) {
      for (const f of ["plan.json", "household.json", "freedom.json", "estate.json"]) rmSync(join(dir, f), { force: true });
      if (h.plan) writeFileSync(join(dir, "plan.json"), JSON.stringify(h.plan));
      if (h.estate) writeFileSync(join(dir, "estate.json"), JSON.stringify(h.estate));
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setViewport({ width, height: width > 600 ? 900 : 844 });
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }]);
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 120)));
      page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) errors.push(m.text().slice(0, 120)); });
      for (const [n, address] of pages.entries()) {
        if (n === 0) await page.goto(`${BASE}/#/${address}`, { waitUntil: "networkidle0" });
        else await page.evaluate((a) => { location.hash = `#/${a}`; }, address);
        await page.waitForSelector("h1", { timeout: 10_000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
        await sleep(120);
        cases++;
        const found = await page.evaluate(measure, width < 600);
        for (const e of errors.splice(0)) found.push({ check: "error", what: e, eg: "" });
        for (const f of found) {
          const key = `${f.check} @${width} ${f.what}`;
          const was = faults.get(key) ?? { eg: f.eg, on: new Set() };
          was.on.add(`${address.split("/")[0]} (${h.id})`);
          faults.set(key, was);
        }
        if (shots) {
          const folder = join(shots, h.id);
          mkdirSync(folder, { recursive: true });
          await page.screenshot({ path: join(folder, `${address.replace("/", "-")}-${width}-${theme}.webp`), type: "webp", quality: 80, fullPage: true });
        }
      }
      await context.close();
    }
  }
} finally {
  await stop();
}

// The size and ratio in a fault are for reading; the same control a pixel off is the same fault.
const stable = (key) => key.replace(/ \d+(\.\d+)?(px|:1)$/, "");
const now = new Map([...faults].map(([k, v]) => [stable(k), { key: k, ...v }]));
if (write) { writeFileSync(KNOWN, `${JSON.stringify([...now.keys()].sort(), null, 2)}\n`); console.log(`check:pages: wrote ${now.size} known faults`); process.exit(0); }
const known = new Set(existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, "utf8")) : []);
const fresh = [...now].filter(([k]) => !known.has(k));
const gone = only ? [] : [...known].filter((k) => !now.has(k));
for (const [, f] of fresh) console.log(`  ${f.key}${f.eg ? `  "${f.eg}"` : ""}  on ${[...f.on].slice(0, 4).join(", ")}${f.on.size > 4 ? ` and ${f.on.size - 4} more` : ""}`);
for (const k of gone) console.log(`  fixed, so take it off scripts/check-pages.known.json: ${k}`);
console.log(`check:pages: ${cases} pages opened, ${fresh.length} new faults, ${known.size - gone.length} known and waiting`);
process.exit(fresh.length || gone.length ? 1 : 0);
