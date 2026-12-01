/**
 * Federal income tax for a household in one year: brackets, standard deduction, the extra
 * deduction from 65, the 2025–2028 senior deduction, tax on Social Security, the 0/15/20% rates
 * on long-term gains, the 3.8% net investment income tax, and Medicare's income-related premiums
 * (IRMAA). Each year's figures ship here with their source; the app makes no network requests.
 *
 * The plan runs in today's dollars. Brackets and most amounts rise with inflation each year, so in
 * today's dollars they stay where this year's table puts them (`baseYear`). Amounts the law doesn't
 * index (Social Security's thresholds, the investment income tax threshold, the senior deduction
 * and its phase-out) shrink in today's dollars instead; `deflate` says by how much.
 */

export type FilingStatus = "joint" | "single";

/** Upper bounds of each bracket, lowest first; the last rate has no bound. */
interface Brackets {
  bounds: number[];
  rates: number[];
}

export interface TaxTable {
  year: number;
  brackets: Record<FilingStatus, Brackets>;
  standardDeduction: Record<FilingStatus, number>;
  /** Extra standard deduction from 65, per person: married, and unmarried. */
  aged: Record<FilingStatus, number>;
  /** Top of the 0% and 15% long-term gains rates, measured on taxable income. */
  gains0: Record<FilingStatus, number>;
  gains15: Record<FilingStatus, number>;
  /** Medicare Part B and D income-related amounts a month per person, by MAGI (two years earlier) above each threshold. */
  irmaa: Record<FilingStatus, number[]>;
  irmaaMonthly: number[];
  sources: string[];
}

const RATES = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37];

export const TAX_TABLES: TaxTable[] = [
  {
    year: 2026,
    brackets: {
      joint: { bounds: [24_800, 100_800, 211_400, 403_550, 512_450, 768_700], rates: RATES },
      single: { bounds: [12_400, 50_400, 105_700, 201_775, 256_225, 640_600], rates: RATES },
    },
    standardDeduction: { joint: 32_200, single: 16_100 },
    aged: { joint: 1_650, single: 2_050 },
    gains0: { joint: 98_900, single: 49_450 },
    gains15: { joint: 613_700, single: 545_500 },
    irmaa: { joint: [218_000, 274_000, 342_000, 410_000, 750_000], single: [109_000, 137_000, 171_000, 205_000, 500_000] },
    // Part B adjustment plus Part D adjustment, per tier.
    irmaaMonthly: [81.2 + 14.5, 202.9 + 37.5, 324.6 + 60.4, 446.3 + 83.3, 487 + 91],
    sources: ["IRS Rev. Proc. 2025-32", "CMS 2026 Medicare Parts A & B premiums fact sheet"],
  },
  {
    year: 2027,
    brackets: {
      joint: { bounds: [25_600, 104_050, 218_250, 416_650, 529_100, 793_650], rates: RATES },
      single: { bounds: [12_800, 52_025, 109_125, 208_325, 264_550, 661_375], rates: RATES },
    },
    standardDeduction: { joint: 33_200, single: 16_600 },
    aged: { joint: 1_700, single: 2_100 },
    gains0: { joint: 102_100, single: 51_050 },
    gains15: { joint: 633_600, single: 563_200 },
    irmaa: { joint: [224_000, 282_000, 354_000, 424_000, 750_000], single: [112_000, 141_000, 177_000, 212_000, 500_000] },
    irmaaMonthly: [83.7 + 15.4, 209.4 + 39.7, 335 + 64, 460.6 + 88.3, 502.4 + 96.4],
    sources: ["IRS Rev. Proc. 2026-35", "CMS 2027 Medicare Parts A & B premiums fact sheet"],
  },
];

/** Not indexed for inflation (IRC §86): provisional income above which Social Security is taxed. */
const SS_BASE: Record<FilingStatus, [number, number]> = { joint: [32_000, 44_000], single: [25_000, 34_000] };
/** Not indexed (IRC §1411): the 3.8% tax on investment income above this MAGI. */
const NIIT_THRESHOLD: Record<FilingStatus, number> = { joint: 250_000, single: 200_000 };
const NIIT_RATE = 0.038;
/** Senior deduction (P.L. 119-21): $6,000 per person 65 or older, 2025 to 2028, less 6% of MAGI above a threshold. Not indexed. */
const SENIOR = { amount: 6_000, from: 2025, to: 2028, phaseOut: 0.06, threshold: { joint: 150_000, single: 75_000 } as Record<FilingStatus, number> };

/** The table for `year`: the year itself, or the latest one before it (today's dollars carry it forward). */
export function taxTable(year: number): TaxTable {
  const known = TAX_TABLES.filter((t) => t.year <= year);
  return known.at(-1) ?? TAX_TABLES[0];
}

export interface TaxInput {
  status: FilingStatus;
  year: number;
  /** The year whose dollars the plan is in: today's. */
  baseYear: number;
  inflation: number;
  /** Wages, pensions, pre-tax withdrawals and Roth conversions. */
  ordinary: number;
  socialSecurity: number;
  /** Long-term gains realized. */
  gains: number;
  /** Rent and other investment income already in `ordinary`; with gains, subject to the 3.8% investment income tax. */
  investmentIncome?: number;
  /** People 65 or older by the end of the year. */
  aged: number;
}

export interface TaxResult {
  /** Federal income tax, including the investment income tax. */
  tax: number;
  taxableSocialSecurity: number;
  /** Adjusted gross income; the MAGI Medicare and the senior deduction use, here. */
  agi: number;
  taxableIncome: number;
  /** The ordinary part of taxable income (gains excluded): what brackets apply to. */
  ordinaryTaxable: number;
  /** Rate on the next dollar of ordinary income (bracket only). */
  bracket: number;
}

/** Today's dollars of an amount fixed in law, `years` from now. */
const deflate = (amount: number, years: number, inflation: number) => amount / Math.pow(1 + inflation, Math.max(0, years));

function taxableSocialSecurity(ss: number, other: number, status: FilingStatus, real: (n: number) => number): number {
  if (ss <= 0) return 0;
  const [b1, b2] = SS_BASE[status].map(real);
  const provisional = other + ss / 2;
  if (provisional <= b1) return 0;
  if (provisional <= b2) return Math.min(0.5 * (provisional - b1), 0.5 * ss);
  return Math.min(0.85 * ss, 0.85 * (provisional - b2) + Math.min(0.5 * (b2 - b1), 0.5 * ss));
}

function bracketTax(income: number, b: Brackets): { tax: number; rate: number } {
  let tax = 0;
  let floor = 0;
  for (let i = 0; i < b.rates.length; i++) {
    const top = b.bounds[i] ?? Number.POSITIVE_INFINITY;
    if (income <= floor) return { tax, rate: b.rates[Math.max(0, i - 1)] };
    tax += (Math.min(income, top) - floor) * b.rates[i];
    if (income <= top) return { tax, rate: b.rates[i] };
    floor = top;
  }
  return { tax, rate: b.rates[b.rates.length - 1] };
}

/** One year's federal income tax, in the dollars of `baseYear`. */
export function federalTax(x: TaxInput): TaxResult {
  const table = taxTable(x.baseYear);
  const real = (n: number) => deflate(n, x.year - x.baseYear, x.inflation);
  const ordinary = Math.max(0, x.ordinary);
  const gains = Math.max(0, x.gains);
  const ssTaxable = taxableSocialSecurity(x.socialSecurity, ordinary + gains, x.status, real);
  const agi = ordinary + ssTaxable + gains;
  let deduction = table.standardDeduction[x.status] + x.aged * table.aged[x.status];
  if (x.year >= SENIOR.from && x.year <= SENIOR.to && x.aged > 0) {
    // Each person's $6,000 is reduced by 6% of income over the threshold (P.L. 119-21 §70103).
    deduction += x.aged * Math.max(0, real(SENIOR.amount) - SENIOR.phaseOut * Math.max(0, agi - real(SENIOR.threshold[x.status])));
  }
  const ordinaryTaxable = Math.max(0, ordinary + ssTaxable - deduction);
  const gainsTaxable = Math.max(0, gains - Math.max(0, deduction - ordinary - ssTaxable));
  const taxableIncome = ordinaryTaxable + gainsTaxable;
  const { tax: ordinaryTax, rate } = bracketTax(ordinaryTaxable, table.brackets[x.status]);
  // Gains sit on top of ordinary income: 0% up to the first threshold, 15% to the second, 20% beyond.
  const at0 = Math.max(0, Math.min(taxableIncome, table.gains0[x.status]) - ordinaryTaxable);
  const at15 = Math.max(0, Math.min(taxableIncome, table.gains15[x.status]) - Math.max(ordinaryTaxable, table.gains0[x.status]));
  const at20 = Math.max(0, gainsTaxable - at0 - at15);
  const gainsTax = at15 * 0.15 + at20 * 0.2;
  const niit = NIIT_RATE * Math.max(0, Math.min(gains + Math.max(0, x.investmentIncome ?? 0), agi - real(NIIT_THRESHOLD[x.status])));
  return { tax: ordinaryTax + gainsTax + niit, taxableSocialSecurity: ssTaxable, agi, taxableIncome, ordinaryTaxable, bracket: rate };
}

/** Medicare's income-related premiums for a year, for everyone on Medicare, from MAGI two years before. */
export function irmaa(magi: number, status: FilingStatus, onMedicare: number, baseYear: number): number {
  if (onMedicare <= 0) return 0;
  const table = taxTable(baseYear);
  let tier = -1;
  for (let i = 0; i < table.irmaa[status].length; i++) if (magi > table.irmaa[status][i]) tier = i;
  return tier < 0 ? 0 : table.irmaaMonthly[tier] * 12 * onMedicare;
}

/** The top of a bracket, in `baseYear` dollars, for filling to a chosen rate. */
export function bracketTop(rate: number, status: FilingStatus, baseYear: number): number {
  const b = taxTable(baseYear).brackets[status];
  const i = b.rates.indexOf(rate);
  return i >= 0 && i < b.bounds.length ? b.bounds[i] : 0;
}

export const standardDeduction = (status: FilingStatus, aged: number, baseYear: number) => {
  const t = taxTable(baseYear);
  return t.standardDeduction[status] + aged * t.aged[status];
};

/** IRS Uniform Lifetime Table (Pub. 590-B, Appendix B, Table III): balance ÷ this is the year's required withdrawal. */
const UNIFORM_LIFETIME: Record<number, number> = {
  72: 27.4, 73: 26.5, 74: 25.5, 75: 24.6, 76: 23.7, 77: 22.9, 78: 22.0, 79: 21.1, 80: 20.2, 81: 19.4, 82: 18.5, 83: 17.7, 84: 16.8,
  85: 16.0, 86: 15.2, 87: 14.4, 88: 13.7, 89: 12.9, 90: 12.2, 91: 11.5, 92: 10.8, 93: 10.1, 94: 9.5, 95: 8.9, 96: 8.4, 97: 7.8,
  98: 7.3, 99: 6.8, 100: 6.4, 101: 6.0, 102: 5.6, 103: 5.2, 104: 4.9, 105: 4.6, 106: 4.3, 107: 4.1, 108: 3.9, 109: 3.7, 110: 3.5,
  111: 3.4, 112: 3.3, 113: 3.1, 114: 3.0, 115: 2.9, 116: 2.8, 117: 2.7, 118: 2.5, 119: 2.3,
};

export const rmdDivisor = (age: number) => (age >= 120 ? 2.0 : (UNIFORM_LIFETIME[Math.floor(age)] ?? 0));

/** Required withdrawals start at 73 for those born 1951–1959 and 75 from 1960 (SECURE 2.0). */
export const rmdAge = (birthYear: number) => (birthYear >= 1960 ? 75 : 73);
