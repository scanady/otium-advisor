import { ASSUMPTION_PRESETS, type Assumptions } from "@kumiren/engine/plan";

/** The market numbers a preset sets; the other assumptions (tax, fees) are chosen separately. */
export const PRESET_KEYS = ["returnBefore", "returnAfter", "volatilityBefore", "volatilityAfter", "inflation"] as const;

export const sameNumber = (a: number, b: number) => Math.abs(a - b) < 1e-9;

/** The preset these assumptions match exactly, or undefined when they are custom. */
export const matchingPreset = (a: Assumptions) => ASSUMPTION_PRESETS.find((p) => PRESET_KEYS.every((k) => sameNumber(p.values[k], a[k])));
