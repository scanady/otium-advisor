// Prints the estate rules for a person to read: docs/estate-rules.md. `--check` fails when the page is behind the rules.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FACTS } from "../packages/engine/src/rules/facts.ts";
import { NUMBERS } from "../packages/engine/src/rules/numbers.ts";
import { everything, TOPICS } from "./estate-advice.mjs";

const FILE = join(import.meta.dirname, "../docs/estate-rules.md");
const STATE = { FL: "Florida", NC: "North Carolina" };
const STANDING = { settled: "Settled", disputed: "**Courts disagree**", silent: "**The law doesn't clearly say**", ours: "Practice or our own view" };
const cell = (x) => x.replace(/[\\|]/g, "\\$&");
const n = Object.fromEntries(Object.keys(FACTS).map((id, i) => [id, i + 1]));
const reviewed = Object.values(FACTS).filter((f) => f.reviewed).length;

const all = everything();
const count = Object.values(all).reduce((a, x) => a + x.length, 0);
const on = (r) => r.rests.map((id) => n[id]).sort((a, b) => a - b).join(", ") || "Our view";
const table = (head, rows) => `| ${head.join(" | ")} |\n|${head.map(() => "---").join("|")}|\n${rows.map((r) => `| ${r.map((c) => cell(String(c))).join(" | ")} |`).join("\n")}`;
const shown = { money: (v) => `$${v.toLocaleString("en-US")}`, percent: (v) => `${+(v * 100).toFixed(2)}%`, years: (v) => `${v} years`, age: (v) => `Age ${v}` };

export const page = () => `# The estate rules

<!-- Printed by \`npm run rules\` from packages/engine/src. Change the advice there, never here. -->

[← Back to the estate playbook](estate-playbook.md)

Everything Kumiren Estate can suggest, and the facts each suggestion rests on. This page is printed by running the app's own advice for made-up households of every shape (Alex, Jordan, Sky and the others), so it can't say something the app doesn't. Why the advice was built this way is in the [playbook](estate-playbook.md).

**${reviewed === 0 ? "No attorney has reviewed any of it." : `An attorney has reviewed ${reviewed} of ${Object.keys(FACTS).length} facts.`}**

- **Rests on** gives the number of each [fact](#the-facts). "Our view" means nothing backs it but common sense and practice.
- Words quoted from a Florida or North Carolina statute are checked against the copy in \`packages/engine/law\`. \`npm run law\` compares those copies with what each state publishes today.

## ${TOPICS.plan}

${table(["Suggestion", "Rests on"], all.plan.map((r) => [r.says, on(r)]))}

**${TOPICS.factors}.** One that is enough on its own, or any two.

${table(["When", "Enough on its own", "Rests on"], all.factors.map((r) => [r.says, r.alone ? "Enough" : "Counts", on(r)]))}

**${TOPICS.kinds}**

${table(["Kind", "What we say", "Rests on"], all.kinds.map((r) => [r.says, r.why, on(r)]))}

## ${TOPICS.placing}

When more than one rule fits, the one that takes the others' place wins. A test tries every kind of thing, owner and state, and fails unless exactly one is left.

${table(["Rule", "Suggests", "Takes the place of", "Rests on"], all.placing.map((r) => [`\`${r.id}\``, r.says, r.over.map((x) => `\`${x}\``).join(", ") || "–", on(r)]))}

## ${TOPICS.roles}

${table(["Job", "What it is", "Do we suggest someone", "Rests on"], all.roles.map((r) => [r.says, r.why, r.picks ? "We do" : "Never: it's theirs to choose", on(r)]))}

## ${TOPICS.terms}

${table(["Term", "Suggested", "Or", "Rests on"], all.terms.map((r) => [r.says, r.pick, r.others.join("; "), on(r)]))}

## What if

What the figures assume. All of it is our view, and none of it comes from a law.

${table(["What", "Assumed"], Object.values(NUMBERS).map((x) => [x.says, shown[x.as](x.value)]))}

## ${TOPICS.after}

${table(["When", "Step", "By", "Rests on"], all.after.map((r) => [r.stage, r.says, r.due.join("; ") || "–", on(r)]))}

## ${TOPICS.ill}

${table(["When", "Step", "Rests on"], all.ill.map((r) => [r.stage, r.says, on(r)]))}

## ${TOPICS.yearly}

${table(["When", "Step", "Rests on"], all.yearly.map((r) => [r.stage, r.says, on(r)]))}

## ${TOPICS.trials}

${table(["Kind", "What", "Again after", "Rests on"], all.trials.map((r) => [r.stage, r.says, `${r.every} months`, on(r)]))}

## ${TOPICS.asks}

${table(["Question", "Rests on"], all.asks.map((r) => [r.says, on(r)]))}

## The facts

${table(["", "Fact", "Standing", "Source", "Last read"], Object.entries(FACTS).map(([id, f]) => [n[id], f.says, `${STANDING[f.standing]}${f.state ? `, ${STATE[f.state]}` : ""}`, f.sources.map((x) => `[${x.source.cite}${x.at ?? ""}](${x.source.url})`).join("; ") || "–", f.standing === "ours" ? "–" : (f.checked ?? "**Not opened yet**")]))}
`;

if (process.argv[1] === import.meta.filename) {
  if (process.argv.includes("--check")) {
    if (!existsSync(FILE) || readFileSync(FILE, "utf8") !== page()) { console.error("check:rules: docs/estate-rules.md is behind the rules. Run npm run rules."); process.exit(1); }
    console.log(`check:rules: ${count} suggestions on ${Object.keys(FACTS).length} facts, and the page that shows them is up to date`);
  } else writeFileSync(FILE, page());
}
