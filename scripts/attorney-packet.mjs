// One PDF for each state, for an attorney to review: the open questions, one full set of papers, then only what differs for
// other families. All made up. node scripts/attorney-packet.mjs [folder]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { block, esc, printer } from "./estate-papers.mjs";
import { clauseOf, flat, made, paperOf, QUESTIONS } from "./attorney-questions.mjs";

const out = process.argv[2] ?? "/tmp/attorney-packets";
mkdirSync(out, { recursive: true });

/** The same clause, whatever number it carries in this paper. */
const same = (text) => text.replace(/\b(Articles?|paragraph) \d+/g, "$1").replace(/\b\d+\.\d+\b/g, "").replace(/\s+/g, " ");
/** A clause with its law beneath it. */
const cited = (b) => (b.is === "together" ? `<div class="together">${b.blocks.map(cited).join("")}</div>` : b.is === "break" ? "" : `${block(b)}${b.law?.length ? `<p class="cite">${esc(b.law.join("; "))}</p>` : ""}`);
const note = (c) => `<li><b>${esc(c.about)}.</b> ${esc(c.says)} ${c.law.length ? `<span class="cite">${esc(c.law.join("; "))}</span>` : ""}</li>`;
const ANSWER = `<div class="answer"><span>☐ Right as it is</span><span>☐ Change it</span><span>☐ It depends</span></div><div class="lines"><i></i><i></i><i></i></div>`;
const CSS = `.cite{font:8.5pt/1.35 "Liberation Sans",Arial,sans-serif;color:#555}p.cite{break-before:avoid;margin:-4pt 0 7pt}.item+p.cite{break-before:avoid;margin-left:30pt}section{break-before:page}section:first-child{break-before:auto}h1{break-after:avoid}h3{font-size:12pt;margin:16pt 0 4pt;break-after:avoid}.q{break-inside:avoid;margin-bottom:12pt}.q h3{margin-top:0}.answer{display:flex;gap:18pt;margin:6pt 0 2pt}.lines i{display:block;height:19pt;border-bottom:1px solid #aaa}.toc{width:100%;border-collapse:collapse}.toc td{padding:3pt 0;border-bottom:1px solid #ddd;vertical-align:top}.toc td:first-child{width:34pt}.where{color:#333;font-size:10.5pt}ul,ol{padding-left:16pt;margin:4pt 0 8pt}li{margin:0 0 5pt}.old{color:#555;font-size:10pt}`;

const FAMILIES = [
  { id: "stage", against: "long", papers: ["trust"], title: "A trust that finishes", about: "The same couple. Nothing locks at the first death, and each share is handed over at 25, 30 and 35. Compared with the trust in Part 2." },
  { id: "before", against: "will", papers: ["will-1", "will-2"], title: "Children from before, with wills", about: "Ellis is Alex's child from another relationship, and gets a quarter of what goes by Alex's will at the first death. Compared with the will in Part 3." },
  { id: "beforeLong", against: "long", papers: ["trust"], title: "Children from before, with a trust that locks a part", about: "The same family with the trust in Part 2." },
  { id: "partners", against: "will", papers: ["will-1", "power-1", "health-1", "release-1"], title: "Two people who aren't married", about: "The same two people, not married, with wills. No trust is written for them." },
  { id: "benefits", against: "will", papers: ["will-1"], title: "Someone on SSI or Medicaid", about: "Ellis, a grown child of both, gets benefits." },
];

const print = await printer();
for (const state of ["FL", "NC"]) {
  const NC = state === "NC";
  const sets = made(state);
  const paper = (set, id) => paperOf(sets, set, id);
  const placed = (set) => (set === "long" ? "Part 2" : set === "will" ? "Part 3" : "Part 4");
  const where = (at) => { const { draft, block: b } = clauseOf(sets, at); return `${placed(at[0])}, ${draft.name}${b.mark ? ` ${b.mark}` : ""}`; };
  const { packet, alex } = sets.long;
  const name = NC ? "North Carolina" : "Florida";
  const missing = Object.entries(sets).filter(([, x]) => x.packet.stops.length || x.packet.asks.some((a) => !a.has));
  if (missing.length) throw new Error(`${state}: not finished for ${missing.map(([k]) => k)}`);

  const asked = QUESTIONS.filter((q) => !q.state || q.state === state).sort((a, b) => a.rank - b.rank);
  const seen = new Set(packet.checks.map((c) => c.about + c.says));
  const fresh = (x) => x.packet.checks.filter((c) => { const k = c.about + c.says; return !seen.has(k) && seen.add(k); });

  const cover = `<section><h1>Kumiren Estate: papers for ${name}</h1><p>For review by an attorney licensed in ${name}. Prepared ${new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}.</p><div class="sign"><span>From (name, phone, email)</span></div>
  <h2>What this is</h2><p>Kumiren Estate is a private app that runs on a family's own computer. It asks questions and fills in estate papers from fixed clauses. The same answers always give the same words: nothing is written afresh for each family. Every page it prints says it is a draft that no attorney has reviewed.</p><p>The clauses were written with AI software and compared with ${packet.statutes} on ${new Date(`${packet.checked}T12:00`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}. AI reviewers have tried to break them. <b>No attorney has seen them.</b> The families in here are made up.</p>
  <h2>What we ask of you</h2><ol><li>Answer the ${asked.length} questions in Part 1. They are what we couldn't settle, the most serious first.</li><li>Mark anything in Parts 2 to 4 that is wrong, missing or risky. Plain words are on purpose. Tell us where they cost something.</li><li>Tell us which papers you would let a family use as a starting point, and which you wouldn't.</li></ol><p>We are asking you to review forms, not to advise or represent any family. Please agree a fixed price and what it covers before you start. If you have only an hour, do Part 1.</p>
  <h2>What is in it</h2><table class="toc"><tr><td>1</td><td><b>Questions</b></td></tr><tr><td>2</td><td><b>A full set for a married couple</b>: ${esc(packet.drafts.filter((d) => d.whose.includes(alex)).map((d) => d.name.replace(/^Alex's /, "").toLowerCase()).join(", "))}</td></tr><tr><td>3</td><td><b>The will on its own</b>, for a couple with no trust</td></tr><tr><td>4</td><td><b>Other families</b>: only the clauses that differ</td></tr><tr><td>5</td><td><b>What the app tells the family</b>, and what it won't write</td></tr></table><p>The law each clause rests on is in small type beneath it. Alex's papers stand for both: Jordan's match unless shown.</p></section>`;
  const part1 = `<section><h1>Part 1. Questions</h1>${asked.map((q, i) => `<div class="q"><h3>${i + 1}. ${esc(q.ask)}</h3><p>${esc(q.why)}</p><p><b>What we do now.</b> ${esc(q.now)}</p>${q.at?.length ? `<p class="where"><b>Where.</b> ${esc(q.at.map(where).join("; "))}</p>` : ""}<p class="cite">${esc(q.law.join("; "))}</p>${ANSWER}</div>`).join("")}
  <div class="q"><h3>Which would you let a family start from?</h3><table class="toc">${["The will", "The living trust that carries on", "The living trust that finishes", "Power of attorney", "Health papers", ...(NC ? [] : ["Who raises the children"]), "Papers for children from before", "Papers for two people who aren't married", "The trust for someone on benefits"].map((x) => `<tr><td></td><td>${x}</td><td>☐ Yes</td><td>☐ With changes</td><td>☐ No</td></tr>`).join("")}</table><div class="sign"><span>Reviewed by</span><span>${name} license number</span><span>Date</span></div></div></section>`;
  const sheet = (d) => `<section>${d.blocks.map(cited).join("")}<h3>How it is signed</h3><ul>${d.signing.map((g) => note({ about: "", says: g.says, law: g.law }).replace("<b>.</b> ", "")).join("")}</ul></section>`;
  const part2 = `<section><h1>Part 2. A full set for a married couple</h1><p>Alex and Jordan Example live in ${name} with two children, Sky, 15, and Kit, 21. Their living trust locks the part of the first to die, then carries on as a trust for each child for life.</p></section>${packet.drafts.filter((d) => d.whose.includes(alex)).map(sheet).join("")}`;
  const part3 = `<section><h1>Part 3. The will on its own</h1><p>The same couple with no trust. Everything goes to each other, then to the children.</p></section>${sheet(paper("will", "will-1"))}`;
  const part4 = `<section><h1>Part 4. Other families</h1><p>Only what differs. A clause that changed only its number isn't shown. Where a clause below replaces another, the one it replaces is not repeated.</p>${FAMILIES.map((f) => {
    const body = f.papers.map((id) => {
      const d = paper(f.id, id);
      const old = new Set(flat(paper(f.against, id)?.blocks ?? paper(f.against, "will-1").blocks).map((b) => same(b.text ?? JSON.stringify(b))));
      const now = new Set(flat(d.blocks).map((b) => same(b.text ?? JSON.stringify(b))));
      const changed = flat(d.blocks).filter((b) => b.is !== "break" && b.is !== "heading" && !old.has(same(b.text ?? JSON.stringify(b))));
      const gone = flat(paper(f.against, id)?.blocks ?? []).filter((b) => b.mark && !now.has(same(b.text))).map((b) => b.mark);
      return changed.length ? `<h3>${esc(d.name)}</h3>${changed.map(cited).join("")}${gone.length ? `<p class="old">These take the place of ${gone.join(", ")} there.</p>` : ""}` : "";
    }).join("");
    if (!body) throw new Error(`${state}: nothing differs for ${f.id}`);
    return `<h2>${esc(f.title)}</h2><p>${esc(f.about)}</p>${body}`;
  }).join("")}</section>`;
  const part5 = `<section><h1>Part 5. What the app tells the family</h1><p>Shown beside the papers and printed with them. Tell us if any of it is wrong.</p><h2>With the full set in Part 2</h2><ul>${packet.checks.map(note).join("")}</ul>${[["will", "With the will on its own"], ...FAMILIES.map((f) => [f.id, f.title])].map(([k, t]) => { const l = fresh(sets[k]); return l.length ? `<h2>${esc(t)}, as well</h2><ul>${l.map(note).join("")}</ul>` : ""; }).join("")}
  <h2>What it won't write</h2><p>It says why, and sends the family to an attorney:</p><ul><li>A will for someone married to a person who isn't in the plan.</li><li>A will that leaves out a child under 18.</li><li>A will for a married couple whose deed may not pass the home to whoever lives longer${NC ? "" : ", or where only one of them owns it"}.</li>${NC ? "" : "<li>A will that leaves a home while its only owner has a child under 18, or that divides things unequally in that case.</li>"}<li>A living trust for two people who aren't married, or for children from before when nothing locks.</li><li>A trust that gives something at the first death, keeps a business going, or limits spending to a list.</li><li>Anything for an estate over the federal estate tax limit.</li></ul></section>`;

  const file = join(out, `Kumiren papers for a ${name} attorney.pdf`);
  await print.pdf(file, cover + part1 + part2 + part3 + part4 + part5, `Kumiren Estate, ${name}`, CSS);
  console.log(`${file}: ${asked.length} questions`);
}
await print.close();
