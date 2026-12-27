import { FLORIDA } from "./florida/index.ts";
import type { StateLaw } from "./law.ts";

/** The states papers can be written for, by code. One is added here last, once all of it is there: see docs/adding-a-state.md. */
export const STATE_LAWS: Readonly<Record<string, StateLaw>> = { FL: FLORIDA };
