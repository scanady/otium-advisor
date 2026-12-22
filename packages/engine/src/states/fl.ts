import type { StateRules } from "./types.ts";

/** Florida: no personal income tax, and no estate or inheritance tax. */
export const FL: StateRules = {
  code: "FL",
  name: "Florida",
  summary: "No income tax; no estate or inheritance tax",
  year: 2026,
  sources: [
    "Florida Constitution, Art. VII §5(a): no tax on the income of natural persons",
    "Florida Statutes ch. 198: estate tax only as the federal state death tax credit, which ended in 2005",
  ],
  limits: "Property tax and the homestead exemption aren't part of the income model; put them in the home's yearly costs.",
  incomeTax: () => 0,
  estateTax: () => 0,
};
