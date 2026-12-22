// Fails when a source file turns numbers or dates into text on its own instead of through packages/engine/src/format.ts,
// so a typed or checkable figure stays exact ($1,234,567.89, or $950,000 when it's whole dollars: money), a figure the model works out reads $3.02M or
// $256,500 (estimate), every rate 3.99%, and every date a word (Mar 4, 2026).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "./sources.mjs";

const RULES = [
  { re: /Intl\.NumberFormat/, why: "use money / estimate / rate / percent / count from format.ts" },
  { re: /toLocaleString\(\s*"en-US"\s*,\s*\{/, why: "use money / estimate / rate / percent from format.ts" },
  { re: /\bmoney(Short|Round|Compact|Approx)\b/, why: "removed: money is exact (cents unless whole dollars), estimate is a projection (no cents); there is no third form" },
  { re: /\*\s*100\)?\s*\}\s*%/, why: "a hand-made percentage: use rate (two decimals) or percent (whole)" },
  { re: /\.toFixed\(/, why: "use rate / money / estimate / csvNumber from format.ts" },
  { re: /toLocale(Date|Time)String|Intl\.DateTimeFormat/, why: "dates and times go through format.ts: dateShort, dateLong, dateMonth, dateMonthLong, whenWritten" },
];

/** Files allowed to break a rule, and why. */
const ALLOW = {
  "packages/engine/src/format.ts": "the formatters themselves",
  "apps/freedom/src/components/fields.tsx": "Intl for the digits shown inside an input while it isn't focused",
  "apps/freedom/src/components/BalanceChart.tsx": "toFixed for SVG path coordinates, not text",
  "packages/ui/src/Ring.tsx": "toFixed for SVG path coordinates, not text",
};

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
  if (ALLOW[f]) continue;
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      // Percentages for CSS sizes and positions are layout, not text.
      if (/style=|\b(width|height|left|top)\s*:/.test(line) || line.includes("CSS")) return;
      for (const r of RULES) if (r.re.test(line)) problems.push(`${f}:${i + 1}: ${r.why}\n    ${line.trim()}`);
    });
}

if (problems.length) {
  console.error(`${problems.length} number${problems.length === 1 ? "" : "s"} formatted outside packages/engine/src/format.ts:\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:format: ${files.length} files, every number goes through packages/engine/src/format.ts`);
