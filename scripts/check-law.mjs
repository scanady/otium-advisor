// Compares the laws the estate advice and papers rest on with what each legislature publishes today.
//
//   npm run law              what changed, what couldn't be reached, and what a person is due to read again
//   npm run law -- --save    keep today's text as the copy, once whoever ran it has read the change
//
// It only reads public law. It knows nothing of any household, changes no advice, and never runs inside the apps.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FACTS } from "../packages/engine/src/rules/facts.ts";
import { florida, northCarolina } from "../packages/engine/src/rules/sources.ts";
import { everything, TOPICS } from "./estate-advice.mjs";

const root = join(import.meta.dirname, "..");
export const LAW = join(root, "packages/engine/law");
/** A person looks at each fact again at least this often. */
const QUARTER = 92;
/** Each state's papers cite its own sections as S("…"), in a folder of their own. */
const PAPERS = { florida, northCarolina };

/** What a page says, read one tag at a time: styles and scripts skipped, a new line after each paragraph. */
function wordsOf(html) {
  let out = "", inside = null;
  html.split("<").forEach((part, i) => {
    if (i === 0) { out += part; return; }
    const end = part.indexOf(">");
    const tag = part.slice(0, end < 0 ? undefined : end).trim().toLowerCase().split(/\s/)[0];
    if (inside) { if (tag !== `/${inside}`) return; inside = null; out += " "; }
    else if (tag === "style" || tag === "script") { inside = tag; return; }
    if (tag === "/p" || tag === "/div") out += "\n";
    if (end >= 0) out += part.slice(end + 1);
  });
  return out;
}

/** Only the law itself: no menus, dates or styles. */
export function textOf(html, copy) {
  const body = copy.startsWith("fl-") ? html.match(/<div class="Section">([\s\S]*?)<div id="footer|<div class="Section">([\s\S]*)/i)?.[0] : html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1];
  if (!body) return null;
  const text = wordsOf(body)
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ").replace(/&sect;/g, "§").replace(/&quot;/g, '"').replace(/&(ldquo|rdquo);/g, '"').replace(/&(lsquo|rsquo);/g, "'").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[^\S\n]+/g, " ").replace(/ ?\n[\s]*/g, "\n").trim();
  // A page that has lost its law (an error, a new layout) must never pass for a repeal, or for no change.
  return text.length > 80 && text.includes(copy.slice(3)) ? text.replace(/\n?Copyright (?:©|&copy;)[\s\S]*$/, "").trimEnd() : null;
}

/** Each law with a copy to compare: what cites it. */
export function watched() {
  const out = new Map();
  const add = (source, by) => { const e = out.get(source.copy) ?? { ...source, by: new Set() }; e.by.add(by); out.set(source.copy, e); };
  for (const f of Object.values(FACTS)) for (const { source } of f.sources) if (source.copy) add(source, `fact: ${f.says}`);
  for (const [state, source] of Object.entries(PAPERS)) {
    const folder = join(root, "packages/engine/src/papers", state);
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder)) {
      const code = readFileSync(join(folder, file), "utf8");
      for (const [, section] of code.matchAll(/\bS\("([0-9A-Z]+[-.][0-9A-Z.-]*[0-9A-Z])/g)) add(source(section), `papers: ${state}/${file}`);
    }
  }
  return out;
}
/** The advice that rests on a fact. */
const adviceOn = (says) => Object.entries(everything()).flatMap(([topic, all]) => all.filter((r) => r.rests.some((id) => FACTS[id].says === says)).map((r) => `${TOPICS[topic]}: ${r.says}`));

async function main() {
  const save = process.argv.includes("--save");
  mkdirSync(LAW, { recursive: true });
  const laws = [...watched().values()];
  const changed = [], unreached = [], fresh = [];
  const next = async () => {
    for (let law; (law = laws.shift()); ) {
      let text = null;
      for (let i = 0; i < 3 && text === null; i++) {
        if (i) await new Promise((r) => setTimeout(r, 2000 * i));
        text = await fetch(law.url, { headers: { "User-Agent": "Mozilla/5.0 (Kumiren law check)" }, signal: AbortSignal.timeout(20_000) }).then(async (r) => (r.ok ? textOf(await r.text(), law.copy) : null)).catch(() => null);
      }
      const file = join(LAW, `${law.copy}.txt`);
      const kept = existsSync(file) ? readFileSync(file, "utf8").trimEnd() : null;
      if (text === null) unreached.push(law);
      else if (kept === null) fresh.push(law);
      else if (kept !== text) changed.push({ ...law, kept, text });
      if (save && text !== null && kept !== text) writeFileSync(file, `${text}\n`);
    }
  };
  await Promise.all(Array.from({ length: 4 }, next));

  const say = (line = "") => console.log(line);
  const today = Date.now();
  const due = Object.values(FACTS).filter((f) => f.checked === null || today - Date.parse(f.checked) > QUARTER * 86_400_000);
  say(`# Law check, ${new Date().toISOString().slice(0, 10)}\n`);
  for (const c of changed) {
    const was = new Set(c.kept.split("\n")), is = new Set(c.text.split("\n"));
    say(`## Changed: ${c.cite}\n${c.url}\n`);
    for (const l of was) if (!is.has(l)) say(`- was: ${l.slice(0, 600)}`);
    for (const l of is) if (!was.has(l)) say(`- now: ${l.slice(0, 600)}`);
    say("\nRests on it:");
    for (const by of c.by) { say(`- ${by}`); for (const a of adviceOn(by.replace(/^fact: /, ""))) say(`  - advice: ${a}`); }
    say();
  }
  if (fresh.length) say(`## ${save ? "Saved for the first time" : "No copy saved yet"}\n${fresh.map((l) => `- ${l.cite}`).join("\n")}\n`);
  if (unreached.length) say(`## Couldn't be read, so not checked\n${unreached.map((l) => `- ${l.cite} ${l.url}`).join("\n")}\n`);
  if (due.length) say(`## Due to be read again by a person\n${due.map((f) => `- ${f.says} (${f.checked ? `last ${f.checked}` : "never opened"})`).join("\n")}\n`);
  const total = watched().size;
  say(`${total} laws: ${total - changed.length - unreached.length - fresh.length} the same, ${changed.length} changed, ${fresh.length} new, ${unreached.length} not reached. ${Object.keys(FACTS).length} facts, ${due.length} due.`);
  if (!save && (changed.length || fresh.length || unreached.length || due.length)) process.exitCode = 1;
}
if (process.argv[1] === import.meta.filename) await main();
