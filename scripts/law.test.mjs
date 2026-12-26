import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FACTS } from "../packages/engine/src/rules/facts.ts";
import { everything } from "./estate-advice.mjs";
import { LAW, textOf, watched } from "./check-law.mjs";

const copy = (name) => { const file = join(LAW, `${name}.txt`); return existsSync(file) ? readFileSync(file, "utf8") : null; };

test("every law the advice and the papers cite has a copy to compare, and no copy is left over", () => {
  assert.deepEqual(readdirSync(LAW).map((f) => f.replace(/\.txt$/, "")).sort(), [...watched().keys()].sort());
});

test("words quoted from a law are in it", () => {
  const flat = (x) => x.replace(/\s+/g, " ").toLowerCase();
  for (const f of Object.values(FACTS)) for (const { source, words } of f.sources) {
    if (source.copy) assert.ok(words, `${source.cite} is cited without the words it is cited for`);
    if (source.copy && words) assert.ok(flat(copy(source.copy)).includes(flat(words)), `${source.cite} doesn't say “${words}”`);
  }
});

test("a page that has lost its law is not read as one", () => {
  assert.equal(textOf("<html><body>Service unavailable. Please try again later, or contact the webmaster of this site for help with the page.</body></html>", "nc-41-65"), null);
  assert.equal(textOf(`<div class="Section">${"A menu, and no statute. ".repeat(10)}</div>`, "fl-689.15"), null);
  assert.match(textOf(`<div class="Section">689.15 Estates.—${"Words of the law. ".repeat(10)}</div>Copyright &copy; 1995-2026 Someone`, "fl-689.15"), /law\.$/);
});

test("every fact is used, and every suggestion rests on facts that exist", () => {
  const used = new Set(Object.values(everything()).flatMap((all) => all.flatMap((r) => r.rests)));
  assert.deepEqual([...used].filter((id) => !(id in FACTS)), []);
  assert.deepEqual(Object.keys(FACTS).filter((id) => !used.has(id)), []);
});

test("nothing resting on a law that isn't settled is said as if it were", () => {
  for (const [id, f] of Object.entries(FACTS)) {
    if (f.standing === "disputed") assert.match(f.says, /disagree/, id);
    if (f.standing === "silent") assert.match(f.says, /found nothing/, id);
    if (f.standing === "settled") assert.ok(f.sources.length, `${id} is called settled with no source`);
    if (f.standing === "ours") assert.equal(f.sources.length, 0, id);
  }
});
