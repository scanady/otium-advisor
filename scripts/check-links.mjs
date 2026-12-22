// Fails when a <button> exists only to change the address: `<button onClick={() => go("decide")}>`. Somewhere to go is
// a link (`<a href="#/decide">`), so it opens in a new tab, can be copied, shows where it goes and is announced as a
// link; a button is for an action (DESIGN.md, Addresses and titles; design checks B5).
//
// A handler that does something besides navigate (saves, closes a menu, then goes) is an action and passes. To keep a
// navigating button, write `// links-ok: <the reason>` (or `{/* links-ok: <reason> */}`) on a line of the tag or the line above.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "./sources.mjs";

const files = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) files.push(p);
  }
};
SOURCES.forEach(walk);

/** The text of the `{…}` that starts at `from` (a `{`), and where it ends. */
function braces(src, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return { body: src.slice(from + 1, i), end: i };
  }
  return { body: src.slice(from + 1), end: src.length };
}

/** True when the handler's whole job is to change the address. */
const onlyNavigates = (handler) => {
  let h = handler.trim().replace(/^\(\s*[\w, ]*\)\s*=>\s*/, "").trim();
  h = h.replace(/^\{([\s\S]*)\}$/, "$1").trim().replace(/;$/, "").trim();
  return /^(?:go|navigate|openPage|goTo)\s*\([^;]*\)$/.test(h) || /^(?:window\.)?location\.(?:hash|href)\s*=[^;]*$/.test(h) || /^(?:window\.)?location\.assign\([^;]*\)$/.test(h);
};

const problems = [];
let buttons = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const lines = src.split("\n");
  const lineOf = (at) => src.slice(0, at).split("\n").length;
  for (const m of src.matchAll(/<button\b/g)) {
    buttons++;
    // The tag runs to the first `>` outside braces and strings.
    let i = m.index + 7;
    let end = -1;
    while (i < src.length) {
      const c = src[i];
      if (c === "{") i = braces(src, i).end;
      else if (c === '"' || c === "'") i = src.indexOf(c, i + 1);
      else if (c === ">") {
        end = i;
        break;
      }
      if (i < 0) break;
      i++;
    }
    if (end < 0) continue;
    const tag = src.slice(m.index, end);
    const at = tag.search(/\bonClick=\{/);
    if (at < 0) continue;
    const handler = braces(tag, at + "onClick=".length).body;
    if (!onlyNavigates(handler)) continue;
    const first = lineOf(m.index);
    const last = lineOf(end);
    let excused = false;
    for (let n = first - 1; n <= last; n++) if (/links-ok:\s*\S/.test(lines[n - 1] ?? "")) excused = true;
    if (!excused) problems.push(`${f}:${first}: a button that only goes somewhere: make it a link (<a href="#/…">), or write \`links-ok: <reason>\`\n    ${lines[first - 1].trim()}`);
  }
}

if (problems.length) {
  console.error(`${problems.length} navigating button${problems.length === 1 ? "" : "s"}:\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:links: ${files.length} files, ${buttons} buttons, none only changes the address`);
