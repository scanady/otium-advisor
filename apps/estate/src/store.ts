import { emptyEstate, normalizeEstate, type Estate } from "@kumiren/engine/estate";
import type { Household, Raw } from "@kumiren/engine/household";
import { newId } from "@kumiren/engine/plan";

/** Everything on screen: the household's facts, shared with the freedom app, and the estate that rests on them. */
export interface Doc {
  household: Household;
  estate: Estate;
}

export interface Opened {
  doc: Doc;
  /** True when `doc` holds something typed earlier that was never saved. */
  unsaved: boolean;
  /** True when the facts came from a saved household rather than starting here. */
  found: boolean;
  /** Ids of the people and things a freedom plan uses: they are removed there, not here. */
  planned: string[];
  files: string[];
  /** The freedom plan, without the household's facts: read here, and only ever changed in Kumiren Freedom. */
  freedom: Raw | null;
  /** The port Kumiren Freedom is on. */
  port: number;
}

export const emptyHousehold = (): Household => ({
  version: 1,
  synthetic: false,
  people: [{ id: newId(), name: "", birthYear: 0, birthMonth: 1 }],
  state: null,
  savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts: [] },
  assets: [],
  policies: [],
  sources: {},
});

/** What still has to be said about people before anything can be saved: every Kumiren app needs a name and a birth year. */
export function missing(household: Household, year: number): string | null {
  for (const [i, p] of household.people.entries()) {
    const who = p.name.trim() || (household.people.length > 1 ? `person ${i + 1}` : "you");
    if (!p.name.trim()) return household.people.length > 1 ? `Add a name for person ${i + 1}.` : "Add your name.";
    if (!(p.birthYear > 1900 && p.birthYear <= year)) return who === "you" ? "Add your birth year." : `Add ${who}'s birth year.`;
  }
  return null;
}

const DRAFT = "kumiren-estate-draft";
let revision: string | null = null;
/** The freedom plan as last read, to notice a change to it: a save here isn't refused over one. */
let planRead = "null";

/** Keeps what isn't saved yet in this browser, so closing the page loses nothing. */
export function keepDraft(doc: Doc | null) {
  try {
    if (doc) localStorage.setItem(DRAFT, JSON.stringify({ revision, doc }));
    else localStorage.removeItem(DRAFT);
  } catch {
    // Storage is blocked or full: the page still holds it.
  }
}

/** What was kept, when the files are still as they were when it was typed. */
function draft(): Doc | null {
  try {
    const kept = JSON.parse(localStorage.getItem(DRAFT) ?? "null") as { revision: string | null; doc: Doc } | null;
    return kept && kept.revision === revision && Array.isArray(kept.doc?.household?.people) ? { household: kept.doc.household, estate: normalizeEstate(kept.doc.estate, kept.doc.household) } : null;
  } catch {
    return null;
  }
}

const UNREACHABLE = "Couldn't reach Kumiren Estate. Is it still running?";

export async function open(): Promise<Opened> {
  const res = await fetch("/api/estate").catch(() => {
    throw new Error(UNREACHABLE);
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Couldn't open your estate. Reload the page.");
  const body = (await res.json()) as { household: Household | null; estate: unknown; planned: string[]; files: string[]; freedom: Raw | null; port: number };
  revision = res.headers.get("ETag");
  planRead = JSON.stringify(body.freedom);
  const household = body.household ?? emptyHousehold();
  const kept = draft();
  return { unsaved: kept !== null, doc: kept ?? { household, estate: body.estate === null ? emptyEstate() : normalizeEstate(body.estate, household) }, found: body.household !== null, planned: body.planned, files: body.files, freedom: body.freedom, port: body.port };
}

/** Whether the files have changed since this page last saw them. */
export async function changedElsewhere(): Promise<boolean> {
  const res = await fetch("/api/estate").catch(() => null);
  if (res === null || !res.ok) return false;
  return res.headers.get("ETag") !== revision || JSON.stringify(((await res.json()) as { freedom: Raw | null }).freedom) !== planRead;
}

/** Lets the next save go over what changed elsewhere: the person chose what is on this page. */
export async function saveOver(): Promise<void> {
  const res = await fetch("/api/estate").catch(() => null);
  if (res?.ok) revision = res.headers.get("ETag");
}

export async function put(body: string): Promise<void> {
  const res = await fetch("/api/estate", { method: "PUT", headers: { "Content-Type": "application/json", ...(revision ? { "If-Match": revision } : {}) }, body }).catch(() => {
    throw new Error(UNREACHABLE);
  });
  if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => null))?.error ?? "Couldn't save. Check the Kumiren folder can be written to."), { stale: res.status === 409 });
  revision = res.headers.get("ETag") ?? revision;
}
