import type { Estate } from "../estate.ts";
import type { DraftFacts, Packet } from "../estateDrafts.ts";
import type { Household } from "../household.ts";
import { FLORIDA } from "./florida/index.ts";
import type { StateLaw } from "./law.ts";
import { NORTH_CAROLINA } from "./northCarolina/index.ts";
import { writePapers } from "./packet.ts";

/** The states papers can be written for, by code. One is added here last, once all of it is there: see docs/adding-a-state.md. */
export const STATE_LAWS: Readonly<Record<string, StateLaw>> = { FL: FLORIDA, NC: NORTH_CAROLINA };

/** The states there are clauses for. */
export const DRAFT_STATES: readonly string[] = Object.keys(STATE_LAWS);

/** Who has to be there when a plan is signed, where we know the state's rules. */
export const signedWith = (state: string | null): string | null => (state === null ? null : (STATE_LAWS[state]?.signedWith ?? null));

/** The papers their plan needs. Null where there are no clauses for the state they live in. */
export function draftsFor(household: Household, estate: Estate, facts: DraftFacts, today: Date): Packet | null {
  const law = household.state === null ? undefined : STATE_LAWS[household.state];
  return law ? writePapers(law, household, estate, facts, today) : null;
}
