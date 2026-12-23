// Fails when a change touches a screen and brings no finished design record (docs/design-records/README.md).
//
//   npm run check:design                 against origin/main
//   BASE_REF=<commit> npm run check:design
//
// It can tell that the work was written down, not that it was done well. The pictures and the reviewer's findings are there
// for a person to judge.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const RECORDS = /^docs\/design-records\/\d{4}-\d{2}-\d{2}-[\w-]+\.md$/;
const SCREEN = /^(apps\/[^/]+|packages\/ui)\/(src\/.*\.(tsx|css)|index\.html)$/;
/** A change this small may use the short record. */
export const SMALL = 40;

/** What is missing from a record. `exists` says whether a picture, by its path from the project folder, is there. */
export function missingFrom(text, path, lines, exists) {
  const out = [];
  const section = (name) => { const m = text.match(new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, "m")); return m ? m[1].trim() : ""; };
  const rows = (body) => body.split("\n").filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s:|-]+\|\s*$/.test(l)).slice(1).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
  const small = /^Size: small\s*$/m.test(text);
  if (!small && !/^Size: full\s*$/m.test(text)) out.push('say "Size: full" or "Size: small"');
  if (small && lines > SMALL) out.push(`"Size: small" is for ${SMALL} changed lines or fewer, and this changes ${lines}`);
  if (text.includes("<!--")) out.push("a hidden comment is still in it");
  if (/\b(TODO|TBD|FIXME)\b/.test(text)) out.push("something is still marked TODO");
  if (section("The job").length < 40) out.push('"The job": who is on this screen, and what they came to do');
  const pictures = [...section("Pictures").matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)].map((m) => ({ alt: m[1].toLowerCase(), file: normalize(join(dirname(path), m[2])) }));
  for (const p of pictures) if (!exists(p.file)) out.push(`the picture ${p.file} isn't there`);
  if (small) {
    for (const w of ["before", "after"]) if (!pictures.some((p) => p.alt.includes(w))) out.push(`a picture described as "${w}"`);
  } else {
    const layouts = rows(section("Layouts considered"));
    if (layouts.length < 2 || layouts.some((r) => r.length < 3 || r.some((c) => !c))) out.push('"Layouts considered": at least two, each with what is for and against it');
    if (section("Chosen, and why").length < 40) out.push('"Chosen, and why"');
    const review = rows(section("What the reviewer found"));
    if (review.length < 3 || review.some((r) => r.length < 2 || !/^(fixed|left)\b.{8,}/i.test(r[1]))) out.push('"What the reviewer found": at least three findings, each answered "Fixed: how" or "Left: why"');
    for (const w of ["desktop", "phone", "dark", "empty", "full"]) if (!pictures.some((p) => p.alt.includes(w))) out.push(`a picture described as "${w}"`);
  }
  const seen = section("Seen first");
  if (!/^Shown: \d{4}-\d{2}-\d{2}\b/m.test(seen) || !/^They said: \S.{2,}/m.test(seen)) out.push('"Seen first": the day it was shown ("Shown: 2026-01-31") and what they said ("They said: …")');
  return out;
}

function main() {
  const git = (...a) => execFileSync("git", a, { encoding: "utf8" });
  const base = git("merge-base", process.env.BASE_REF || "origin/main", "HEAD").trim();
  // Uncommitted work counts too, so it can be run before committing.
  const changed = git("diff", "--numstat", "--no-renames", base).trim().split("\n").filter(Boolean).map((l) => { const [a, d, file] = l.split("\t"); return { file, lines: (Number(a) || 0) + (Number(d) || 0) }; });
  for (const file of git("ls-files", "--others", "--exclude-standard").trim().split("\n").filter(Boolean)) changed.push({ file, lines: existsSync(file) ? readFileSync(file, "utf8").split("\n").length : 0 });
  const screens = changed.filter((c) => SCREEN.test(c.file) && !/\.test\.tsx$/.test(c.file));
  const lines = screens.reduce((a, c) => a + c.lines, 0);
  if (lines === 0) return console.log("check:design: no screen changed");
  const records = changed.map((c) => c.file).filter((f) => RECORDS.test(f) && existsSync(f));
  if (records.length === 0) {
    console.error(`check:design: ${screens.length} screen files changed (${lines} lines) and there is no design record.\n  Start from docs/design-records/README.md. Changed: ${screens.slice(0, 5).map((s) => s.file).join(", ")}`);
    process.exit(1);
  }
  const problems = records.map((f) => ({ f, missing: missingFrom(readFileSync(f, "utf8"), f, lines, existsSync) })).filter((r) => r.missing.length);
  for (const { f, missing } of problems) console.error(`check:design: ${f} still needs:\n${missing.map((m) => `  - ${m}`).join("\n")}`);
  if (problems.length) process.exit(1);
  console.log(`check:design: ${screens.length} screen files changed, with ${records.length} finished design record${records.length > 1 ? "s" : ""}`);
}
if (import.meta.main) main();
