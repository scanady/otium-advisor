import { nameOf } from "@kumiren/engine/people";
import { accountLabel } from "@kumiren/engine/accounts";
import { downsizeOf } from "@kumiren/engine/assets";
import { TIER_LABEL, freedomMonth, retireMonth, monthAtAge, socialSecurityFactor } from "@kumiren/engine";
import { ageLabel, estimate, money, monthLabel, percent, rate } from "@kumiren/engine/format";
import { named } from "./narrative";
import { PRESET_KEYS, matchingPreset, sameNumber } from "./presets";
import {
  BASELINE_INFO,
  PRIORITIES,
  assetLabel,
  goalInSentence,
  incomeLabel,
  policyLabel,
  type Asset,
  type BaselineCost,
  type BaselineId,
  type Goal,
  type IncomeStream,
  type Plan,
  type Priority,
  type Until,
  type When,
} from "@kumiren/engine/plan";

/* Plain-language differences between two versions of a plan (What if, Check-in). */

const HEALTH: BaselineId[] = ["health-before-medicare", "health-medicare"];

function baselineAmount(b: BaselineCost): string {
  return BASELINE_INFO[b.id].unit === "share" ? `${rate(b.amount)} of spending` : `${money(b.amount)} a person`;
}
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

type SocialSecurity = Extract<IncomeStream, { kind: "social-security" }>;
const isSocialSecurity = (i: IncomeStream): i is SocialSecurity => i.kind === "social-security";

const FIELD_LABEL: Record<(typeof PRESET_KEYS)[number], string> = {
  returnBefore: "Return while saving",
  returnAfter: "Return in freedom",
  volatilityBefore: "Swings while saving",
  volatilityAfter: "Swings in freedom",
  inflation: "Inflation",
};

function whenText(w: When | Until, p: Plan): string {
  switch (w.type) {
    case "end":
      return "for life";
    case "freedom":
      return "at freedom";
    case "retire":
      return `when ${p.people[w.person] ? nameOf(p.people[w.person], w.person) : "they"} stops working`;
    case "all-retired":
      return "once you've both stopped working";
    case "year":
      return `in ${w.year}`;
    case "age":
      return `at ${p.people[w.person] ? nameOf(p.people[w.person], w.person) : "their"}'s ${ageLabel(w.age)}`;
  }
}

function legacyText(l: Plan["legacy"]): string {
  return l.mode === "preserve" ? "living off the returns" : l.mode === "target" ? `leaving ${money(l.target)}` : "spending it all";
}


/**
 * What a change asks of the household, in one short line read before any figure: years of work, saving, and what goes from
 * the goals ("You both work 7½ years longer, and save $3,400 a month more"). Null when it asks none of these.
 */
export function asksOf(plan: Plan, s: Plan, goalsOnly = false): string | null {
  const parts: string[] = [];
  /* `goalsOnly`: where columns already say the date and the saving. */
  const years = (n: number) => { const text = ageLabel(Math.abs(n)); return `${text} ${text === "1" ? "year" : "years"} ${n > 0 ? "longer" : "less"}`; };
  const shifts = s.people.map((p, i) => p.retireAge - (plan.people[i]?.retireAge ?? p.retireAge));
  const one = s.people.length === 1;
  if (goalsOnly) shifts.length = 0;
  if (!one && shifts.length > 0 && shifts[0] !== 0 && shifts.every((n) => Math.abs(n - shifts[0]) < 0.01)) parts.push(`you both work ${years(shifts[0])}`);
  else shifts.forEach((n, i) => { if (n !== 0) parts.push(`${one ? "you work" : `${nameOf(s.people[i], i)} works`} ${years(n)}`); });
  const more = s.savings.monthlyContribution - plan.savings.monthlyContribution;
  if (!goalsOnly && Math.abs(more) >= 1) parts.push(`save ${estimate(s.savings.monthlyContribution)} a month (${estimate(Math.abs(more))} ${more > 0 ? "more" : "less"})`);
  const cost = (g: Goal | undefined) => (g ? g.amount * g.count : 0);
  const cut = plan.goals.filter((g) => cost(s.goals.find((x) => x.id === g.id)) < cost(g));
  const gone = cut.filter((g) => cost(s.goals.find((x) => x.id === g.id)) === 0);
  if (cut.length) {
    const some = gone.length === cut.length ? gone : cut;
    const what = named(some.map((g) => goalInSentence(g.name)), 3);
    // By how much, where the line stands on its own: what repeats by the year, what is bought once.
    const less = (once: boolean) => cut.filter((g) => (g.frequency === "once") === once).reduce((n, g) => n + (cost(g) - cost(s.goals.find((x) => x.id === g.id))) / (once ? 1 : Math.max(1, g.everyYears)), 0);
    const [yearly, single] = [less(false), less(true)];
    const amount = [yearly >= 1 ? `${estimate(yearly)} a year less` : null, single >= 1 ? `${estimate(single)} less once` : null].filter(Boolean).join(", and ");
    parts.push(`${some === gone ? "leave out" : "spend less on"} ${what}${amount ? ` (about ${amount})` : ""}`);
  }
  if (!parts.length) return null;
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** When the others of you stop, after the first: a freedom date is one person's, so the rest are said beside it. Null when nobody works past it. */
export function othersStop(s: Plan): string | null {
  const first = freedomMonth(s);
  const later = s.people.flatMap((p, i) => (retireMonth(p) > first ? [`${nameOf(p, i)} ${monthLabel(retireMonth(p))}`] : []));
  return later.length ? later.join(", ") : null;
}

/** Plain sentences for everything that differs between `plan` and `s`. */
export function describeChanges(plan: Plan, s: Plan): string[] {
  const out: string[] = [];

  s.people.forEach((p, i) => {
    const was = plan.people[i];
    if (was && p.retireAge !== was.retireAge) out.push(`${nameOf(p, i)} stops working at ${ageLabel(p.retireAge)} instead of ${ageLabel(was.retireAge)} (${monthLabel(monthAtAge(p, p.retireAge))}).`);
    if (was && p.workIncome !== was.workIncome) out.push(`${nameOf(p, i)}'s take-home pay while still working: ${money(p.workIncome)} a year instead of ${money(was.workIncome)}.`);
  });
  if (s.savings.monthlyContribution !== plan.savings.monthlyContribution) {
    out.push(`Saving ${money(s.savings.monthlyContribution)} a month instead of ${money(plan.savings.monthlyContribution)}.`);
  }

  for (const inc of s.income) {
    const was = plan.income.find((i) => i.id === inc.id);
    if (!was) {
      out.push(`${incomeLabel(inc, s.people)} added.`);
    } else if (isSocialSecurity(inc) && isSocialSecurity(was)) {
      if (inc.claimAge !== was.claimAge) {
        const who = s.people[inc.person] ? nameOf(s.people[inc.person], inc.person) : "Someone";
        out.push(
          `${who} claims Social Security at ${inc.claimAge} instead of ${was.claimAge}: ${estimate(inc.amount * socialSecurityFactor(inc.claimAge))} a year instead of ${estimate(was.amount * socialSecurityFactor(was.claimAge))}.`,
        );
      }
    } else if (differs(inc, was)) {
      out.push(`${incomeLabel(inc, s.people)} changes.`);
    }
  }
  for (const inc of plan.income) if (!s.income.some((i) => i.id === inc.id)) out.push(`${incomeLabel(inc, plan.people)} left out.`);

  const legacyChanged = s.legacy.mode !== plan.legacy.mode || (s.legacy.mode === "target" && s.legacy.target !== plan.legacy.target);
  if (legacyChanged) out.push(`What you leave: ${legacyText(s.legacy)} instead of ${legacyText(plan.legacy)}.`);
  if (s.legacy.mode === "target" && s.legacy.countAssets !== plan.legacy.countAssets) {
    out.push(s.legacy.countAssets ? "Your home and other assets count toward what you leave." : "Only savings count toward what you leave, not your home and other assets.");
  }

  out.push(...assetChanges(plan, s), ...policyChanges(plan, s));
  /** Goals that buy or keep up a downsize's next home: the downsize sentence covers them. */
  const replacement = new Set([...plan.assets, ...s.assets].filter((a) => a.replaces).map((a) => a.id));
  const covered = (g: Goal) => !!g.asset && replacement.has(g.asset);

  const amountOnly: Record<Priority, { goal: Goal; was: Goal }[]> = { need: [], want: [], wish: [] };
  for (const was of plan.goals) {
    const g = s.goals.find((x) => x.id === was.id);
    if (covered(was)) continue;
    if (!g) {
      out.push(`${was.name} left out.`);
      continue;
    }
    if (!differs(g, was)) continue;
    const { amount: a, ...rest } = g;
    const { amount: b, ...restWas } = was;
    if (a !== b && !differs(rest, restWas)) {
      amountOnly[g.priority].push({ goal: g, was });
      continue;
    }
    if (a !== b) out.push(`${g.name}: ${money(a)} instead of ${money(b)}.`);
    if (differs(g.start, was.start)) out.push(`${g.name} starts ${whenText(g.start, s)} instead of ${whenText(was.start, plan)}.`);
    if (differs(g.end, was.end)) out.push(`${g.name} runs ${whenText(g.end, s)} instead of ${whenText(was.end, plan)}.`);
    if (g.priority !== was.priority) out.push(`${g.name} becomes a ${g.priority} instead of a ${was.priority}.`);
    if (g.count !== was.count) out.push(`${g.name}: ${g.count} instead of ${was.count}.`);
    if (g.frequency !== was.frequency) out.push(`${g.name} is ${g.frequency === "once" ? "a one-time cost" : "a recurring cost"} instead of ${was.frequency === "once" ? "a one-time cost" : "a recurring cost"}.`);
    if (g.frequency === "recurring" && was.frequency === "recurring" && g.everyYears !== was.everyYears) out.push(`${g.name} repeats every ${g.everyYears} ${g.everyYears === 1 ? "year" : "years"} instead of every ${was.everyYears}.`);
    if (g.growth !== was.growth) out.push(`${g.name} grows ${g.growth === undefined ? "at the usual rate" : `${rate(g.growth)} a year faster than prices`} instead of ${was.growth === undefined ? "at the usual rate" : `${rate(was.growth)} a year faster than prices`}.`);
    if (g.name !== was.name) out.push(`${was.name} is now ${g.name}.`);
  }
  for (const g of s.goals) if (!plan.goals.some((x) => x.id === g.id) && !covered(g)) out.push(`${g.name} added.`);
  for (const p of PRIORITIES) {
    const list = amountOnly[p];
    const ratios = list.map(({ goal, was }) => goal.amount / (was.amount || 1));
    if (list.length >= 2 && ratios.every((r) => Math.abs(r - ratios[0]) < 1e-6)) {
      out.push(`${TIER_LABEL[p]} cost ${percent(ratios[0])} of what you planned.`);
    } else {
      for (const { goal, was } of list) out.push(`${goal.name}: ${money(goal.amount)} instead of ${money(was.amount)}.`);
    }
  }

  const marketKeys = PRESET_KEYS.filter((k) => !sameNumber(s.assumptions[k], plan.assumptions[k]));
  if (marketKeys.length) {
    const now = matchingPreset(s.assumptions);
    const was = matchingPreset(plan.assumptions);
    if (now && was) out.push(`${now.label} market assumptions instead of ${was.label}.`);
    else for (const k of marketKeys) out.push(`${FIELD_LABEL[k]} ${rate(s.assumptions[k])} instead of ${rate(plan.assumptions[k])}.`);
  }
  // A rate the plan works out for itself moves whenever the accounts do: only a rate someone chose is a change.
  const autoTax = plan.assumptions.withdrawalTaxAuto && s.assumptions.withdrawalTaxAuto;
  if (!autoTax && !sameNumber(s.assumptions.withdrawalTax, plan.assumptions.withdrawalTax)) {
    out.push(`Tax on withdrawals ${rate(s.assumptions.withdrawalTax)} instead of ${rate(plan.assumptions.withdrawalTax)}.`);
  }
  if (!sameNumber(s.assumptions.gainsTax, plan.assumptions.gainsTax)) {
    out.push(`Tax on gains when you sell ${rate(s.assumptions.gainsTax)} instead of ${rate(plan.assumptions.gainsTax)}.`);
  }
  if (!sameNumber(s.assumptions.fees, plan.assumptions.fees)) {
    out.push(`Fees ${rate(s.assumptions.fees)} a year instead of ${rate(plan.assumptions.fees)}.`);
  }

  const health: { now: BaselineCost; was: BaselineCost }[] = [];
  for (const was of plan.baseline) {
    const now = s.baseline.find((b) => b.id === was.id);
    if (!now || !differs(now, was)) continue;
    const label = BASELINE_INFO[was.id].label;
    if (now.enabled !== was.enabled) out.push(`${label} ${now.enabled ? "switched back on" : "switched off"}.`);
    if (now.amount !== was.amount) {
      if (HEALTH.includes(was.id)) health.push({ now, was });
      else out.push(`${label}: ${baselineAmount(now)} instead of ${baselineAmount(was)}.`);
    } else if (now.enabled === was.enabled) out.push(`${label} changes.`);
  }
  const healthRatios = health.map(({ now, was }) => now.amount / (was.amount || 1));
  if (health.length >= 2 && healthRatios.every((r) => Math.abs(r - healthRatios[0]) < 0.01)) {
    out.push(`Health costs at ${percent(healthRatios[0])} of what you planned.`);
  } else {
    for (const { now, was } of health) out.push(`${BASELINE_INFO[now.id].label}: ${baselineAmount(now)} instead of ${baselineAmount(was)}.`);
  }
  if (s.savings.balance !== plan.savings.balance) out.push(`Savings today ${money(s.savings.balance)} instead of ${money(plan.savings.balance)}.`);
  if (s.savings.detail !== plan.savings.detail) {
    out.push(s.savings.detail === "accounts" ? "Savings now tracked account by account." : s.savings.detail === "groups" ? "Savings now tracked in three groups." : "Savings now kept as one total.");
  }
  if (s.savings.detail === "accounts" && plan.savings.detail === "accounts") {
    for (const acct of s.savings.accounts) {
      const a = { ...acct, name: accountLabel(acct, s.people, s.savings.accounts) };
      const was = plan.savings.accounts.find((x) => x.id === a.id);
      if (!was) out.push(`${a.name} added (${money(a.balance)}).`);
      else if (was.balance !== a.balance) out.push(`${a.name}: ${money(a.balance)}, ${a.balance >= was.balance ? "up" : "down"} ${money(Math.abs(a.balance - was.balance))}.`);
      if (was && (was.monthlyContribution !== a.monthlyContribution || was.employerMatch !== a.employerMatch)) {
        out.push(`${a.name}: adding ${money(a.monthlyContribution + a.employerMatch)} a month instead of ${money(was.monthlyContribution + was.employerMatch)}.`);
      }
    }
    for (const a of plan.savings.accounts) if (!s.savings.accounts.some((x) => x.id === a.id)) out.push(`${accountLabel(a, plan.people, plan.savings.accounts)} removed.`);
  }

  if (s.people.length !== plan.people.length) {
    out.push(s.people.length > plan.people.length ? `${nameOf(s.people[s.people.length - 1], s.people.length - 1)} added to the plan.` : "Now planning for one person.");
  }
  s.people.forEach((p, i) => {
    const was = plan.people[i];
    if (!was) return;
    if (p.name.trim() !== was.name.trim()) out.push(`${nameOf(was, i)} is now ${nameOf(p, i)}.`);
    if (p.birthYear !== was.birthYear || p.birthMonth !== was.birthMonth) out.push(`${nameOf(p, i)}'s birth date updated.`);
    if (p.lifeExpectancy !== was.lifeExpectancy) out.push(`Planning through ${nameOf(p, i)}'s ${p.lifeExpectancy} instead of ${was.lifeExpectancy}.`);
    if (p.vision.trim() !== was.vision.trim()) out.push(`${nameOf(p, i)}'s picture of freedom updated.`);
  });
  for (const inc of s.income) {
    const was = plan.income.find((i) => i.id === inc.id);
    if (was && isSocialSecurity(inc) && isSocialSecurity(was) && inc.amount !== was.amount) {
      out.push(`${s.people[inc.person] ? nameOf(s.people[inc.person], inc.person) : "Someone"}'s Social Security at 67: ${money(inc.amount)} a year instead of ${money(was.amount)}.`);
    }
    if (was && inc.kind === "other" && was.kind === "other" && inc.payout !== was.payout) {
      out.push(`${incomeLabel(inc, s.people)} paid ${inc.payout === "once" ? `as a lump sum of ${money(inc.amount)}` : `as payments of ${money(inc.amount)} a year`} instead of ${was.payout === "once" ? "a lump sum" : "payments"}.`);
    }
  }

  return out;
}

/** Assets added, removed, revalued, borrowed against, sold or downsized. */
function assetChanges(plan: Plan, s: Plan): string[] {
  const out: string[] = [];
  for (const a of s.assets) {
    const label = assetLabel(a, s);
    const was = plan.assets.find((x) => x.id === a.id);
    if (!was) {
      // A purchase reads as its goal being added; a downsize's next home as the downsize.
      if (!a.purchaseGoal) out.push(`${label} added (${money(a.value)}).`);
      continue;
    }
    if (a.value !== was.value) out.push(`${label}: worth ${money(a.value)}, ${a.value >= was.value ? "up" : "down"} ${money(Math.abs(a.value - was.value))}.`);
    if (differs(a.loan, was.loan)) {
      if (!a.loan) out.push(`${label}: loan paid off.`);
      else if (!was.loan) out.push(`${label}: loan of ${money(a.loan.balance)} added.`);
      else if (a.loan.balance !== was.loan.balance) out.push(`${label}: ${money(a.loan.balance)} owed instead of ${money(was.loan.balance)}.`);
      else out.push(`${label}: loan terms updated.`);
    }
    if (differs(a.mortgage, was.mortgage)) out.push(a.mortgage ? `${label}: bought with ${percent(a.mortgage.down)} down and a ${a.mortgage.years}-year mortgage at ${rate(a.mortgage.rate)}.` : `${label}: bought in cash.`);
    if (a.income !== was.income) out.push(`${label}: ${money(a.income)} a year of income instead of ${money(was.income)}.`);
    const now = downsizeOf(s, a.id);
    const then = downsizeOf(plan, a.id);
    if (now && differs(now, then)) {
      out.push(`Downsize from ${label} ${whenText(now.when, s)}: a home for ${money(now.price)}, with ${money(now.upkeep)} a year of tax, insurance and upkeep.`);
    } else if (!now && then) {
      out.push(a.sale ? `Sell ${label} ${whenText(a.sale.when, s)} without buying another home.` : `Keep ${label} instead of downsizing.`);
    } else if (!now && differs(a.sale, was.sale)) {
      out.push(a.sale ? `Sell ${label} ${whenText(a.sale.when, s)}${was.sale ? ` instead of ${whenText(was.sale.when, plan)}` : ""}.` : `Keep ${label} instead of selling.`);
    }
    if (differs(a.borrow, was.borrow)) {
      const b = a.borrow;
      if (!b) out.push(`${label}: no reverse mortgage.`);
      else out.push(`${label}: reverse mortgage of ${money(b.amount)}${b.payout === "yearly" ? ` a year for ${b.years} years` : ""}, starting ${whenText(b.when, s)}.`);
    }
    const detail = (x: Asset) => [x.kind, x.owner, x.basis, x.growth, x.sellingCosts, x.depreciated, x.depreciation];
    if (differs(detail(a), detail(was))) out.push(`${label}: details updated.`);
  }
  for (const a of plan.assets) {
    if (!s.assets.some((x) => x.id === a.id) && !a.purchaseGoal) out.push(`${assetLabel(a, plan)} removed.`);
  }
  return out;
}

/** Life insurance added, removed or changed. */
function policyChanges(plan: Plan, s: Plan): string[] {
  const out: string[] = [];
  for (const p of s.policies) {
    const label = policyLabel(p, s.people);
    const was = plan.policies.find((x) => x.id === p.id);
    if (!was) out.push(`${label} added: ${money(p.benefit)}${p.premium ? ` for ${money(p.premium)} a year` : ""}.`);
    else if (p.benefit !== was.benefit) out.push(`${label}: ${money(p.benefit)} of cover instead of ${money(was.benefit)}.`);
    else if (differs(p, was)) out.push(`${label} changes.`);
  }
  for (const p of plan.policies) if (!s.policies.some((x) => x.id === p.id)) out.push(`${policyLabel(p, plan.people)} dropped.`);
  return out;
}
