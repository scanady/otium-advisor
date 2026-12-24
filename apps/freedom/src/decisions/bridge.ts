import { reachableEarly } from "@kumiren/engine/accounts";
import { ageAt, monthAtAge, resolveWhen } from "@kumiren/engine";
import { ageLabel, estimate, money, monthLabel } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { type Plan } from "@kumiren/engine/plan";
import { r2, setBaseline } from "./helpers";
import type { Decision, DecisionContext, Option, StageModule } from "./types";

/** The years until everyone is 59½, and what the plan takes from savings in them (its yearly rows, one-off purchases included), to the nearest thousand. */
const bridgeOf = ({ early, result: r, timeline: t }: DecisionContext) => {
  if (!early.length) return { years: 0, bridge: 0 };
  const years = Math.max(...early.map((p) => 59.5 - ageAt(p, t.freedom)));
  const until = Math.max(t.freedom, t.start) + Math.max(0, years * 12);
  let bridge = 0;
  for (const row of r.onPlan.years) {
    const from = Math.max(row.year * 12, t.freedom, t.start);
    const months = row.year * 12 + 12 - from;
    if (months > 0) bridge += Math.max(0, row.withdrawals) * Math.min(1, Math.max(0, until - from) / months);
  }
  return { years, bridge: Math.round(bridge / 1_000) * 1_000 };
};

function decide(ctx: DecisionContext): Decision[] {
  const { plan, timeline: t, nowMonth: nowM, early } = ctx;
  const out: Decision[] = [];

  /* --- bridge to 59½ and 65 */

  const { years, bridge } = bridgeOf(ctx);
  if (bridge > 0) {
    const reachable = reachableEarly(plan.savings);
    const short = reachable === null ? null : Math.max(0, bridge - reachable);
    const at55 = early.filter((p) => p.retireAge >= 55);
    const yearsToGo = Math.max(0, (t.freedom - nowM) / 12);
    const options: Option[] = [];
    options.push({
      id: "brokerage",
      label: "Build the bridge in brokerage and cash",
      detail: short === null ? "Saving beyond retirement accounts goes to a regular account you can reach any time." : short > 0 ? `${estimate(short)} more there by ${monthLabel(t.freedom)}, about ${estimate(yearsToGo > 0 ? short / (yearsToGo * 12) : short)} a month.` : `Already enough: ${estimate(reachable!)} against ${estimate(bridge)}.`,
      current: short === 0,
      actions: short ? [{ text: `Send about ${estimate(yearsToGo > 0 ? short / (yearsToGo * 12) : short)} a month of new saving to brokerage until ${monthLabel(t.freedom)}`, who: "you", dueDays: 30 }] : [],
    });
    if (at55.length) {
      options.push({
        id: "rule-55",
        label: "Draw on a workplace plan under the rule of 55",
        detail: `${at55.map((p) => nameOf(p, plan.people.indexOf(p))).join(" and ")} leave${at55.length === 1 ? "s" : ""} work at 55 or later, so that employer's 401(k) or 403(b) can pay out without the penalty. Money rolled to an IRA loses this.`,
        actions: [{ text: "Ask the 401(k) provider to confirm penalty-free withdrawals after separating at 55, and keep the money in the plan", who: "planner", dueDays: 180 }],
      });
    }
    options.push({
      id: "72t",
      label: "Equal payments from an IRA (72(t))",
      detail: "Fixed yearly withdrawals without the penalty, but they must continue for five years or until 59½, whichever is later.",
      actions: [{ text: "Ask a tax advisor to size a 72(t) schedule and its rules", who: "tax", dueDays: 180 }],
    });
    out.push({
      key: "bridge-59",
      stage: "bridge",
      question: "How will you reach your money before 59½?",
      why: `${early.map((p) => nameOf(p, plan.people.indexOf(p))).join(" and ")} will be under 59½ at freedom: about ${Math.ceil(years)} ${Math.ceil(years) === 1 ? "year" : "years"} in which the plan takes about ${estimate(bridge)} from savings. Retirement accounts generally charge 10% on top of tax before then.`,
      advisor: "tax",
      needs: ["savings", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: false,
      options,
      advise: () => {
        if (short === null) return { recommended: "brokerage", reason: "Enter savings account by account to see how much you can already reach early.", flip: null };
        if (short === 0) return { recommended: "brokerage", reason: `Brokerage and cash already hold ${estimate(reachable!)}, enough for the ${estimate(bridge)} bridge.`, flip: null };
        if (yearsToGo >= 3) return { recommended: "brokerage", reason: `There are ${Math.floor(yearsToGo)} years to build the missing ${estimate(short)}, and money in brokerage stays flexible.`, flip: at55.length ? "If redirecting saving costs you an employer match, the rule of 55 is the next best." : "A 72(t) schedule is the fallback, but it's rigid." };
        if (at55.length) return { recommended: "rule-55", reason: `Only ${Math.floor(yearsToGo)} years remain to build ${estimate(short)} in brokerage; the rule of 55 reaches the workplace plan directly.`, flip: "Keep the money in that employer's plan; rolling it to an IRA ends the exception." };
        return { recommended: "72t", reason: `Only ${Math.floor(yearsToGo)} years remain to build ${estimate(short)} in brokerage.`, flip: "Working part-time for the first years can shrink the bridge instead." };
      },
      urgency: short !== null && short > 0 ? "now" : "soon",
      questions: [
        "How much should we hold in regular brokerage or cash to bridge to 59½?",
        "Do the rule of 55, a 457(b), or substantially equal periodic payments apply to us?",
      ],
      basisOf: (c) => JSON.stringify([c.plan.people.map((x) => x.retireAge), r2(reachableEarly(c.plan.savings) ?? -1), r2(bridgeOf(c).bridge)]),
      revisitMonths: 12,
    });
  }

  // Someone already 65 or older is on Medicare: the years before it are behind them.
  const before = plan.people.filter((p) => p.retireAge < 65 && ageAt(p, nowM) < 65);
  if (before.length) {
    const health = plan.baseline.find((b) => b.id === "health-before-medicare");
    const on = !!health?.enabled && health.amount > 0;
    // A health goal of your own already pays for cover; the built-in estimate on top would count it twice.
    // Only yearly health costs that start before the last of you turns 65 stand in for cover until Medicare.
    const lastAt65 = Math.max(...plan.people.map((p) => monthAtAge(p, 65)));
    const own = plan.goals.filter((g) => g.category === "health" && g.amount > 0 && g.frequency === "recurring" && resolveWhen(g.start, plan.people, t.freedom) < lastAt65);
    out.push({
      key: "health-bridge",
      stage: "bridge",
      question: "How will you cover health care until Medicare?",
      why: `${before.map((p) => `${nameOf(p, plan.people.indexOf(p))} stops working at ${ageLabel(p.retireAge)}`).join(" and ")}; Medicare starts at 65. Marketplace premium help depends on the income you report, so how you draw money changes the price.`,
      advisor: "insurance",
      needs: ["spending"],
      after: ["freedom-date"],
      provisional: "The premium help you'd get depends on taxable income each year, which the plan can't see yet.",
      priced: true,
      options: [
        {
          id: "marketplace",
          label: "Marketplace or private cover",
          asks: "Buy marketplace or private cover until Medicare",
          detail: `Plan on ${money(health?.amount ?? 14_000)} a year each until 65, then replace it with real quotes.`,
          apply: (p) => setBaseline(p, "health-before-medicare", true),
          current: on,
          actions: [{ text: `Price marketplace cover at your expected income, six months before ${monthLabel(t.freedom)}`, who: "insurance", dueDays: Math.max(30, Math.round(((t.freedom - nowM - 6) * 30.4))) }],
        },
        ...(own.length
          ? [
              {
                id: "own-goal",
                label: `Your own health goal${own.length > 1 ? "s" : ""}`,
                detail: `${own.map((g) => `"${g.name.trim() || "Unnamed goal"}"`).join(" and ")} already pays for cover; the plan drops its own estimate so it isn't counted twice.`,
                apply: (p: Plan) => setBaseline(p, "health-before-medicare", false),
                current: !on,
              },
            ]
          : []),
        {
          id: "employer",
          label: "Retiree cover from an employer",
          detail: "An employer keeps covering you after you leave; the plan drops its estimate.",
          apply: (p) => setBaseline(p, "health-before-medicare", false),
          current: !on && !own.length,
          actions: [{ text: "Get the retiree health terms and cost in writing from the employer", who: "you", dueDays: 60 }],
        },
      ],
      advise: (ev) => {
        const m = ev.find((e) => e.option.id === "employer")?.metrics;
        const k = ev.find((e) => e.option.id === "marketplace")?.metrics;
        const pts = m && k ? Math.round((m.coreOnPlan - k.coreOnPlan) * 100) : null;
        if (own.length)
          return {
            recommended: "own-goal",
            reason: `Your own health goal already pays for cover before Medicare, so the built-in estimate would count it twice. Check the goal covers ${before.length > 1 ? "both of you" : "you"} every year to 65.`,
            flip: "If the goal covers something else (dental, care), keep the built-in estimate as well.",
          };
        return {
          recommended: "marketplace",
          reason: "Unless an employer has promised retiree cover in writing, plan on buying it. It's one of the largest costs of stopping before 65.",
          flip: pts !== null && pts > 0 ? `If an employer covers you, dropping the estimate adds about ${pts} ${pts === 1 ? "point" : "points"} to how much of the core your plan funds.` : null,
        };
      },
      urgency: on ? "soon" : "now",
      questions: ["What would marketplace or private cover cost for us at our expected income?", "How much can we lower premiums by managing taxable income in those years?"],
      basisOf: ({ plan: p }) => JSON.stringify([p.people.map((x) => x.retireAge), p.baseline.find((b) => b.id === "health-before-medicare")?.enabled]),
      revisitMonths: 12,
    });
  }

  return out;
}

export const bridge: StageModule = {
  id: "bridge", title: "To 59½ and 65", heading: "Bridge the early years", lead: "Retirement accounts charge a penalty before 59½, and Medicare starts at 65. Decide how you'll cover the years before.",
  decide,
};
