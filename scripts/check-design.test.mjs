import assert from "node:assert/strict";
import { test } from "node:test";
import { missingFrom } from "./check-design.mjs";

const full = `# A page
Size: full
## The job
Someone sorting out what the family needs, on an ordinary evening.
## Layouts considered
| Layout | For | Against |
|---|---|---|
| A list | Calm | Long |
| A wizard | Guided | Slow to return to |
## Chosen, and why
The list, because everything can be seen at once and nothing moves.
## What the reviewer found
| Found | Answer |
|---|---|
| Too much blue | Fixed: only what matters most is blue |
| Labels wrap | Fixed: shorter labels |
| Empty space below | Left: the lists differ in length |
## Pictures
![Desktop, full](a.webp) ![Phone, dark](b.webp) ![Desktop, empty](c.webp)
## Seen first
Shown: 2026-12-22
They said: much better
`;
const check = (text, lines = 200, exists = () => true) => missingFrom(text, "docs/design-records/2026-12-22-a.md", lines, exists);

test("a finished record passes", () => assert.deepEqual(check(full), []));
test("each part is asked for", () => {
  for (const [from, to, says] of [
    ["| A wizard | Guided | Slow to return to |\n", "", /Layouts/],
    ["| Labels wrap | Fixed: shorter labels |", "| Labels wrap | ok |", /reviewer/],
    ["![Phone, dark](b.webp)", "", /phone/],
    ["They said: much better", "They said:", /Seen first/],
    ["Shown: 2026-12-22", "Shown: soon", /Seen first/],
    ["The list, because", "TODO because", /TODO/],
  ]) assert.match(check(full.replace(from, to)).join("\n"), says);
});
test("a picture that isn't there fails", () => assert.match(check(full, 200, (f) => !f.endsWith("b.webp")).join(), /docs\/design-records\/b\.webp isn't there/));
test("the short record is only for a small change", () => {
  const small = "Size: small\n## The job\nReading the button names on the What if page in one typeface.\n## Pictures\n![Before](a.webp) ![After](b.webp)\n## Seen first\nShown: 2026-12-22\nThey said: fine\n";
  assert.deepEqual(check(small, 12), []);
  assert.match(check(small, 90).join(), /40 changed lines/);
});
