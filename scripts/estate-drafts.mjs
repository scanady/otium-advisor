// Prints a full set of drafts for a made-up couple, to read as paper: node scripts/estate-drafts.mjs [folder]
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { normalizeEstate } from "../packages/engine/src/estate.ts";
import { draftsFor } from "../packages/engine/src/papers/states.ts";
import { splitPlan } from "../packages/engine/src/household.ts";
import { normalizePlan } from "../packages/engine/src/plan.ts";
import { HOUSEHOLDS } from "./estate-households.mjs";

// --trust: the same couple with the simple living trust. --long: with the one that carries on, and a part locked. --nc: in North Carolina.
// --partners: not married. --before: with a child of Alex's from before. --benefits: with a grown child on benefits.
const long = process.argv.includes("--long");
const withTrust = long || process.argv.includes("--trust");
const has = (flag) => process.argv.includes(flag);
const out = process.argv.slice(2).find((x) => !x.startsWith("--")) ?? "/tmp/estate-drafts";
mkdirSync(out, { recursive: true });
const year = new Date().getFullYear();
const couple = HOUSEHOLDS.find((h) => h.id === "couple");
const { household } = splitPlan(JSON.parse(JSON.stringify(normalizePlan(couple.plan))));
const NC = process.argv.includes("--nc");
household.state = NC ? "NC" : "FL";
const estate = normalizeEstate({ ...couple.estate, plan: { aim: long ? "last" : withTrust ? "start" : "finish", design: long ? "long" : withTrust ? "stage" : "will", terms: withTrust && !long ? { first: "all" } : {}, blended: has("--before"), roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" } }, married: !has("--partners"), relatives: [...couple.estate.relatives.map((r) => ({ ...r, ...(r.relation === "child" && { childOf: "both" }) })), ...(has("--before") || has("--benefits") ? [{ id: "e", name: "Ellis", relation: "child", birthYear: year - 30, parent: null, childOf: has("--before") ? couple.plan.people[0].id : "both", benefits: has("--benefits") }] : []), { id: "o", name: "Morgan", relation: "other", birthYear: year - 51, parent: null, benefits: false }, ...(long ? [{ id: "v", name: "Dana", relation: "other", birthYear: year - 46, parent: null, benefits: false }] : [])] }, household);
const [alex, jordan] = household.people.map((p) => p.id);
const at = NC ? "1200 Example Ridge Road, Raleigh, NC 27601" : "1200 Example Bay Drive, Tampa, FL 33600";
const facts = {
  county: NC ? "Wake" : "Hillsborough",
  survivorDeed: true,
  single: has("--partners") ? true : null,
  early: has("--before") ? 25 : null,
  company: "",
  watch: null,
  fixer: long ? "v" : null,
  of: {
    [alex]: { fullName: "Alex Rowan Example", born: "1976-03-14", address: at, phone: "(813) 555-0110" },
    [jordan]: { fullName: "Jordan Lee Example", born: "1978-08-02", address: at, phone: "(813) 555-0111" },
    x: { fullName: "Sky Marie Example", born: `${year - 15}-05-09` },
    y: { fullName: "Kit Rowan Example", born: `${year - 21}-02-20` },
    d: { fullName: "Robin Dale Example", address: "88 Sample Lane, Orlando, FL 32800", phone: "(407) 555-0102" },
    e: { fullName: "Ellis Grey Example", born: `${year - 30}-04-02` },
    v: { fullName: "Dana Quill Example", address: "27 Placeholder Avenue, Tampa, FL 33602" },
    o: { fullName: "Morgan Ellis Reyes", address: "14 Placeholder Street, Tampa, FL 33601", phone: "(813) 555-0101" },
  },
};
const packet = draftsFor(household, estate, facts, new Date());
const missing = packet.asks.filter((a) => !a.has).map((a) => a.label);
writeFileSync(join(out, "packet.json"), JSON.stringify(packet, null, 1));

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>").replace(/\[\[([^\]]+)\]\]/g, '<span class="blank">$1</span>');
const law = (l) => (l?.length ? ` <sup title="${l.join("; ")}">${l.map((x) => { let i = notes.indexOf(x); if (i < 0) i = notes.push(x) - 1; return i + 1; }).join(",")}</sup>` : "");
let notes = [];
const block = (b, cite) => {
  const c = cite ? law(b.law) : "";
  if (b.is === "heading") return `<h2>${esc(b.text)}</h2>`;
  if (b.is === "act") return `<p><b>${esc(b.text)}</b></p>`;
  if (b.is === "words") return `<p class="words"><small>${esc(b.as)}</small><br>${esc(b.text)}</p>`;
  if (b.is === "text") return `<p>${esc(b.text)}${c}</p>`;
  if (b.is === "item") return `<div class="item"><span>${b.mark}</span><p>${esc(b.text)}${c}</p></div>`;
  if (b.is === "initial") return `<div class="initial"><span></span><p>${esc(b.text)}${c}</p></div>`;
  if (b.is === "choice") return `<div class="choice"><i>Yes</i><span></span><i>No</i><span></span><p>${esc(b.text)}${c}</p></div>`;
  if (b.is === "together") return `<div class="together">${b.blocks.map((x) => block(x, cite)).join("")}</div>`;
  if (b.is === "recording") return `<div class="recording"><p>Prepared by: ${esc(b.prepared)}</p><div>Space for ${b.keeper ?? "the county clerk"}</div></div>`;
  if (b.is === "fields") return `<dl>${b.rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  if (b.is === "sign") return `<div class="sign">${b.lines.map((l) => `<span>${esc(l)}</span>`).join("")}</div>`;
  return `<div class="break"></div>`;
};
const CSS = `.together{break-inside:avoid}.choice{display:grid;grid-template-columns:auto 40pt auto 40pt 1fr;gap:5pt;align-items:baseline;margin:9pt 0;break-inside:avoid}.choice p{margin:0 0 0 6pt}.choice i{font-style:normal;font-size:9.5pt}.choice span{border-bottom:1px solid #111;height:14pt}.recording{display:grid;grid-template-columns:1fr 3in;gap:12pt;margin-bottom:12pt;font-size:9.5pt}.recording div{height:3in;border:1px dashed #999;color:#777;padding:4pt;box-sizing:border-box}body{font:11.5pt/1.5 "Liberation Serif","Times New Roman",serif;color:#111;margin:0}h1{font-size:19pt;margin:0 0 6pt}h2{font-size:12.5pt;margin:16pt 0 5pt;break-after:avoid}section>h2:first-of-type{break-before:avoid;font-size:16pt;text-align:left;margin-top:0}p{margin:0 0 7pt;white-space:pre-wrap}.item,.initial{display:grid;grid-template-columns:30pt 1fr;gap:4pt;margin-bottom:6pt}.item p,.initial p{margin:0}.initial{grid-template-columns:62pt 1fr;gap:10pt;break-inside:avoid;margin:9pt 0;min-height:30pt}.initial>span{border-bottom:1px solid #111;height:16pt}.initial>span::after{content:"Initials";position:relative;top:17pt;font-size:7.5pt;color:#555}dl{margin:4pt 0 9pt}dl div{display:grid;grid-template-columns:150pt 1fr;gap:8pt;margin-bottom:2pt}dt{color:#444}dd{margin:0;font-weight:600}.sign{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:22pt;margin:30pt 0 8pt;break-inside:avoid}.sign span{border-top:1px solid #111;padding-top:2pt;font-size:8.5pt;color:#444}.break,section{break-after:page}.blank{border-bottom:1px solid #111;background:#fff3c4;padding:0 4pt;font-size:9.5pt}sup{color:#1f45c4;font-size:7pt}.memo{font-family:"Liberation Sans",Arial,sans-serif;font-size:10.5pt}.memo li{margin-bottom:6pt}.memo table{border-collapse:collapse;width:100%;font-size:9pt}.memo td,.memo th{border-bottom:1px solid #ccc;text-align:left;padding:3pt 6pt 3pt 0;vertical-align:top}small{color:#555}`;
const memo = () => {
  const rows = packet.drafts.filter((d) => d.whose[0] === alex).flatMap((d) => d.blocks.flatMap((b) => (b.is === "together" ? b.blocks : [b])).filter((b) => b.law?.length).map((b) => `<tr><td>${esc(d.name)}</td><td>${b.mark ?? ""}</td><td>${esc((b.text ?? "").slice(0, 90))}…</td><td>${b.law.join("; ")}</td></tr>`));
  return `<section class="memo"><h1>For whoever reviews these drafts</h1><p>Written for a made-up couple. Clauses read against ${packet.statutes} on ${packet.checked}. <b>No attorney has reviewed them.</b></p><h2>Look at these first</h2><ul>${packet.checks.map((c) => `<li><b>${esc(c.about)}.</b> ${esc(c.says)} <small>${c.law.join("; ")}</small></li>`).join("")}</ul>${packet.stops.length ? `<h2>Not drafted</h2><ul>${packet.stops.map((s) => `<li><b>${esc(s.papers)}.</b> ${esc(s.why)} ${esc(s.instead)}</li>`).join("")}</ul>` : ""}<h2>Still blank</h2><p>${missing.length ? esc(missing.join("; ")) : "Nothing we needed. Initials, dates, signatures and a Social Security number are still written in by hand."}</p><h2>How each paper is signed</h2>${packet.drafts.filter((d) => d.whose[0] === alex).map((d) => `<p><b>${esc(d.name)}</b></p><ol>${d.signing.map((x) => `<li>${esc(x.says)} <small>${x.law.join("; ")}</small></li>`).join("")}</ol>`).join("")}<h2>What each clause rests on</h2><table><tr><th>Paper</th><th>Clause</th><th>Starts</th><th>Law</th></tr>${rows.join("")}</table></section>`;
};
const page = (body) => `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${body}`;
const chrome = process.env.CHROME_PATH ?? ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox"] });
const pdf = async (file, body, foot) => {
  const p = await browser.newPage();
  await p.setContent(page(body));
  await p.pdf({ path: join(out, file), format: "letter", margin: { top: "1.1in", bottom: "0.9in", left: "1in", right: "1in" }, displayHeaderFooter: true, headerTemplate: `<div style="font-size:8px;width:100%;padding:0 1in;color:#a33">DRAFT FOR REVIEW · NOT FOR SIGNING · MADE-UP PEOPLE</div>`, footerTemplate: `<div style="font-size:8px;width:100%;padding:0 1in;color:#555;display:flex;gap:16px"><span>${foot}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>` });
  await p.close();
};
await pdf("0-review-notes.pdf", memo(), "Review notes");
for (const [i, d] of packet.drafts.filter((d) => d.whose.includes(alex)).entries()) await pdf(`${i + 1}-${d.id.replace(/-?person-1/, "")}.pdf`, `<section>${d.blocks.map((b) => block(b)).join("")}</section>`, esc(d.foot ?? d.name));
await browser.close();
console.log(`${packet.drafts.length} drafts, ${packet.stops.length} not drafted, ${missing.length} blanks, in ${out}`);
