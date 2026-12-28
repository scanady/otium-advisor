// Prints a full set of drafts for a made-up couple, to read as paper: node scripts/estate-drafts.mjs [folder]
// --trust: with the simple living trust. --long: with the one that carries on, and a part locked. --nc: in North Carolina.
// --partners: not married. --before: with a child of Alex's from before. --benefits: with a grown child on benefits.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { block, esc, madeUp, printer } from "./estate-papers.mjs";

const has = (flag) => process.argv.includes(flag);
const out = process.argv.slice(2).find((x) => !x.startsWith("--")) ?? "/tmp/estate-drafts";
mkdirSync(out, { recursive: true });
const { packet, alex } = madeUp({ NC: has("--nc"), long: has("--long"), trust: has("--trust"), partners: has("--partners"), before: has("--before"), benefits: has("--benefits") });
const missing = packet.asks.filter((a) => !a.has).map((a) => a.label);
writeFileSync(join(out, "packet.json"), JSON.stringify(packet, null, 1));

const memo = () => {
  const rows = packet.drafts.filter((d) => d.whose[0] === alex).flatMap((d) => d.blocks.flatMap((b) => (b.is === "together" ? b.blocks : [b])).filter((b) => b.law?.length).map((b) => `<tr><td>${esc(d.name)}</td><td>${b.mark ?? ""}</td><td>${esc((b.text ?? "").slice(0, 90))}…</td><td>${b.law.join("; ")}</td></tr>`));
  return `<section class="memo"><h1>For whoever reviews these drafts</h1><p>Written for a made-up couple. Clauses read against ${packet.statutes} on ${packet.checked}. <b>No attorney has reviewed them.</b></p><h2>Look at these first</h2><ul>${packet.checks.map((c) => `<li><b>${esc(c.about)}.</b> ${esc(c.says)} <small>${c.law.join("; ")}</small></li>`).join("")}</ul>${packet.stops.length ? `<h2>Not drafted</h2><ul>${packet.stops.map((s) => `<li><b>${esc(s.papers)}.</b> ${esc(s.why)} ${esc(s.instead)}</li>`).join("")}</ul>` : ""}<h2>Still blank</h2><p>${missing.length ? esc(missing.join("; ")) : "Nothing we needed. Initials, dates, signatures and a Social Security number are still written in by hand."}</p><h2>How each paper is signed</h2>${packet.drafts.filter((d) => d.whose[0] === alex).map((d) => `<p><b>${esc(d.name)}</b></p><ol>${d.signing.map((x) => `<li>${esc(x.says)} <small>${x.law.join("; ")}</small></li>`).join("")}</ol>`).join("")}<h2>What each clause rests on</h2><table><tr><th>Paper</th><th>Clause</th><th>Starts</th><th>Law</th></tr>${rows.join("")}</table></section>`;
};
const print = await printer();
await print.pdf(join(out, "0-review-notes.pdf"), memo(), "Review notes");
for (const [i, d] of packet.drafts.filter((d) => d.whose.includes(alex)).entries()) await print.pdf(join(out, `${i + 1}-${d.id.replace(/-?person-1/, "")}.pdf`), `<section>${d.blocks.map((b) => block(b)).join("")}</section>`, esc(d.foot ?? d.name));
await print.close();
console.log(`${packet.drafts.length} drafts, ${packet.stops.length} not drafted, ${missing.length} blanks, in ${out}`);
