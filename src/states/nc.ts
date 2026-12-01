import { deflate, type StateRules } from "./types";

/** Flat rate for taxable years after 2025 (S.L. 2023-134). Later cuts depend on revenue triggers not yet met, so the plan keeps this rate. */
const RATE = 0.0399;
/** G.S. 105-153.5(a)(1): fixed in law, not indexed. */
const STANDARD = { joint: 25_500, single: 12_750 } as const;

/**
 * North Carolina: a flat tax on federal adjusted gross income, less Social Security (fully
 * deducted) and the state's own standard deduction. Pensions, IRA and 401(k) withdrawals,
 * Roth conversions and gains are taxed like any other income. No estate or inheritance tax.
 */
export const NC: StateRules = {
  code: "NC",
  name: "North Carolina",
  summary: "Flat 3.99%; Social Security exempt; retirement withdrawals taxed; no estate tax",
  year: 2026,
  sources: [
    "NCDOR tax rate schedules: 3.99% for taxable years after 2025 (S.L. 2023-134)",
    "G.S. 105-153.5(a)(1): standard deduction $25,500 joint, $12,750 single",
    "NCDOR: taxable Social Security is deducted from federal AGI (Schedule S, line 19)",
    "S.L. 2013-316: estate tax repealed for deaths from 2013",
  ],
  limits:
    "Itemized deductions aren't modelled; the standard deduction is used. The Bailey exclusion (government pensions vested by August 1989) and the military retirement deduction aren't applied. Rate cuts after 2026 that depend on revenue triggers aren't assumed.",
  incomeTax(x) {
    const years = x.year - x.baseYear;
    const deduction = deflate(STANDARD[x.status], years, x.inflation);
    const taxable = Math.max(0, x.agi - x.taxableSocialSecurity - deduction);
    return taxable * RATE;
  },
  estateTax: () => 0,
};
