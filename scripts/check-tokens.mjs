// Fails when component CSS types a design value by hand instead of using a token from the :root blocks in
// packages/ui/src/theme.css (DESIGN.md, Type, numbers and shape): a font-size, line-height, letter-spacing or border-radius
// is always var(--text-…), var(--lh-…), var(--track-…) or var(--radius-…) (or 0, or a keyword), and a colour is
// always var(--…) (or transparent, currentColor, inherit). The :root blocks are where the values are defined, so
// they are not checked. A value inside url(…) (an inline SVG) is data, not CSS, and is skipped. The same two
// rules hold for an inline style in a .tsx file (fontSize: 14, fill: "#fff").
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SOURCES } from "./sources.mjs";

const SHAPE = /^(font-size|line-height|letter-spacing|border-(?:(?:top|bottom)-(?:left|right)|(?:start|end)-(?:start|end))-radius|border-radius)$/;
const COLOUR_PROPS = /^(--[\w-]+|color|background(-[\w-]+)?|border(-[\w-]+)?|outline(-[\w-]+)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|-webkit-text-fill-color|text-decoration(-color)?|column-rule(-color)?|filter|drop-shadow)$/;
const KEYWORDS = /^(inherit|initial|unset|revert|revert-layer|normal|none|0)$/;
const NAMED = "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" ");
const COLOUR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const HEX = /#[0-9a-f]{3,8}\b/i;
const NAMED_RE = new RegExp(`(?<![\\w-])(?:${NAMED.join("|")})(?![\\w-])`, "i");

const files = [];
const sources = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".css")) files.push(p);
    else if (/\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name)) sources.push(p);
  }
};
SOURCES.forEach(walk);

/** Blank out comments, keeping every newline so offsets still give the right line. */
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

/** Every declaration outside a :root block: { prop, value, line }. */
function declarations(css) {
  const out = [];
  const stack = [];
  let start = 0;
  let paren = 0;
  let quote = null;
  const lineAt = (i) => css.slice(0, i).split("\n").length;
  const inTokens = () => stack.some((s) => /^\s*:root\b/.test(s));
  const declaration = (end) => {
    const text = css.slice(start, end);
    const at = text.indexOf(":");
    if (at > 0 && !inTokens() && !/^\s*@/.test(text)) {
      const prop = text.slice(0, at).trim().toLowerCase();
      if (/^[-\w]+$/.test(prop)) out.push({ prop, value: text.slice(at + 1).trim(), line: lineAt(start + text.search(/\S/)) });
    }
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") paren++;
    else if (c === ")") paren--;
    else if (paren === 0) {
      if (c === "{") {
        stack.push(css.slice(start, i));
        start = i + 1;
      } else if (c === "}") {
        if (css.slice(start, i).trim()) declaration(i);
        stack.pop();
        start = i + 1;
      } else if (c === ";") {
        declaration(i);
        start = i + 1;
      }
    }
  }
  return out;
}

/** The value with every var(…) and url(…) taken out, which is what is left to judge. */
function bare(value) {
  let out = "";
  for (let i = 0; i < value.length; ) {
    const m = /^(var|url)\(/i.exec(value.slice(i));
    if (!m) {
      out += value[i++];
      continue;
    }
    let depth = 0;
    let j = i + m[1].length;
    let quote = null;
    for (; j < value.length; j++) {
      const c = value[j];
      if (quote) {
        if (c === "\\") j++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === "'") quote = c;
      else if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    out += " ";
    i = j + 1;
  }
  return out;
}

const problems = [];
for (const f of files) {
  const raw = readFileSync(f, "utf8");
  const rawLines = raw.split("\n");
  const css = withoutComments(raw);
  for (const { prop, value, line } of declarations(css)) {
    // No scrolling inside a view: a box that scrolls on its own needs `/* scroll-ok: why */` on its line or the one above.
    if (/^overflow(-y)?$/.test(prop) && /\b(auto|scroll)\b/.test(value) && !/scroll-ok:/.test(`${rawLines[line - 2] ?? ""}${rawLines[line - 1]}`)) {
      problems.push(`${f}:${line}: a box that scrolls inside the view: let the page scroll instead, or mark it /* scroll-ok: why */\n    ${prop}: ${value}`);
    }
    // Words and amounts start at the left (DESIGN.md, Left, always). A real table's figures may line up at the right: `/* right-ok: why */`.
    if (((prop === "text-align" && /^(right|end)\b/.test(value)) || (prop === "justify-items" && /^(right|end|flex-end)\b/.test(value))) && !/right-ok:/.test(`${rawLines[line - 2] ?? ""}${rawLines[line - 1]}`)) {
      problems.push(`${f}:${line}: text pushed to the right: start it at the left beside what it belongs to, or mark it /* right-ok: why */\n    ${prop}: ${value}`);
    }
    const rest = bare(value).replace(/!important/i, "").trim();
    const flag = (why) => problems.push(`${f}:${line}: ${why}\n    ${prop}: ${value}`);
    if (SHAPE.test(prop)) {
      if (KEYWORDS.test(rest) || rest === "") continue;
      const usesVar = /\bvar\(/.test(value);
      const bad = [...rest.matchAll(/(?<![\w.-])-?(\d*\.?\d+)([a-z%]*)(?![\w.-])/gi)].filter(([, n, unit]) => parseFloat(n) !== 0 && (unit || prop === "line-height" || !usesVar || !/calc\(/.test(value)));
      if (bad.length) flag(`a literal ${prop}: use ${prop === "font-size" ? "var(--text-…)" : prop === "line-height" ? "var(--lh-…)" : prop === "letter-spacing" ? "var(--track-…)" : "var(--radius-…)"}, or add the step to :root with its role`);
      else if (/[a-z%]/i.test(rest.replace(/calc\(|[\s()*+\-/\d.]/gi, "")) && !KEYWORDS.test(rest)) flag(`a literal ${prop} keyword or unit: use a token`);
    }
    if (prop === "font" && /\d(?:px|r?em|pt|%)/i.test(rest)) flag("a font shorthand with a literal size: set font-size from a token");
    if (COLOUR_PROPS.test(prop) && (HEX.test(rest) || COLOUR_FN.test(rest) || NAMED_RE.test(rest))) flag("a literal colour: use a var(--…) token, or add it to :root with its role");
  }
}

// Inline styles and SVG attributes in components: a number given to fontSize and friends, a colour written out.
const INLINE = [
  { re: /\b(fontSize|borderRadius|lineHeight|letterSpacing)\s*:\s*[`"']?-?\d/, why: "a literal size in an inline style: use var(--text-…), var(--radius-…), var(--lh-…) or var(--track-…)" },
  { re: /[`"']#[0-9a-f]{3,8}[`"']|[`"']\s*(?:rgba?|hsla?|oklch)\(/i, why: "a literal colour in a component: use a var(--…) token" },
];
for (const f of sources) {
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const r of INLINE) if (r.re.test(line)) problems.push(`${f}:${i + 1}: ${r.why}\n    ${line.trim()}`);
    });
}

if (problems.length) {
  console.error(`${problems.length} design value${problems.length === 1 ? "" : "s"} typed outside the :root tokens:\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log(`check:tokens: ${files.length} stylesheets and ${sources.length} components, every type size, line height, tracking, radius and colour is a token, nothing scrolls inside a view, and text starts at the left`);
