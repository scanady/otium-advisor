import { nameOf } from "@kumiren/engine/people";
import { ageAt, monthAtAge, socialSecurityFactor } from "@kumiren/engine";
import { ageLabel, estimate } from "@kumiren/engine/format";
import { r2 } from "./helpers";
import { byObjective } from "./objective";
import type { Decision, DecisionContext, Option, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan, timeline: t, nowMonth: nowM, couple } = ctx;
  const out: Decision[] = [];

  /* --- Social Security */

  const ss = plan.income.filter((i): i is Extract<typeof i, { kind: "social-security" }> => i.kind === "social-security" && !!plan.people[i.person]);
  // Past 70, or already claiming, there's no choice left: the claim age stays as it is.
  const settled = (s: (typeof ss)[number]) => {
    const age = ageAt(plan.people[s.person], nowM);
    return age >= 70 || s.claimAge <= age;
  };
  const canChoose = ss.filter((s) => !settled(s));
  if (canChoose.length) {
    const minAge = (s: (typeof ss)[number]) => Math.max(62, Math.ceil(ageAt(plan.people[s.person], nowM)));
    const ages = (s: (typeof ss)[number]) => (settled(s) ? [s.claimAge] : [...new Set([62, 67, 70].map((a) => Math.max(a, minAge(s))))]);
    const claims = Object.fromEntries(ss.map((s) => [s.id, s.claimAge]));
    const combos: Record<string, number>[] = [];
    if (ss.length === 1) for (const a of ages(ss[0])) combos.push({ [ss[0].id]: a });
    else {
      const [x, y] = [...ss].sort((a, b) => b.amount - a.amount);
      const pairs: [number, number][] = [[62, 62], [67, 67], [70, 70], [70, 67], [70, 62]];
      for (const [hi, lo] of pairs) {
        const ax = ages(x).includes(Math.max(hi, minAge(x))) ? Math.max(hi, minAge(x)) : x.claimAge;
        const ay = ages(y).includes(Math.max(lo, minAge(y))) ? Math.max(lo, minAge(y)) : y.claimAge;
        combos.push({ ...claims, [x.id]: ax, [y.id]: ay });
      }
    }
    // The best of every whole age either could claim at, once a worker has looked.
    const found = ctx.free ? { ...claims, ...ctx.free.claims } : null;
    if (found) combos.push(found);
    combos.push(claims);
    const idOf = (c: Record<string, number>) => ss.map((s) => c[s.id]).join("-");
    const seen = new Set<string>();
    const options: Option[] = [];
    const currentId = idOf(claims);
    for (const c of combos) {
      const id = idOf(c);
      if (seen.has(id)) continue;
      seen.add(id);
      const label = ss.map((s) => `${nameOf(plan.people[s.person], s.person)} at ${ageLabel(c[s.id])}`).join(", ");
      options.push({
        id,
        label,
        asks: `Claim Social Security with ${label}`,
        detail:
          ss.map((s) => `${nameOf(plan.people[s.person], s.person)}: ${estimate((s.amount * socialSecurityFactor(c[s.id])) / 12)} a month`).join("; ") +
          (ss.some((s) => monthAtAge(plan.people[s.person], c[s.id]) < t.freedom) ? ". Claimed before freedom, so the plan counts it from freedom: while you work, the earnings test holds most of it back." : ""),
        apply: (p) => ({ ...p, income: p.income.map((i) => (i.kind === "social-security" && c[i.id] !== undefined ? { ...i, claimAge: c[i.id] } : i)) }),
        current: id === currentId,
        ...(found && id === idOf(found) && { basis: "The best we found, trying ages around the usual ones across the market runs." }),
        // A step each: they fall due years apart.
        actions: id === currentId ? [] : ss.filter((s) => !settled(s)).map((s) => ({ text: `Claim Social Security for ${nameOf(plan.people[s.person], s.person)} at ${ageLabel(c[s.id])}, applying about three months before at ssa.gov`, who: "you" as const, dueDays: null })),
      });
    }
    out.push({
      key: "social-security",
      stage: "social-security",
      question: couple && ss.length > 1 ? "When should each of you claim Social Security?" : "When should you claim Social Security?",
      why:
        "Each year of waiting from 62 to 70 raises the benefit, for life and with inflation: 70 pays about 77% more than 62." +
        (couple ? " A spouse can take up to half the other's full-age benefit, once both have claimed. The survivor keeps the larger benefit, so the higher earner's age protects whoever lives longer." : "") +
        ((ctx.result.onPlan.layers.find((l) => l.layer === "needs")?.funded ?? 1) < 0.995 ? " Your savings run short of needs, so money sooner can matter more here than a larger benefit later. Close the shortfall first: it can change this answer." : ""),
      whyIsGeneral: true,
      advisor: "planner",
      needs: ["social-security", "savings", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options,
      advise: byObjective,
      urgency: ss.some((s) => s.claimAge < 70) ? "later" : undefined,
      leverId: "ss-70",
      questions: ["Which of us should claim first, and when?", "How does our claiming order affect the survivor's income?"],
      basisOf: ({ plan: p }) => JSON.stringify([p.income.filter((i) => i.kind === "social-security").map((i) => [i.id, r2(i.amount), i.kind === "social-security" ? i.claimAge : 0]), p.people.map((x) => [x.lifeExpectancy, x.retireAge])]),
      revisitMonths: 12,
    });
  }

  return out;
}

export const socialSecurity: StageModule = {
  id: "social-security", title: "Social Security", heading: "When each of you claims", lead: "A lifelong, inflation-protected income, and for a couple, a survivor's income too. Timing changes it by more than a third.",
  decide,
};
