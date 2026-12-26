// Prints the estate rules for a person to read: docs/estate-rules.md. `--check` fails when the page is behind the rules.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FACTS } from "../packages/engine/src/rules/facts.ts";
import { PLACING } from "../packages/engine/src/rules/placing.ts";

const FILE = join(import.meta.dirname, "../docs/estate-rules.md");
const STATE = { FL: "Florida", NC: "North Carolina" };
const STANDING = { settled: "Settled", disputed: "**Courts disagree**", silent: "**The law doesn't clearly say**", ours: "Practice or our own view" };
const cell = (x) => x.replace(/[\\|]/g, "\\$&");
const n = Object.fromEntries(Object.keys(FACTS).map((id, i) => [id, i + 1]));
const reviewed = Object.values(FACTS).filter((f) => f.reviewed).length;

export const page = () => `# The estate rules

<!-- Printed by \`npm run rules\` from packages/engine/src/rules. Change the rules there, never here. -->

[← Back to the estate playbook](estate-playbook.md)

What Kumiren Estate suggests, and the facts each suggestion rests on, as records the app itself runs on. The pages, the to-do list, the attorney's questions and the drafted papers all read the same records. **${reviewed === 0 ? "No attorney has reviewed any of them." : `An attorney has reviewed ${reviewed} of ${Object.keys(FACTS).length} facts.`}** So far this covers one topic, what goes in a trust. The rest is still in the [playbook](estate-playbook.md).

- When more than one rule fits, the one that takes the others' place wins. A test tries every kind of thing, owner and state, and fails unless exactly one is left.
- Words quoted from a statute are checked against the copy in \`packages/engine/law\`. \`npm run law\` compares those copies with what Florida and North Carolina publish today.

## What goes in a trust

| Rule | Suggests | Takes the place of | Rests on |
|---|---|---|---|
${PLACING.map((r) => `| \`${r.id}\` | ${cell(r.says)} | ${(r.over ?? []).map((x) => `\`${x}\``).join(", ") || "–"} | ${r.rests.map((id) => n[id]).join(", ") || "–"} |`).join("\n")}

## The facts

| | Fact | Standing | Source | Last read |
|---|---|---|---|---|
${Object.entries(FACTS).map(([id, f]) => `| ${n[id]} | ${cell(f.says)} | ${STANDING[f.standing]}${f.state ? `, ${STATE[f.state]}` : ""} | ${f.sources.map((x) => `[${cell(x.source.cite)}${x.at ?? ""}](${x.source.url})`).join("; ") || "–"} | ${f.checked} |`).join("\n")}
`;

if (process.argv[1] === import.meta.filename) {
  if (process.argv.includes("--check")) {
    if (!existsSync(FILE) || readFileSync(FILE, "utf8") !== page()) { console.error("check:rules: docs/estate-rules.md is behind the rules. Run npm run rules."); process.exit(1); }
    console.log(`check:rules: ${PLACING.length} rules on ${Object.keys(FACTS).length} facts, and the page that shows them is up to date`);
  } else writeFileSync(FILE, page());
}
