import type { Estate } from "./estate.ts";
import type { Household } from "./household.ts";
import { writePapers } from "./papers/packet.ts";
import { STATE_LAWS } from "./papers/states.ts";
import type { Role } from "./estatePlan.ts";

/*
 * Drafts of the papers a household signs. The clauses are written once, by state, and filled in from what the household
 * has said: the same answers always give the same words, and nothing leaves the computer. Every clause that rests on a
 * law names it, so whoever reviews a draft can check it. Where the clauses can't do the job well, `stops` says so, and
 * that paper isn't drafted at all: a wrong paper can be worse than none.
 */

/** What the papers need that the rest of the app never asks: by person or relative id. */
export interface Particulars {
  /** As on a driver's license or passport. */
  fullName: string;
  /** YYYY-MM-DD. */
  born: string;
  address: string;
  phone: string;
}
/** The state at the end of an address: "Tampa, FL 33600". Where someone lives can decide whether they may do a job. */
export const stateIn = (address: string | undefined): string | null => /\b([A-Z]{2})\.?,?\s+\d{5}(-\d{4})?\s*$/.exec(address?.trim() ?? "")?.[1] ?? null;
export interface DraftFacts {
  /** The county the household lives in. */
  county: string;
  /**
   * Whether the home's deed passes it to whoever lives longer: they were married when they both went on it, or it says
   * so ("right of survivorship", "tenants by the entirety"). Null: not looked at yet.
   */
  survivorDeed: boolean | null;
  /** One person alone: that they aren't married to anyone, separated included. Null: not said yet. */
  single: boolean | null;
  /** The bank or trust company, where they chose one over a person. */
  company: string;
  /** Who else sees what whoever handles their money does with it: a relative's id. */
  watch: string | null;
  /** Who can put the trust right once they can't, where it carries on: a relative's id. */
  fixer: string | null;
  of: Record<string, Partial<Particulars>>;
}
export const emptyDraftFacts = (): DraftFacts => ({ county: "", survivorDeed: null, single: null, company: "", watch: null, fixer: null, of: {} });

/** Something the papers need from them. `about` is who, for a fact about someone; `role` for a job nobody has been given. */
export interface Ask {
  fact: keyof Particulars | "county" | "deed" | "single" | "blended" | "company" | "watch" | "fixer" | "job";
  about?: string;
  role?: Role;
  label: string;
  /** Whether it has been answered. */
  has: boolean;
}

export type Block =
  | { is: "heading"; text: string }
  | { is: "text"; text: string; law?: string[] }
  /** What to do, and the exact words to do it with: only on the guide to filling a trust. */
  | { is: "act"; text: string }
  | { is: "words"; text: string; as: string }
  | { is: "item"; mark: string; text: string; law?: string[] }
  /** A power or a wish that counts only if they put their initials beside it. */
  | { is: "initial"; text: string; law?: string[] }
  /** The same, marked yes or no, so a line left empty can't be filled in later. */
  | { is: "choice"; text: string; law?: string[] }
  | { is: "fields"; rows: [label: string, value: string][] }
  | { is: "sign"; lines: string[] }
  /** Kept on one page: signatures are never cut off from what they sign. */
  | { is: "together"; blocks: Block[] }
  /** The space a county clerk needs, and who prepared it, on a paper that may be recorded. */
  | { is: "recording"; prepared: string }
  /** Starts a page of its own. */
  | { is: "break" };

/** A step in signing a paper so that it counts. */
export interface Signing {
  says: string;
  law: string[];
}

export interface Draft {
  id: string;
  name: string;
  /** Whose paper it is: person ids. */
  whose: string[];
  blocks: Block[];
  /** What it says of theirs, in a line each, with the clause that says it. */
  says?: { text: string; mark: string }[];
  /** What kind of one it is, where the household had a choice: "Hands over each share at the ages you chose." */
  gist?: string;
  /** What the foot of every page calls it, where its name doesn't say whose it is. */
  foot?: string;
  /** How it has to be signed to count. */
  signing: Signing[];
}

/** Why a paper isn't drafted, and what to do instead. */
export interface Stop {
  papers: string;
  why: string;
  instead: string;
  /** Where in the app it can be put right; absent when it takes a lawyer. */
  at?: string;
  /** What they chose that stands in the way, where it is: theirs to change or to keep, so nothing waits on it. */
  chose?: { at: string; label: string };
}

/** Something a reviewer, or the household, should look at. */
export interface Check {
  /** What to do with it: agree it with the attorney, tell them if it is so, or know we chose it. Left out: good to know. */
  on?: "settle" | "tell" | "chose";
  about: string;
  says: string;
  law: string[];
}

export interface Packet {
  state: string;
  /** The day the clauses were last read against the law. */
  checked: string;
  drafts: Draft[];
  stops: Stop[];
  /** Everything the papers asked for, answered or not. */
  asks: Ask[];
  checks: Check[];
}

/** A blank in a paper: printed as a line with its label under it. */
export const BLANK = /\[\[([^\]]+)\]\]/g;
export const blank = (label: string) => `[[${label}]]`;

/** The states there are clauses for. */
export const DRAFT_STATES: readonly string[] = Object.keys(STATE_LAWS);

/** The papers their plan needs. Null where there are no clauses for the state they live in. */
export function draftsFor(household: Household, estate: Estate, facts: DraftFacts, today: Date): Packet | null {
  const law = household.state === null ? undefined : STATE_LAWS[household.state];
  return law ? writePapers(law, household, estate, facts, today) : null;
}
