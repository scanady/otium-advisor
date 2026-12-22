/**
 * Yearly limits set by the IRS and Social Security, in dollars of that year. The app makes no
 * network requests, so each year's figures ship here, with their source. When the current year
 * isn't here yet the latest year is used and `limitsFor` says so.
 */

export interface YearLimits {
  year: number;
  /** Employee deferrals to 401(k), 403(b) and the TSP together (§402(g)). */
  deferral: number;
  /** Extra deferral from age 50 (§414(v)). */
  catchUp50: number;
  /** Extra deferral for those who turn 60–63 in the year, instead of `catchUp50`. */
  catchUp60to63: number;
  /** Governmental 457(b) deferrals, separate from `deferral` (§457(e)(15)). */
  deferral457: number;
  /** Traditional and Roth IRA contributions together (§219(b)(5)). */
  ira: number;
  iraCatchUp50: number;
  /** HSA with self-only and family cover (§223(b)(2)); $1,000 more from 55 (§223(b)(3)). */
  hsaSelf: number;
  hsaFamily: number;
  hsaCatchUp55: number;
  /** Largest Social Security benefit for someone at full retirement age that year, per month. */
  socialSecurityMaxAtFullAge: number;
  sources: string[];
}

export const LIMITS: YearLimits[] = [
  {
    year: 2026,
    deferral: 24_500,
    catchUp50: 8_000,
    catchUp60to63: 11_250,
    deferral457: 24_500,
    ira: 7_500,
    iraCatchUp50: 1_100,
    hsaSelf: 4_400,
    hsaFamily: 8_750,
    hsaCatchUp55: 1_000,
    socialSecurityMaxAtFullAge: 4_152,
    sources: ["IRS Notice 2025-67", "IRS Rev. Proc. 2025-19", "SSA 2026 COLA fact sheet"],
  },
  {
    year: 2027,
    deferral: 25_500,
    catchUp50: 8_500,
    catchUp60to63: 11_750,
    deferral457: 25_500,
    ira: 7_500,
    iraCatchUp50: 1_100,
    hsaSelf: 4_500,
    hsaFamily: 9_000,
    hsaCatchUp55: 1_000,
    socialSecurityMaxAtFullAge: 4_188,
    sources: ["IRS Notice 2026-66", "IRS Rev. Proc. 2026-24", "SSA 2027 COLA fact sheet"],
  },
];

/** The latest year of limits that ships, and its sources. */
export const LIMITS_LAW: { year: number; sources: string[] } = { year: LIMITS[LIMITS.length - 1].year, sources: LIMITS[LIMITS.length - 1].sources };

/** The limits for `year`, or the latest known with `stale` set when that year isn't here yet. */
export function limitsFor(year: number): YearLimits & { stale: boolean } {
  const exact = LIMITS.find((l) => l.year === year);
  if (exact) return { ...exact, stale: false };
  const known = LIMITS.filter((l) => l.year <= year);
  const best = known.at(-1) ?? LIMITS[0];
  return { ...best, stale: true };
}
