import type { Figures } from "./impact";
import type { Proposal } from "./types";
import { wordsToFix } from "./words";

/*
 * The layout an assistant may add to a suggestion, in A2UI (a2ui.org, v1.0: a flat list of components that name their
 * children by id, with `{"@path": …}` bindings into a data model). Kumiren owns the catalog: a handful of components that
 * draw with the app's own styles, and no actions, links or HTML. The assistant writes structure and words; every figure is
 * bound to a value Kumiren worked out, because a literal with a digit, `$` or `%` in it is refused.
 */

export const CATALOG_ID = "https://kumiren.com/a2ui/v1/catalog.json";

export type Bound = { "@path": string };
export type Dyn = string | Bound;

export type Component =
  | { id: string; component: "Column" | "Row"; children: string[] }
  | { id: string; component: "Heading" | "Text" | "Note"; text: Dyn }
  | { id: string; component: "Figure"; label: string; value: Bound }
  | { id: string; component: "Compare"; label: string; before: Bound; after: Bound }
  | { id: string; component: "List"; items: Dyn[] };

export interface Surface {
  components: Component[];
}

/** What a binding can reach: the figures before and after, what changes in words, and each change. */
export interface SurfaceData {
  before: Record<string, string | null>;
  after: Record<string, string | null>;
  changes: string[];
  ops: string[];
}

/** The figures a layout may show (the ones that read as a sentence or a figure, not a yes or no). */
export const FIGURE_KEYS = ["onYourPlan", "inMarkets", "freedom", "needsBar", "cutOnYourPlan", "cutInAWorseMarket", "savingNow", "savingToFundIt", "toHeirs"] as const satisfies readonly (keyof Figures)[];

export const dataOf = (p: Pick<Proposal, "before" | "after" | "changes" | "text">): SurfaceData => {
  const pick = (f: Figures) => Object.fromEntries(FIGURE_KEYS.map((k) => [k, f[k]]));
  return { before: pick(p.before), after: pick(p.after), changes: p.changes, ops: p.text };
};

const MOST_COMPONENTS = 40;
const MOST_CHILDREN = 12;
const MOST_DEPTH = 5;
const MOST_TEXT = 300;
const ID = /^[A-Za-z][\w-]{0,31}$/;
const PATH = new RegExp(`^/(?:(?:before|after)/(?:${FIGURE_KEYS.join("|")})|(?:changes|ops)/\\d{1,2})$`);
/** A figure written by hand is a figure the assistant made up. */
const HAS_FIGURE = /[\d$%]/;

/** The catalog as an assistant is shown it. */
export const CATALOG = {
  catalogId: CATALOG_ID,
  how: "Send `components` as in A2UI v1.0 updateComponents: a flat list, the one with id \"root\" first mounted. Children are named by id. A bound value is {\"@path\": \"/after/freedom\"}.",
  components: {
    Column: "children: ids, stacked",
    Row: "children: ids, side by side",
    Heading: "text: a short title",
    Text: "text: a sentence",
    Note: "text: an aside, set apart",
    Figure: "label: words; value: a binding",
    Compare: "label: words; before: a binding; after: a binding",
    List: "items: words or bindings",
  },
  paths: [...FIGURE_KEYS.flatMap((k) => [`/before/${k}`, `/after/${k}`]), "/changes/<n>", "/ops/<n>"],
  rules: ["Words you write may not contain a digit, $ or %: show a figure by binding it.", "At most 40 components, 5 deep, 12 children each.", "No buttons, links or actions: the household decides with Kumiren's own controls."],
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A literal or a binding, or why it isn't one. */
function dyn(v: unknown, what: string, problems: string[], bindOnly = false): Dyn | null {
  if (isRecord(v)) {
    const path = v["@path"];
    if (Object.keys(v).length !== 1 || typeof path !== "string" || !PATH.test(path)) {
      problems.push(`${what}: a binding must be {"@path": …} with one of the catalog's paths.`);
      return null;
    }
    return { "@path": path };
  }
  if (bindOnly) {
    problems.push(`${what}: this must be a binding, such as {"@path": "/after/freedom"}.`);
    return null;
  }
  if (typeof v !== "string" || !v.trim() || v.length > MOST_TEXT) {
    problems.push(`${what}: words, 1 to ${MOST_TEXT} characters, or a binding.`);
    return null;
  }
  if (HAS_FIGURE.test(v)) {
    problems.push(`${what}: don't write figures (digits, $ or %) yourself; bind the figure instead.`);
    return null;
  }
  const bad = wordsToFix(v);
  if (bad.length) {
    problems.push(`${what}: ${bad.map((w) => `not "${w.word}", say "${w.say}"`).join("; ")}.`);
    return null;
  }
  return v;
}

/** Checks a layout against the catalog. Everything wrong is reported, so the assistant can fix it in one go. */
export function checkSurface(input: unknown): { surface: Surface | null; problems: string[] } {
  const problems: string[] = [];
  if (!isRecord(input) || !Array.isArray(input.components) || input.components.length === 0) return { surface: null, problems: ["surface needs a list of components."] };
  if (input.components.length > MOST_COMPONENTS) return { surface: null, problems: [`At most ${MOST_COMPONENTS} components.`] };
  const out: Component[] = [];
  const seen = new Set<string>();
  for (const raw of input.components) {
    const id = isRecord(raw) && typeof raw.id === "string" ? raw.id : "?";
    const at = `Component ${id}`;
    if (!isRecord(raw) || !ID.test(id) || seen.has(id)) {
      problems.push(`${at}: needs a unique id of letters, digits, - or _.`);
      continue;
    }
    seen.add(id);
    const kind = raw.component;
    const word = (v: unknown, w: string) => {
      const s = dyn(v, `${at} ${w}`, problems);
      return s;
    };
    switch (kind) {
      case "Column":
      case "Row": {
        const kids = raw.children;
        if (!Array.isArray(kids) || kids.length > MOST_CHILDREN || !kids.every((k) => typeof k === "string")) problems.push(`${at}: children is a list of at most ${MOST_CHILDREN} ids.`);
        else out.push({ id, component: kind, children: kids as string[] });
        break;
      }
      case "Heading":
      case "Text":
      case "Note": {
        const text = word(raw.text, "text");
        if (text !== null) out.push({ id, component: kind, text });
        break;
      }
      case "Figure": {
        const label = dyn(raw.label, `${at} label`, problems);
        const value = dyn(raw.value, `${at} value`, problems, true);
        if (typeof label === "string" && value && typeof value !== "string") out.push({ id, component: kind, label, value });
        else if (label !== null && typeof label !== "string") problems.push(`${at}: label is words.`);
        break;
      }
      case "Compare": {
        const label = dyn(raw.label, `${at} label`, problems);
        const before = dyn(raw.before, `${at} before`, problems, true);
        const after = dyn(raw.after, `${at} after`, problems, true);
        if (typeof label === "string" && before && typeof before !== "string" && after && typeof after !== "string") out.push({ id, component: kind, label, before, after });
        else if (label !== null && typeof label !== "string") problems.push(`${at}: label is words.`);
        break;
      }
      case "List": {
        const items = raw.items;
        if (!Array.isArray(items) || items.length === 0 || items.length > MOST_CHILDREN) problems.push(`${at}: items is 1 to ${MOST_CHILDREN} words or bindings.`);
        else {
          const kept = items.map((x, i) => dyn(x, `${at} item ${i + 1}`, problems));
          if (kept.every((x) => x !== null)) out.push({ id, component: kind, items: kept as Dyn[] });
        }
        break;
      }
      default:
        problems.push(`${at}: "${String(kind)}" isn't in the catalog (${Object.keys(CATALOG.components).join(", ")}).`);
    }
  }
  if (problems.length) return { surface: null, problems };

  const byId = new Map(out.map((c) => [c.id, c]));
  if (!byId.has("root")) problems.push('One component must have the id "root".');
  const reached = new Set<string>();
  const walk = (id: string, depth: number, trail: Set<string>) => {
    const c = byId.get(id);
    if (!c) return problems.push(`"${id}" is named as a child but isn't defined.`);
    if (trail.has(id)) return problems.push(`"${id}" contains itself.`);
    if (depth > MOST_DEPTH) return problems.push(`Nested more than ${MOST_DEPTH} deep at "${id}".`);
    reached.add(id);
    if (c.component === "Column" || c.component === "Row") for (const k of c.children) walk(k, depth + 1, new Set(trail).add(id));
  };
  if (byId.has("root")) walk("root", 1, new Set());
  for (const id of byId.keys()) if (!reached.has(id) && problems.length === 0) problems.push(`"${id}" isn't reached from root.`);
  return problems.length ? { surface: null, problems } : { surface: { components: out }, problems: [] };
}

/** The words a binding or literal stands for in this data; a value that isn't there reads as a dash. */
export function textOf(d: Dyn, data: SurfaceData): string {
  if (typeof d === "string") return d;
  const [, group, key] = d["@path"].split("/");
  const value = group === "changes" || group === "ops" ? data[group][Number(key)] : (data[group as "before" | "after"] as Record<string, string | null>)[key];
  return value ?? "—";
}
