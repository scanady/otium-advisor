import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Vite reads `--open false` as "open the page called false", in the household's own browser. Only `npm start` and
// `npm run estate`, which they run to use the apps, may open one.
test("nothing run while developing opens a browser", () => {
  const files = execFileSync("git", ["ls-files", "package.json", "scripts", "docs/*.md", ".github"], { encoding: "utf8" }).trim().split("\n").filter((f) => !f.endsWith("no-browser.test.mjs"));
  for (const f of files) assert.doesNotMatch(readFileSync(f, "utf8"), /--open["',\s]+false/, f);
  const { scripts } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.deepEqual(Object.keys(scripts).filter((k) => /--open/.test(scripts[k])).sort(), ["estate", "start"]);
});
