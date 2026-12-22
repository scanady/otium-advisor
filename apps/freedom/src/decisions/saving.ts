import { nameOf } from "@kumiren/engine/people";
import { bucketTotals, reachableEarly } from "@kumiren/engine/accounts";
import { ageAt, monthOf, retireMonth } from "@kumiren/engine";
import { estimate, money, percent } from "@kumiren/engine/format";
import { limitsFor } from "@kumiren/engine/limits";
import { federalTax, standardDeduction, type FilingStatus } from "@kumiren/engine/tax";
import { heirsStanding, taxPlan } from "@kumiren/engine/taxplan";
import { stateAt, stateMarginal } from "@kumiren/engine/states";
import { ACCOUNT_KINDS } from "@kumiren/engine/plan";
import { r2 } from "./helpers";
import type { Decision, DecisionContext, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan, today, result: r, timeline: t, nowMonth: nowM, couple, working, early } = ctx;
  const out: Decision[] = [];

  /* --- where saving goes */

  if (plan.savings.detail === "accounts" && working.length) {
    const lim = limitsFor(today.getFullYear());
    const rooms = working.map((p) => {
      const i = plan.people.indexOf(p);
      const age = today.getFullYear() - p.birthYear;
      const own = plan.savings.accounts.filter((a) => a.owner === i);
      // Saving stops when work does: someone who stops partway through the year saves only for the months before.
      const months = Math.max(0, Math.min(12, retireMonth(p) - monthOf(today.getFullYear(), 1)));
      const sum = (kinds: string[]) => own.filter((a) => kinds.includes(a.kind)).reduce((t2, a) => t2 + a.monthlyContribution * months, 0);
      const has = (kinds: string[]) => own.some((a) => kinds.includes(a.kind));
      const catchUp = age >= 60 && age <= 63 ? lim.catchUp60to63 : age >= 50 ? lim.catchUp50 : 0;
      const workplace = has(["401k", "403b", "roth-401k"]) ? Math.max(0, lim.deferral + catchUp - sum(["401k", "403b", "roth-401k"])) : 0;
      const ira = Math.max(0, lim.ira + (age >= 50 ? lim.iraCatchUp50 : 0) - sum(["traditional-ira", "roth-ira"]));
      const hsa = has(["hsa"]) ? Math.max(0, lim.hsaSelf + (age >= 55 ? lim.hsaCatchUp55 : 0) - sum(["hsa"])) : 0;
      return { p, workplace, ira, hsa, total: workplace + ira + hsa };
    });
    const room = rooms.reduce((a, x) => a + x.total, 0);
    const taxable = plan.savings.accounts.filter((a) => a.kind === "brokerage" || a.kind === "cash").reduce((a, x) => a + x.monthlyContribution * 12, 0);
    const bridgeShort = early.length && (reachableEarly(plan.savings) ?? 0) < Math.max(0, Math.max(...early.map((p) => 59.5 - ageAt(p, t.freedom))) * (r.spendingAtFreedom - r.incomeAtFreedom));
    const lines = rooms
      .filter((x) => x.total > 0)
      .map((x) => [x.hsa > 0 && `${money(x.hsa)} HSA`, x.workplace > 0 && `${money(x.workplace)} workplace plan`, x.ira > 0 && `${money(x.ira)} IRA`].filter(Boolean).join(", ") + ` for ${nameOf(x.p, plan.people.indexOf(x.p))}`);
    out.push({
      key: "next-dollar",
      stage: "saving",
      question: "Where should the next dollar of saving go?",
      why: (room > 0 ? `This year's limits leave room of ${lines.join("; ")}.` + (taxable > 0 ? ` ${estimate(taxable)} a year goes to brokerage and cash.` : "") : `You're using every tax-advantaged limit this year (${lim.year} figures).`) + " Whether that room should be Roth or traditional is the next question.",
      advisor: "tax",
      needs: ["savings"],
      after: ["freedom-date", "bridge-59"],
      provisional: null,
      priced: false,
      options: [
        {
          id: "order",
          label: "Match, HSA, workplace plan, IRA, then brokerage",
          detail: "Take every employer match first, then fill the HSA, the workplace plan and IRAs before saving in a regular account.",
          actions: room > 0 ? [{ text: `Fill tax-advantaged room before brokerage: ${lines.join("; ")}`, who: "you", dueDays: 30 }] : [],
        },
        { id: "bridge", label: "Brokerage first, for the years before 59½", detail: "After any match, save in a regular account you can reach before 59½." },
        { id: "keep", label: "Keep the split as it is", detail: "", current: true },
      ],
      advise: () =>
        bridgeShort
          ? { recommended: "bridge", reason: "You'll need money you can reach before 59½, and brokerage is short of that. Take any employer match, then send the rest to brokerage until the bridge is built.", flip: "Once the bridge is full, switch to filling tax-advantaged room." }
          : room > 0
            ? { recommended: "order", reason: "Money in an HSA, workplace plan or IRA grows without yearly tax on its gains, and an HSA is never taxed at all when spent on health care.", flip: "If you'll need the money before 59½ and brokerage is thin, build that first." }
            : { recommended: "keep", reason: "Every tax-advantaged limit is already in use; more saving goes to brokerage.", flip: null },
      basisOf: (c) => JSON.stringify([c.plan.savings.accounts.map((a) => [a.kind, a.owner, r2(a.monthlyContribution)]), c.today.getFullYear()]),
      revisitMonths: 12,
    });
  }

  const contributing = plan.savings.detail === "accounts" ? plan.savings.accounts.filter((x) => x.monthlyContribution > 0 && ["401k", "403b", "457b", "roth-401k", "traditional-ira", "roth-ira"].includes(x.kind) && x.owner !== "joint" && !!plan.people[x.owner] && retireMonth(plan.people[x.owner]) > nowM) : [];
  if (contributing.length) {
    const buckets = bucketTotals(plan.savings);
    const bucketSum = Object.values(buckets).reduce((a, b) => a + b, 0);
    // Mostly taxed on the way out: the choice matters more.
    const preTaxHeavy = bucketSum > 0 && buckets["pre-tax"] / bucketSum >= 0.7;
    const baseYear = today.getFullYear();
    const status: FilingStatus = couple ? "joint" : "single";
    const nowTaxable = plan.tax.taxableNow;
    const inflation = plan.assumptions.inflation;
    // Rates on the next dollar, federal bracket plus the home state's rate, now and in the years you draw on pre-tax money.
    const nowAgi = nowTaxable === null ? 0 : nowTaxable + standardDeduction(status, 0, baseYear);
    const now =
      nowTaxable === null
        ? null
        : federalTax({ status, year: baseYear, baseYear, inflation, ordinary: nowAgi, socialSecurity: 0, gains: 0, aged: 0 }).bracket + stateMarginal(stateAt(plan, nowM), plan, nowAgi, { year: baseYear, baseYear, inflation, status });
    const ledger = taxPlan(plan, today);
    const drawn = ledger.years.filter((y) => y.fromPreTax + y.converted > 0);
    const weight = drawn.reduce((s, y) => s + y.fromPreTax + y.converted, 0);
    const later =
      weight > 0
        ? drawn.reduce((s, y) => s + (y.bracket + stateMarginal(y.home, plan, y.agi, { year: y.year, baseYear, inflation, status: y.status })) * (y.fromPreTax + y.converted), 0) / weight
        : 0.12;
    const rothNow = contributing.filter((x) => ACCOUNT_KINDS[x.kind].bucket === "roth").reduce((s, x) => s + x.monthlyContribution, 0);
    const allIn = contributing.reduce((s, x) => s + x.monthlyContribution, 0);
    const over50 = plan.people.some((p) => baseYear - p.birthYear >= 50 && retireMonth(p) > nowM);
    out.push({
      key: "contribution-type",
      stage: "saving",
      question: "Should new saving go in as Roth or traditional?",
      why:
        `Traditional saves tax now at your current rate and pays it later at the rate you'll have in freedom; Roth is the reverse. ` +
        (now !== null ? `Your federal and state rate on the next dollar is ${percent(now)} now; drawing on pre-tax savings, the plan puts it at about ${percent(later)} in freedom, year by year, in the state you'll live in then.` : `The plan puts your federal and state rate at about ${percent(later)} in freedom; it needs this year's taxable income (on the figures step) to compare.`) +
        ` ${percent(rothNow / (allIn || 1))} of what you put in now goes to Roth.`,
      advisor: "tax",
      needs: ["savings"],
      after: ["freedom-date"],
      provisional: null,
      priced: false,
      options: [
        { id: "traditional", label: "Traditional (pre-tax)", detail: "Lower tax now; taxed as income when you draw it.", actions: [{ text: "Set new workplace contributions to traditional (pre-tax), and check whether a traditional IRA contribution is deductible for you", who: "you", dueDays: 30 }] },
        { id: "roth", label: "Roth", detail: "Taxed now; tax-free later, no required withdrawals, and tax-free to heirs.", actions: [{ text: "Set new workplace contributions to Roth, and use a Roth IRA (or a backdoor Roth if your income is over the limit)", who: "you", dueDays: 30 }] },
        { id: "split", label: "Half and half", detail: "Hedges against not knowing future tax rates.", actions: [{ text: "Split new workplace contributions between Roth and traditional", who: "you", dueDays: 30 }] },
        { id: "keep", label: "Keep the split as it is", detail: "", current: true },
      ],
      advise: () => {
        if (now === null) return { recommended: null, reason: "Enter this year's taxable income on the figures step (last year's Form 1040, line 15, is a good guide) to compare your bracket now with later.", flip: null };
        const gap = now - later;
        const extra = over50 ? " From 2026, catch-up contributions must be Roth if last year's wages from that employer were over $150,000." : "";
        // Pre-tax money the plan never spends is taxed at the heirs' rate, not at the household's rate in freedom.
        const heirs = heirsStanding(r.heirsTax);
        const heirsRate = r.heirsTax.rate;
        if (heirs.material && heirsRate >= now + 0.02) {
          const left = `On today's path about ${estimate(r.heirsTax.inherited)} of pre-tax money is never spent and passes to heirs, who would pay about ${percent(heirsRate)} on it; you pay ${percent(now)} now.`;
          const flipHeirs = "If the plan comes to spend its pre-tax money, or your heirs' incomes are lower than assumed (on Goals, under what you want left at the end), compare your own rate now and later instead.";
          if (gap >= 0.03) return { recommended: "split", reason: `${left} Against that, what you do spend would be taxed at about ${percent(later)} later, less than now, so splitting covers both.${extra}`, flip: flipHeirs };
          return { recommended: "roth", reason: `${left} Roth money passes to them untaxed.${extra}`, flip: flipHeirs };
        }
        if (gap >= 0.03) return { recommended: "traditional", reason: `You'd save ${percent(now)} now on money taxed at about ${percent(later)} later.${extra}`, flip: "If you expect tax rates to rise, or want tax-free money for heirs, some Roth still hedges." };
        if (gap <= -0.01) return { recommended: "roth", reason: `Your bracket now (${percent(now)}) is at or below what you'd pay later (about ${percent(later)}), so paying the tax now costs less.${extra}`, flip: "If your income drops before freedom, traditional may win again." };
        return { recommended: "split", reason: `Your bracket now (${percent(now)}) and later (about ${percent(later)}) are close; splitting keeps choices open in freedom.${extra}`, flip: "A big change in income or tax law tips it one way." };
      },
      urgency: preTaxHeavy ? "later" : undefined,
      questions: preTaxHeavy ? ["Should new contributions go to Roth instead of traditional?", "How much should we convert to Roth before required withdrawals start?"] : undefined,
      basisOf: ({ plan: p }) => JSON.stringify([p.tax.taxableNow === null ? null : r2(p.tax.taxableNow), p.tax.homes, p.tax.stateRate, p.savings.accounts.map((x) => [x.kind, r2(x.monthlyContribution)]), p.tax.heirsRateAuto ? [p.tax.heirCount, p.tax.heirIncome] : p.tax.heirsRate]),
      revisitMonths: 12,
    });
  }

  return out;
}

export const saving: StageModule = {
  id: "saving", title: "Where saving goes", heading: "Where the next dollar goes", lead: "Tax-advantaged room first, in the right order, so your saving works as hard as it can.",
  decide,
};
