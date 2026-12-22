// Fails when the app asks "Are you sure?" with the browser's confirm dialog. Removing something happens at once and
// offers Undo (DESIGN.md, Undo, not confirm): `update(fn, { undo: "Removed Big trips" })`. A function a file declares
// for itself and happens to call `confirm` is not the dialog and is left alone.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "./sources.mjs";

const files = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p);
  }
};
SOURCES.forEach(walk);

const problems = [];
for (const f of files) {
  const src = readFileSync(f, "utf8");
  // Code only: no comments, no text inside strings.
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .split("\n")
    .map((l) => l.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""').replace(/\/\/.*$/, ""));
  const own = /\b(?:const|let|var|function)\s+confirm\b|[{,]\s*confirm\s*[,}=:]/.test(code.join("\n"));
  code.forEach((l, i) => {
    const dialog = /\b(?:window|globalThis|self)\.confirm\s*\(/.test(l) || (!own && /(^|[^.\w$])confirm\s*\(/.test(l));
    if (dialog) problems.push(`${f}:${i + 1}: the browser's confirm dialog: remove at once and offer Undo (update(fn, { undo: "Removed …" }))\n    ${src.split("\n")[i].trim()}`);
  });
}

if (problems.length) {
  console.error(`${problems.length} confirm dialog${problems.length === 1 ? "" : "s"}:\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:confirm: ${files.length} files, no confirm dialog (removing offers Undo)`);
