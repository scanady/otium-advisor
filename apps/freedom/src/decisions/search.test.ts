import { describe, expect, it } from "vitest";
import { shiftRetirement } from "@kumiren/engine";
import type { Plan } from "@kumiren/engine/plan";
import { standingActions } from "@kumiren/engine/decisionRecords";
import { charityFirst } from "@kumiren/engine/taxplan";
import { HOUSEHOLDS } from "../fixtures/households";
import { meetsBars } from "./answer";
import { compareMetrics, decisionMetrics } from "./objective";
import { bestClaims, bestTax, claimAges, claimsOf, soonerWith, TAX_CHOICES, withClaims, withFree, withTax } from "./search";
import { advisorView, confidenceOf, decisionsFor, priceWithSearch, recordDecision } from "./index";
import { solveReach } from "./reach";

const today = new Date(2026, 11, 1);
const household = (id: string) => HOUSEHOLDS.find((h) => h.id === id)!.plan(today);
const NO_ADVICE = { recommended: null, reason: "", flip: null };

describe("searching the choices that cost nothing", () => {
  it("never claims before someone can, or moves a claim already made", () => {
    const p = household("retired");
    for (const c of claimsOf(p)) expect(claimAges(p, c, today)).toEqual([c.claimAge]);
    const { claims, tried } = bestClaims(p, today);
    expect([claims, tried]).toEqual([Object.fromEntries(claimsOf(p).map((c) => [c.id, c.claimAge])), 1]);
  });
  it("finds claiming ages at least as good as today's and as every usual pair", () => {
    for (const id of ["sample", "single", "legacy-core"]) {
      const p = household(id), best = bestClaims(p, today).metrics;
      for (const a of [62, 67, 70]) for (const b of [62, 67, 70]) {
        const ids = claimsOf(p).map((c) => c.id);
        if (ids.length === 2 && ![[62, 62], [67, 67], [70, 70], [70, 67], [70, 62]].some(([x, y]) => x === a && y === b)) continue;
        expect(compareMetrics(best, decisionMetrics(withClaims(p, { [ids[0]]: a, ...(ids[1] && { [ids[1]]: b }) }), today), p.objective), `${id} ${a}/${b}`).toBeLessThanOrEqual(0);
      }
    }
  });
  it("picks the way to draw that leaves the most after every tax, without letting the bars slip more than a point", () => {
    for (const id of ["retired", "legacy-core"]) {
      const p = household(id), now = decisionMetrics(p, today), best = decisionMetrics(withTax(p, bestTax(p, today)), today);
      expect(best.legacy).toBeGreaterThan(now.legacy);
      expect(best.needsHold).toBeGreaterThanOrEqual(now.needsHold - 0.015);
      for (const t of TAX_CHOICES) {
        const m = decisionMetrics(withTax(p, t), today);
        if (m.needsHold >= now.needsHold - 0.005 && m.coreOnPlan >= best.coreOnPlan - 0.001) expect(best.legacy).toBeGreaterThanOrEqual(m.legacy - 1);
      }
    }
  });
  it("gets to both bars sooner than the date alone, and a month less doesn't", () => {
    const p = household("single");
    const alone = solveReach(p, today).shift!;
    const found = soonerWith(p, today, alone)!;
    expect(alone - found.shift).toBeGreaterThanOrEqual(2);
    const at = (m: number) => meetsBars(decisionMetrics(withFree(shiftRetirement(p, m, today), found), today), p.objective);
    expect([at(found.shift), at(found.shift - 1)]).toEqual([true, false]);
    expect(soonerWith(p, today, found.shift + 1)).toBeNull();
  });
});

describe("what the search adds to the decisions", () => {
  const p = household("single");
  const { priced, searched } = priceWithSearch(p, today);
  const items = advisorView(p, priced, null, today, searched).items;
  const of = (key: string) => items.find((v) => v.decision.key === key)!;
  it("offers the sooner date with everything it takes, priced, and never saves more or spends less", () => {
    const o = of("freedom-date").decision.options.find((x) => x.id === "safe-best")!;
    const moved = o.apply!(p);
    expect(moved.savings).toEqual(p.savings);
    expect(moved.goals).toEqual(p.goals);
    expect(meetsBars(priced["freedom-date"]["safe-best"], p.objective)).toBe(true);
    expect(o.actions!.length).toBeGreaterThan(0);
    expect(o.takes).toMatch(/claims Social Security at 70/);
  });
  it("prices every option it lists, today's choice always among them", () => {
    for (const key of ["social-security", "drawdown", "freedom-date"]) {
      const { decision, evaluated } = of(key);
      expect(evaluated.every((e) => e.metrics), key).toBe(true);
      expect(decision.options.filter((o) => o.current).length, key).toBe(1);
      expect(new Set(decision.options.map((o) => o.id)).size).toBe(decision.options.length);
    }
  });
  it("still lists what the plan does when it is not one of the usual ways", () => {
    const odd: Plan = withTax(p, { order: "proportional", convertTo: 0.32 });
    expect(decisionsFor(odd, today).find((d) => d.key === "drawdown")!.options.find((o) => o.current)!.label).toMatch(/A little from every account.*32%/);
  });
  it("lists a claim once when two decisions settle it: the later one's", () => {
    const freedom = of("freedom-date").decision, o = freedom.options.find((x) => x.id === "safe-best")!;
    const entry = { agreed: [true], note: "", advice: NO_ADVICE, metrics: null };
    const one = recordDecision(p, freedom, o, entry, today);
    const claims = (q: Plan) => standingActions(q).filter((a) => a.action.text.startsWith("Claim Social Security"));
    expect(claims(one)).toHaveLength(1);
    const ss = decisionsFor(one, today).find((d) => d.key === "social-security")!;
    const two = recordDecision(one, ss, ss.options.find((x) => x.id === "62")!, entry, new Date(2026, 11, 2));
    expect(claims(two).map((a) => a.record.key)).toEqual(["social-security"]);
  });
});

describe("why a way to draw is suggested", () => {
  it("says what heirs gain over the plan as it is, and what it does to the chance", () => {
    const r = household("retired");
    const { priced, searched } = priceWithSearch(r, today);
    const v = advisorView(r, priced, null, today, searched).items.find((i) => i.decision.key === "drawdown")!;
    const c = confidenceOf(v.evaluated, v.advice, r.objective, true, r.people)!;
    expect(v.advice.recommended).toBe("even-22");
    expect(c.kind).toBe("clear");
    expect(c.text).toMatch(/leaves your heirs about \$1\.4\dM after their tax, \$[\d,]+ more than now\. The chance that needs last to the end is 85%, against 8\d% now/);
  });
});

describe("a charity paid first from pre-tax accounts", () => {
  const h = { rate: 0.25, worked: 0.25, auto: true, inherited: 1_000_000, heirs: 2, income: 100_000 };
  it("saves the others the tax on what it takes, over a share of everything", () => {
    expect(charityFirst(h, 0.1, 4_000_000)).toBeCloseTo(0.25 * (400_000 - 100_000));
    expect(charityFirst(h, 0, 4_000_000)).toBe(0);
    expect(charityFirst(h, 1, 4_000_000)).toBe(0);
    expect(charityFirst(h, 0.5, 9_000_000)).toBeCloseTo(0.25 * 500_000);
  });
});
