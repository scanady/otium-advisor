import type { Figures } from "./impact";
import type { Op } from "./ops";
import type { Surface } from "./surface";

/** pending: waiting for the household. approved: some or all of it made the plan. declined: said no. withdrawn: the assistant took it back. */
export type ProposalStatus = "pending" | "approved" | "declined" | "withdrawn";

/** A set of changes an assistant suggests. It is never part of the plan until the household approves it on Decide. */
export interface Proposal {
  id: string;
  title: string;
  /** The assistant's own words, shown as such. */
  rationale: string;
  ops: Op[];
  /** Each op in words, and as the plan read when it was proposed. */
  text: string[];
  saw: string[];
  /** Figures before and after, worked out by Kumiren when it was proposed, and what differs in words. */
  before: Figures;
  after: Figures;
  changes: string[];
  /** A layout the assistant added, in Kumiren's A2UI catalog; checked when it was proposed. */
  surface?: Surface;
  /** The plan file's revision it was priced on. */
  basedOn: string;
  /** ISO times. */
  created: string;
  expires: string;
  status: ProposalStatus;
  resolved?: string;
  /** What the household said when they set it down. */
  note?: string;
  /** The positions of the ops that were made the plan (all of them, or the ones kept). */
  applied?: number[];
}

/** What the page shows and sets for assistant access. The token is only ever sent to this machine's own page. */
export interface AssistantState {
  enabled: boolean;
  /** Names of people and their own words are left out of what the assistant reads. */
  redact: boolean;
  token: string | null;
  /** Where an assistant connects, and the Kumiren folder (the bridge for stdio-only clients lives in it). */
  url: string;
  folder: string;
  activity: ActivityEntry[];
}

export interface ActivityEntry {
  at: string;
  tool: string;
  /** What was read or done, in words. */
  summary: string;
}
