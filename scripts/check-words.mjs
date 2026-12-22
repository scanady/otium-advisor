// Fails when the words on screen drift from apps/freedom/src/glossary.ts and DESIGN.md (Words): a phrase a glossary entry says is
// never used for a thing ("retirement", "scenario", "success rate"…) written in a string or in JSX text, a button
// that says "OK", "Submit", "Yes" or "No", or a button label in Title Case (buttons are sentence case; only proper
// nouns and the names of places are capitalized).
//
// What is read: every string literal, template text and JSX text in every app's and package's src/**/*.ts(x) that a person could see. Not read:
// tests, glossary.ts itself, comments, import paths, comparisons (`x === "retired"`), identifier-like single words
// ("retired" as an id), and the values of className / id / key / href / type and similar attributes.
//
// A glossary phrase that carries a note in brackets ("markets (for a count of them)") depends on what it is used for,
// so it can't be matched by words alone and is left to review. A phrase that is also an ordinary word (`COMMON`
// below) is checked only where it stands as a label by itself, because it is ordinary in a sentence.
//
// To keep a phrase where it is right, write `// words-ok: <the reason>` (or `{/* words-ok: <reason> */}` in JSX) on
// the same line or the line above. The reason is required.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "./sources.mjs";

// ---------------------------------------------------------------- the phrases

const glossary = readFileSync("apps/freedom/src/glossary.ts", "utf8");
/** [{ phrase, term }] from every `never: [...]` in the glossary. */
const NEVER = [];
for (const m of glossary.matchAll(/^\s{2}(\w+): \{[\s\S]*?\bnever: \[([^\]]*)\]/gm)) {
  for (const s of m[2].matchAll(/"((?:[^"\\]|\\.)*)"/g)) NEVER.push({ phrase: JSON.parse(`"${s[1]}"`), term: m[1] });
}
if (NEVER.length < 50) throw new Error("check-words: could not read the never lists from apps/freedom/src/glossary.ts");

/** Phrases not matched by words at all, and why. */
const IGNORED = new Map([
  ["done", "\"Done\" closes an editor and marks a check-in step; the glossary's concern is a decision marked done, which words can't tell apart"],
  ["the number", "\"the number of futures\" is ordinary prose"],
]);

/**
 * Phrases that are ordinary words in a sentence ("a model", "runs", "review"). They are held to the glossary only
 * where a string, a button or a piece of JSX text is that word by itself ("Skip", "Dismiss", "Delete", "Cancel").
 */
const COMMON = new Set(
  [
    "runs", "paths", "uses", "trials", "buffer", "baseline", "model", "file", "profile", "snapshot", "server", "locally", "offline", "skip", "skipped",
    "ignored", "resolved", "review", "reviews", "refresh", "checkup", "excess", "surplus", "contribution", "expert", "consultant", "commit", "confirm",
    "approve", "adopt", "finalize", "reached", "met", "covered", "defer", "dismiss", "postpone", "snooze", "refer", "escalate", "consult", "outsource",
    "hand off", "put off", "revert", "reset", "cancel", "trash", "erase", "drop", "delete", "essential", "discretionary", "inheritance", "bequest",
    "expense", "fallback", "financed", "afforded", "demo", "test data", "deterministic", "broke", "exhausted", "depletion", "paid for", "uses", "outflows",
    "assurance", "simulation", "base case", "average path", "hidden costs", "default costs", "contingencies", "second best", "closest option",
    "the cloud", "this machine", "on-device", "burn rate", "annual cost", "yearly spending", "annual spending", "estate value", "estate goal",
  ].map((p) => p.toLowerCase()),
);

/**
 * Words that are right inside a name of something else. They are cut out of the text before the phrases are looked for,
 * so "retirement" is still caught anywhere else.
 */
const COMPOUNDS = [
  { re: /\bretirement accounts?\b/gi, why: "the kind of account (401(k), IRA): the account type's own name" },
  { re: /\bfull retirement age\b/gi, why: "Social Security's own term, the one on the statement" },
  { re: /\bmilitary retirement deduction\b/gi, why: "the name of a state tax rule" },
];

const PHRASES = NEVER.filter(({ phrase }) => !/\(/.test(phrase) && !IGNORED.has(phrase.toLowerCase())).map(({ phrase, term }) => {
  const common = COMMON.has(phrase.toLowerCase());
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { phrase, term, common, re: new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, "i") };
});

// ---------------------------------------------------------------- the files

const files = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    // apps/freedom/src/fixtures is made-up data for reviewing the interface (descriptions for developers, household names), not words of the app.
    if (e.isDirectory()) p !== "apps/freedom/src/fixtures" && walk(p);
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|d)\.tsx?$/.test(e.name) && p !== "apps/freedom/src/glossary.ts") files.push(p);
  }
};
SOURCES.forEach(walk);

// ---------------------------------------------------------------- reading TypeScript and JSX

/**
 * Every piece of text in a file, in order: { kind: "string" | "text", value, line, endLine, ctx }, with `ctx` the
 * attribute or property it was given to, "cmp" for a comparison, "import" for a module path. Button elements are
 * reported as { kind: "button", tokens, line }.
 */
function read(src, tsx) {
  const out = [];
  let i = 0;
  const lineOf = (at) => {
    let n = 1;
    for (let k = 0; k < at; k++) if (src.charCodeAt(k) === 10) n++;
    return n;
  };
  // Positions to lines without rescanning from the start every time.
  const starts = [0];
  for (let k = 0; k < src.length; k++) if (src.charCodeAt(k) === 10) starts.push(k + 1);
  const line = (at) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= at) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  void lineOf;
  const buttons = []; // open button-like elements, innermost last
  const emit = (token) => {
    out.push(token);
    // Whatever a button's children say is its label: JSX text and strings in `{…}`, but not its attributes or comparisons.
    if (!token.inAttr && token.ctx !== "cmp" && token.ctx !== "import") for (const b of buttons) b.tokens.push(token);
  };

  const skipString = (q) => {
    const at = i;
    i++;
    let value = "";
    while (i < src.length && src[i] !== q) {
      if (src[i] === "\\") {
        value += src[i + 1] === "n" ? " " : src[i + 1];
        i += 2;
      } else value += src[i++];
    }
    i++;
    return { value, at };
  };

  /** Template literal: its text pieces become strings; `${…}` is code. */
  const template = (ctx) => {
    i++; // `
    let value = "";
    let at = i;
    let pieces = 0;
    const flush = () => {
      if (value.trim()) emit({ kind: "string", value, line: line(at), endLine: line(i), ctx, alone: false });
      value = "";
      pieces++;
    };
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") {
        value += src[i + 1];
        i += 2;
      } else if (src[i] === "$" && src[i + 1] === "{") {
        flush();
        i += 2;
        code(true);
        at = i;
      } else value += src[i++];
    }
    if (pieces === 0 && value.trim()) emit({ kind: "string", value, line: line(at), endLine: line(i), ctx, alone: true });
    else flush();
    i++;
  };

  /** Code up to the closing brace of the `{` that opened it (or the end of the file). */
  function code(inBraces) {
    let depth = 0;
    let prev = ""; // the last significant character, or "a" after a word or number
    let word = "";
    let key = ""; // the identifier before a `:` or `=`, for the context of the next string
    let after = ""; // the operator just before, to spot comparisons and imports
    let lastWord = "";
    while (i < src.length) {
      const c = src[i];
      const two = src.slice(i, i + 2);
      if (two === "//") {
        while (i < src.length && src[i] !== "\n") i++;
        continue;
      }
      if (two === "/*") {
        i = src.indexOf("*/", i + 2);
        i = i < 0 ? src.length : i + 2;
        continue;
      }
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (c === '"' || c === "'") {
        const { value, at } = skipString(c);
        const ctx = /^(===|!==|==|!=)$/.test(after) || lastWord === "case" ? "cmp" : lastWord === "from" || lastWord === "import" ? "import" : key || "value";
        emit({ kind: "string", value, line: line(at), endLine: line(i), ctx, alone: true });
        prev = "a";
        key = "";
        after = "";
        lastWord = "";
        continue;
      }
      if (c === "`") {
        template(key || "value");
        prev = "a";
        key = "";
        after = "";
        continue;
      }
      if (c === "{") {
        depth++;
        prev = c;
        i++;
        continue;
      }
      if (c === "}") {
        if (depth === 0 && inBraces) {
          i++;
          return;
        }
        depth--;
        prev = c;
        i++;
        continue;
      }
      if (c === "/" && /[(,=:[!&|?{};]|^$/.test(prev) && prev !== "a") {
        // a regular expression literal
        i++;
        let inClass = false;
        while (i < src.length && (src[i] !== "/" || inClass) && src[i] !== "\n") {
          if (src[i] === "\\") i++;
          else if (src[i] === "[") inClass = true;
          else if (src[i] === "]") inClass = false;
          i++;
        }
        i++;
        while (/[a-z]/i.test(src[i] ?? "")) i++;
        prev = "a";
        continue;
      }
      if (tsx && c === "<" && /[A-Za-z>]/.test(src[i + 1] ?? "") && (/[(,=?:&|{[!>;}]/.test(prev) || prev === "" || lastWord === "return")) {
        element();
        prev = "a";
        key = "";
        after = "";
        lastWord = "";
        continue;
      }
      if (/[\w$]/.test(c)) {
        let j = i;
        while (j < src.length && /[\w$]/.test(src[j])) j++;
        word = src.slice(i, j);
        i = j;
        // `name:` or `name=`: the word that gives the next string its context.
        let k = i;
        while (/\s/.test(src[k] ?? "")) k++;
        key = src[k] === ":" && src[k + 1] !== ":" ? word : key;
        lastWord = word;
        prev = "a";
        after = "";
        continue;
      }
      // punctuation: remember comparisons
      const op3 = src.slice(i, i + 3);
      if (op3 === "===" || op3 === "!==") {
        after = op3;
        i += 3;
        prev = c;
        continue;
      }
      if (two === "==" || two === "!=") {
        after = two;
        i += 2;
        prev = c;
        continue;
      }
      if (c !== ":" ) key = c === "," || c === "(" || c === "[" ? "" : key;
      prev = c;
      i++;
    }
  }

  /** A JSX element: tag, attributes, children. `i` is at its `<`. */
  function element() {
    i++; // <
    const closing = src[i] === "/";
    if (closing) i++;
    let name = "";
    while (/[\w.:-]/.test(src[i] ?? "")) name += src[i++];
    const attrs = {};
    let selfClosing = false;
    for (;;) {
      while (/\s/.test(src[i] ?? "")) i++;
      if (i >= src.length) return;
      if (src[i] === "/" && src[i + 1] === ">") {
        selfClosing = true;
        i += 2;
        break;
      }
      if (src[i] === ">") {
        i++;
        break;
      }
      if (src[i] === "{") {
        i++;
        code(true);
        continue;
      }
      let attr = "";
      while (/[\w:-]/.test(src[i] ?? "")) attr += src[i++];
      if (!attr) {
        i++;
        continue;
      }
      while (/\s/.test(src[i] ?? "")) i++;
      if (src[i] !== "=") continue;
      i++;
      while (/\s/.test(src[i] ?? "")) i++;
      if (src[i] === '"' || src[i] === "'") {
        const { value, at } = skipString(src[i]);
        attrs[attr] = value;
        emit({ kind: "string", value, line: line(at), endLine: line(i), ctx: attr, alone: true, inAttr: true });
      } else if (src[i] === "{") {
        i++;
        const before = out.length;
        code(true);
        // className={`btn ${x}`} and className={"btn"}: keep the class text for the button test.
        if (attr === "className") attrs[attr] = out.slice(before).map((t) => t.value).join(" ");
      } else if (src[i] === "<") element();
    }
    if (closing || selfClosing) return;
    const isButton = name === "button" || /(^|\s)btn(\s|$|-)/.test(attrs.className ?? "") || attrs.role === "button";
    const record = isButton ? { tokens: [], line: line(i) } : null;
    if (record) buttons.push(record);
    // children
    let afterExpression = false;
    for (;;) {
      let text = "";
      const at = i;
      while (i < src.length && src[i] !== "<" && src[i] !== "{") text += src[i++];
      if (/\p{L}/u.test(text)) emit({ kind: "text", value: text.replace(/\s+/g, " "), line: line(at + text.search(/\S/)), endLine: line(i), ctx: "child", alone: !afterExpression && src[i] !== "{" });
      afterExpression = false;
      if (i >= src.length) break;
      if (src[i] === "{") {
        i++;
        code(true);
        afterExpression = true;
      } else if (src[i + 1] === "/") {
        while (i < src.length && src[i] !== ">") i++;
        i++;
        break;
      } else element();
    }
    if (record) {
      buttons.pop();
      out.push({ kind: "button", tokens: record.tokens, line: record.line });
    }
  }

  code(false);
  return out;
}

// ---------------------------------------------------------------- the rules

/** Attributes and keys whose strings are code, not words. */
const NOT_WORDS = /^(className|class|id|key|htmlFor|for|href|to|type|role|name|d|viewBox|fill|stroke|style|ref|target|rel|src|autoComplete|inputMode|loading|variant|kind|tone|size|mode|side|align|dir|lang|cmp|import|testid|points|transform|xmlns|data-[\w-]+|aria-(live|current|haspopup|controls|labelledby|describedby|expanded|hidden|selected|checked|pressed|orientation|sort|relevant|atomic|busy|invalid|owns|activedescendant|modal))$/;
/** A lone lowercase word or path: an id, a route, a CSS value. Never something a person is meant to read as a sentence. */
const CODE_LIKE = /^[a-z0-9][a-z0-9_.:/#@=+-]*$/;
/** Capitalized words that are names: places in the app, laws, products. A button may carry them. */
const PROPER = new Set(
  ["Overview", "Goals", "Money", "Decide", "Assumptions", "Year", "Explore", "Setup", "Set", "Settings", "Social", "Security", "Medicare", "Medicaid", "Roth", "IRA", "Kumiren", "Excel", "CSV", "PDF", "JSON", "HSA", "RMD", "RMDs", "ACA", "FDIC", "AI", "Questions", "Detail", "More", "Print", "US", "USD", "OK"].map((w) => w.toLowerCase()),
);
const SMALL = /^(a|an|and|as|at|but|by|for|from|in|into|nor|of|on|or|per|the|to|vs|via|with)$/i;
const BAD_BUTTON = /^(ok|okay|submit|yes|no)$/i;

/** True for a label written in Title Case: every word after the first starts with a capital, and not by being a name. */
function titleCase(text) {
  const words = text.replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length < 2 || text === text.toUpperCase()) return false;
  const rest = words.slice(1).filter((w) => !SMALL.test(w) && w !== w.toUpperCase());
  if (!rest.length || !rest.every((w) => /^\p{Lu}/u.test(w))) return false;
  return !rest.every((w) => PROPER.has(w.toLowerCase()));
}

const problems = [];
let checked = 0;
let buttonCount = 0;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  const lines = src.split("\n");
  /** A `words-ok: reason` on the token's lines or the line before. */
  const excused = (from, to) => {
    for (let n = from - 1; n <= to; n++) if (/words-ok:\s*\S/.test(lines[n - 1] ?? "")) return true;
    return false;
  };
  const tokens = read(src, f.endsWith(".tsx"));
  for (const t of tokens) {
    if (t.kind === "button") {
      buttonCount++;
      if (excused(t.line - 1, t.line + 1)) continue;
      for (const part of t.tokens) {
        const label = part.value.trim();
        if (BAD_BUTTON.test(label)) problems.push(`${f}:${part.line}: a button says "${label}": say the action and what it acts on ("Remove Big trips", "Mark as handled")\n    ${lines[part.line - 1].trim()}`);
        else if (!excused(part.line, part.endLine) && titleCase(label)) problems.push(`${f}:${part.line}: button label "${label}" is in Title Case: buttons are sentence case\n    ${lines[part.line - 1].trim()}`);
      }
      continue;
    }
    if (NOT_WORDS.test(t.ctx) || (t.kind === "string" && CODE_LIKE.test(t.value.trim()) && !/\s/.test(t.value.trim()))) continue;
    checked++;
    const whole = t.value.trim();
    let text = whole;
    for (const c of COMPOUNDS) text = text.replace(c.re, " ");
    for (const p of PHRASES) {
      if (!p.re.test(text)) continue;
      // An ordinary word counts only when it is the whole of the text.
      if (p.common && !(t.alone && whole.replace(/[.!?:]$/, "").toLowerCase() === p.phrase.toLowerCase())) continue;
      if (excused(t.line, t.endLine)) continue;
      problems.push(`${f}:${t.line}: "${p.phrase}" is never used for "${GLOSSARY_SAY(p.term)}" (apps/freedom/src/glossary.ts)\n    ${lines[t.line - 1].trim()}`);
    }
  }
}

function GLOSSARY_SAY(term) {
  const m = new RegExp(`^\\s{2}${term}: \\{[\\s\\S]*?\\bsay: "((?:[^"\\\\]|\\\\.)*)"`, "m").exec(glossary);
  return m ? m[1] : term;
}

if (problems.length) {
  console.error(`${problems.length} word${problems.length === 1 ? "" : "s"} off the glossary (fix it, or write \`// words-ok: <reason>\` beside it):\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:words: ${files.length} files, ${checked} strings and texts and ${buttonCount} buttons read against ${PHRASES.length} glossary phrases; no OK/Submit/Yes/No or Title Case button`);
