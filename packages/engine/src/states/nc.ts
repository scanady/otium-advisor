import { deflate, type StateRules } from "./types.ts";

/**
 * G.S. 105-153.7(a) as rewritten by S.L. 2026-41 §44.1: set rates by taxable year, 3.99% in 2026,
 * 3.49% for 2027–2029, 3.24% for 2030–2032 and 2.99% after. The revenue-trigger cuts the statute
 * allows again from 2035 (down to 2.49%) aren't assumed.
 */
const rateFor = (year: number) => (year >= 2033 ? 0.0299 : year >= 2030 ? 0.0324 : year >= 2027 ? 0.0349 : 0.0399);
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
  summary: "Flat rate, 3.99% in 2026 and 2.99% from 2033; Social Security exempt; withdrawals from retirement accounts taxed; no estate tax",
  year: 2026,
  sources: [
    "G.S. 105-153.7(a), S.L. 2026-41 §44.1: 3.99% in 2026, 3.49% for 2027–2029, 3.24% for 2030–2032, 2.99% after 2032",
    "G.S. 105-153.5(a)(1): standard deduction $25,500 joint, $12,750 single",
    "NCDOR: taxable Social Security is deducted from federal AGI (Schedule S, line 19)",
    "S.L. 2013-316: estate tax repealed for deaths from 2013",
  ],
  limits:
    "Itemized deductions aren't modelled; the standard deduction is used. The Bailey exclusion (government pensions vested by August 1989) and the military retirement deduction aren't applied. Revenue-trigger rate cuts from 2035 aren't assumed.",
  incomeTax(x) {
    const years = x.year - x.baseYear;
    const deduction = deflate(STANDARD[x.status], years, x.inflation);
    const taxable = Math.max(0, x.agi - x.taxableSocialSecurity - deduction);
    return taxable * rateFor(x.year);
  },
  estateTax: () => 0,
};
