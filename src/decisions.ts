import { bucketTotals, reachableEarly, syncTotals } from "./accounts";
import { removeGoal } from "./assets";
import {
  ageAt,
  availableLevers,
  earlyDeathCheck,
  LEVER_RUNS,
  monthAtAge,
  monthOf,
  project,
  resolveWhen,
  retireMonth,
  shiftRetirement,
  socialSecurityFactor,
  SURVIVOR_SPENDING,
  type Advisor,
} from "./engine";
import { blocking, checkFigures, isoDay, listFigures, materiality, type Check, type FigureKind } from "./figures";
import { ageLabel, duration, money, monthLabel, percent, rate } from "./format";
import { limitsFor } from "./limits";
import { federalTax, rmdAge, standardDeduction, type FilingStatus } from "./tax";
import { EQUITY_PREMIUM, freedomMarkets } from "./investing";
import { startingBalances, taxPlan } from "./taxplan";
import { STATES, stateAt, stateMarginal, stateName, stateRules } from "./states";
import {
  ACCOUNT_KINDS,
  ASSUMPTION_PRESETS,
  defaultBaseline,
  newId,
  PRIORITY_LABEL,
  type ActionItem,
  type BaselineId,
  type DecisionMetrics,
  type DecisionRecord,
  type Guardrail,
  type Objective,
  type Residence,
  type PersonIndex,
  type Plan,
  type Priority,
  type Vote,
} from "./plan";

/*
 * The decisions a household works through with an advisor, in the order they depend on each
 * other. Each one offers options, prices them with the projection where it can, recommends one
 * against the household's objective, and says what would change that answer. A recorded decision
 * keeps what it rested on, so the app can say when it's worth another look.
 */

export type StageId = "basics" | "goals" | "freedom" | "bridge" | "saving" | "social-security" | "withdrawals" | "investing" | "legacy";

export const STAGES: { id: StageId; title: string; heading: string; lead: string }[] = [
  { id: "basics", title: "The basics", heading: "Cover the basics first", lead: "Cash for surprises, protection if one of you dies early, care late in life, and the documents that say what you want. None of it is exciting; all of it comes first." },
  { id: "goals", title: "Goals", heading: "Agree what the plan pays for", lead: "Where you see a goal differently, settle the priority the plan should use. Each choice shows what it does to the rest." },
  { id: "freedom", title: "Freedom date", heading: "When, and what it takes", lead: "The date and the saving rate are two ends of one rope. Pick the pair you'll live with." },
  { id: "bridge", title: "To 59½ and 65", heading: "Bridge the early years", lead: "Retirement accounts charge a penalty before 59½, and Medicare starts at 65. Decide how you'll cover the years before." },
  { id: "saving", title: "Where saving goes", heading: "Where the next dollar goes", lead: "Tax-advantaged room first, in the right order, so your saving works as hard as it can." },
  { id: "social-security", title: "Social Security", heading: "When each of you claims", lead: "A lifelong, inflation-protected income, and for a couple, a survivor's income too. Timing changes it by more than a third." },
  { id: "withdrawals", title: "Withdrawals and tax", heading: "How you draw it down, and what tax takes", lead: "The order you spend accounts in, and whether to move pre-tax money to Roth in low-tax years, can change your lifetime tax by tens of thousands. Each option is worked out year by year." },
  { id: "investing", title: "Investing", heading: "What to plan on, what to hold, and when to spend less", lead: "The market outlook the plan rests on, how much is in stocks once you stop working, what you pay to invest, and whether you'll trim wants after a bad run." },
  { id: "legacy", title: "Home and legacy", heading: "The home, and what you leave", lead: "Where you'll live, what you'll buy, and how much you mean to pass on." },
];

export interface OptionAction {
  text: string;
  who: Advisor;
  /** Days from today; null for no deadline. */
  dueDays: number | null;
}

export interface Option {
  id: string;
  label: string;
  detail: string;
  /** The plan with this option taken; omitted when it changes no figure (only actions follow). */
  apply?: (plan: Plan) => Plan;
  /** What the plan does today. */
  current?: boolean;
  /** Said alongside the recommendation when this option is the one recommended. */
  caveat?: string;
  /** Why this option can't be the recommendation (e.g. more saving than you said you can manage). */
  ruledOut?: string;
  actions?: OptionAction[];
}

export interface Evaluated {
  option: Option;
  /** Null for an option the projection doesn't price, or while the figures are still running. */
  metrics: DecisionMetrics | null;
}

export interface Advice {
  /** The recommended option; null when it's for you alone to answer. */
  recommended: string | null;
  reason: string;
  /** What would change the answer. */
  flip: string | null;
}

export interface Decision {
  key: string;
  stage: StageId;
  question: string;
  /** Why it matters, in this plan's numbers. */
  why: string;
  advisor: Advisor;
  /** Kinds of figure it rests on: unresolved checks on them hold it up. */
  needs: readonly FigureKind[];
  /** Keys (or key prefixes, e.g. "goal-priority") of decisions that come first. */
  after: string[];
  /** Why the answer may change once the projection can see more; null when it can't. */
  provisional: string | null;
  /** True when options are priced by the projection. */
  priced: boolean;
  options: Option[];
  advise: (ev: Evaluated[], obj: Objective) => Advice;
  /** The inputs it rests on, as text; when this changes, the decision is worth another look. */
  basisOf: (plan: Plan) => string;
  /** Look again after this many months even if nothing has changed; null for never. */
  revisitMonths: number | null;
}

/* ------------------------------------------------------------- metrics */

/** An option's figures: the projection charges its own worked-out tax and says what heirs receive. */
export function decisionMetrics(plan: Plan, today: Date = new Date(), runs = LEVER_RUNS): DecisionMetrics {
  const r = project(plan, { today, runs, skipEarliest: true });
  return { fundedRatio: r.fundedRatio, lasts: r.odds.lasts, needsLast: r.odds.needsLast, freedom: r.timeline.freedom, legacy: r.toHeirs, cutShare: r.odds.cutShare, taxRate: r.taxRate };
}

/* ----------------------------------------------------------- the objective */

const SAME_SHARE = 0.01;

const safe = (m: DecisionMetrics, obj: Objective) => m.needsLast >= obj.needsSafe - 1e-9;
const funded = (m: DecisionMetrics) => Math.min(1, m.fundedRatio);

/**
 * Shares are compared in whole-point bands, so near-ties count as ties and the order stays
 * transitive (a pairwise "within a point" test isn't: a≈b and b≈c while a≠c).
 */
const band = (x: number) => Math.round(x / SAME_SHARE);
const differs = (x: number, y: number) => band(x) !== band(y);

/**
 * Negative when `a` is better: needs safe in at least the objective's share of market histories;
 * then (if neither is) the higher chance needs last; then the most of everything funded; then the
 * earliest freedom; then the money lasting more often; then the most left for heirs after tax.
 */
export function compareMetrics(a: DecisionMetrics, b: DecisionMetrics, obj: Objective): number {
  const sa = safe(a, obj);
  const sb = safe(b, obj);
  if (sa !== sb) return sa ? -1 : 1;
  if (!sa && differs(a.needsLast, b.needsLast)) return band(b.needsLast) - band(a.needsLast);
  if (differs(funded(a), funded(b))) return band(funded(b)) - band(funded(a));
  if (a.freedom !== b.freedom) return a.freedom - b.freedom;
  if (differs(a.lasts, b.lasts)) return band(b.lasts) - band(a.lasts);
  return b.legacy - a.legacy;
}

const pct = (n: number) => percent(Math.max(0, Math.min(n, 9.99)));

/** Why `best` beats `next` on the objective, and what `next` has going for it. */
export function explain(best: Evaluated, next: Evaluated | undefined, obj: Objective): Omit<Advice, "recommended"> {
  const b = best.metrics!;
  const target = percent(obj.needsSafe);
  if (!next?.metrics) return { reason: safe(b, obj) ? `Needs last in ${percent(b.needsLast)} of market histories, above your ${target}.` : `Needs last in only ${percent(b.needsLast)} of market histories, short of your ${target}.`, flip: null };
  const n = next.metrics;
  const name = `"${next.option.label}"`;
  let reason: string;
  if (safe(b, obj) && !safe(n, obj)) reason = `It keeps needs safe in ${percent(b.needsLast)} of market histories, above your ${target}; ${name} manages ${percent(n.needsLast)}.`;
  else if (!safe(b, obj) && differs(b.needsLast, n.needsLast)) reason = `Nothing here keeps needs safe in ${target} of market histories. This comes closest, at ${percent(b.needsLast)}.`;
  else if (differs(funded(b), funded(n))) reason = `${safe(b, obj) ? "Needs are safe either way. " : ""}It pays for ${pct(funded(b))} of your goals, against ${pct(funded(n))} for ${name}.`;
  else if (b.freedom !== n.freedom) reason = `It funds as much as ${name}, with freedom ${duration(n.freedom - b.freedom)} sooner, in ${monthLabel(b.freedom)}.`;
  else if (differs(b.lasts, n.lasts)) reason = `It funds as much, on the same date, and the money lasts in ${percent(b.lasts)} of market histories against ${percent(n.lasts)}.`;
  else reason = Math.abs(b.legacy - n.legacy) > Math.max(10_000, b.legacy * 0.01) ? `It's level with ${name} on safety, funding and date, and leaves heirs about ${money(b.legacy)} after their tax, against ${money(n.legacy)}.` : `It's level with ${name} on everything the plan measures; either is sound, and this one edges it.`;

  let flip: string | null = null;
  if (n.freedom < b.freedom && safe(n, obj)) flip = `If an earlier date matters more than full funding, ${name} gets you there ${duration(b.freedom - n.freedom)} sooner and pays for ${pct(funded(n))} of your goals.`;
  else if (n.legacy > b.legacy * 1.02 + 10_000) flip = `If leaving more matters more, ${name} leaves heirs about ${money(n.legacy - b.legacy)} more.`;
  else if (funded(n) > funded(b) + SAME_SHARE) flip = `${name} pays for more (${pct(funded(n))}) but leaves needs less safe (${percent(n.needsLast)}).`;
  else flip = `The next best is ${name}.`;
  return { reason, flip };
}

/** Recommends the best option on the objective, among those not ruled out. */
function byObjective(ev: Evaluated[], obj: Objective): Advice {
  const priced = ev.filter((e) => e.metrics && !e.option.ruledOut);
  if (!priced.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const sorted = [...priced].sort((a, b) => compareMetrics(a.metrics!, b.metrics!, obj));
  const best = sorted[0];
  const { reason, flip } = explain(best, sorted[1], obj);
  return { recommended: best.option.id, reason, flip: best.option.caveat ? `${best.option.caveat} ${flip ?? ""}`.trim() : flip };
}

/** How much safer counts as a real difference when nothing is safe. */
const MATERIALLY_SAFER = 0.05;

/**
 * The household's preference, in order, held to the objective: the first option that keeps needs
 * safe. When none does, the preference stands unless another is materially safer, since the gap
 * is then bigger than this choice.
 */
function firstSafe(ev: Evaluated[], obj: Objective, order: string[], kept: (e: Evaluated) => string): Advice {
  const ranked = order.map((id) => ev.find((e) => e.option.id === id)).filter((e): e is Evaluated => !!e?.metrics);
  if (!ranked.length) return { recommended: null, reason: "Working out the figures…", flip: null };
  const target = percent(obj.needsSafe);
  const first = ranked[0];
  const label = (e: Evaluated) => `"${e.option.label}"`;
  const okay = ranked.find((e) => safe(e.metrics!, obj));
  if (okay === first) return { recommended: first.option.id, reason: kept(first), flip: null };
  if (okay) {
    return {
      recommended: okay.option.id,
      reason: `${label(first)} leaves needs safe in only ${percent(first.metrics!.needsLast)} of market histories, below your ${target}. ${label(okay)} brings that to ${percent(okay.metrics!.needsLast)}.`,
      flip: `If ${label(first)} matters more, close the gap with the freedom date or saving instead.`,
    };
  }
  const safest = [...ranked].sort((a, b) => b.metrics!.needsLast - a.metrics!.needsLast)[0];
  if (safest.metrics!.needsLast - first.metrics!.needsLast >= MATERIALLY_SAFER) {
    return {
      recommended: safest.option.id,
      reason: `Nothing here keeps needs safe in ${target} of market histories. ${label(safest)} comes closest, at ${percent(safest.metrics!.needsLast)}, against ${percent(first.metrics!.needsLast)} for ${label(first)}.`,
      flip: "The gap is bigger than this choice: the freedom date and saving are where to close it.",
    };
  }
  return {
    recommended: first.option.id,
    reason: `Needs aren't safe in ${target} of market histories whichever you choose (about ${percent(first.metrics!.needsLast)}), so this choice won't decide that; go with your preference.`,
    flip: "Close the gap with the freedom date and saving.",
  };
}

/* -------------------------------------------------------------- helpers */

const r2 = (n: number) => Number(n.toPrecision(2));
const nowMonthOf = (today: Date) => monthOf(today.getFullYear(), today.getMonth() + 1);

/** Sets the total saved each month, spreading a change across accounts in proportion to what goes in now. */
export function withMonthlySaving(plan: Plan, total: number): Plan {
  const s = plan.savings;
  if (s.detail !== "accounts" || !s.accounts.length) return { ...plan, savings: { ...s, monthlyContribution: Math.max(0, total) } };
  const own = s.accounts.reduce((a, x) => a + x.monthlyContribution, 0);
  const extra = total - s.monthlyContribution;
  const accounts =
    own > 0
      ? s.accounts.map((x) => ({ ...x, monthlyContribution: Math.max(0, Math.round(x.monthlyContribution * (1 + extra / own))) }))
      : s.accounts.map((x, i) => (i === 0 ? { ...x, monthlyContribution: Math.max(0, Math.round(extra)) } : x));
  return { ...plan, savings: syncTotals({ ...s, accounts }) };
}

const setBaseline = (plan: Plan, id: BaselineId, enabled: boolean): Plan => ({
  ...plan,
  baseline: plan.baseline.map((b) => (b.id === id ? { ...b, enabled, amount: enabled && b.amount <= 0 ? (defaultBaseline().find((d) => d.id === id)?.amount ?? 0) : b.amount } : b)),
});

const PRIORITY_RANK: Record<Priority, number> = { need: 0, want: 1, wish: 2 };

/* ------------------------------------------------------------ decisions */

/** The decisions open to this household today, in the order to take them. */
export function decisionsFor(plan: Plan, today: Date = new Date()): Decision[] {
  const r = project(plan, { today, runs: 0 });
  const t = r.timeline;
  const nowM = nowMonthOf(today);
  const couple = plan.people.length > 1;
  const out: Decision[] = [];
  const working = plan.people.filter((p) => retireMonth(p) > nowM);

  /* --- basics */

  const mix = plan.savings.detail === "total" ? null : bucketTotals(plan.savings);
  const living = plan.goals.filter((g) => g.category === "living" && g.frequency === "recurring").reduce((a, g) => a + (g.amount * g.count) / Math.max(1, g.everyYears), 0);
  const cushion = Math.round(living / 2 / 1_000) * 1_000;
  if (working.length && mix && cushion > 0 && mix.cash < cushion) {
    out.push({
      key: "emergency-cash",
      stage: "basics",
      question: "Keep six months of living costs in cash?",
      why: `While you're working, a job loss or a big repair shouldn't force a sale in a bad market. Six months of everyday living is about ${money(cushion)}; cash and savings accounts hold ${money(mix.cash)}.`,
      advisor: "you",
      needs: ["savings", "spending"],
      after: [],
      provisional: null,
      priced: false,
      options: [
        { id: "build", label: `Build cash to ${money(cushion)}`, detail: `Move ${money(cushion - mix.cash)} from brokerage, or direct new saving there until it's full.`, actions: [{ text: `Bring cash and savings accounts up to ${money(cushion)}`, who: "you", dueDays: 180 }] },
        { id: "keep", label: "Keep it as it is", detail: "Rely on brokerage or credit for surprises.", current: true },
      ],
      advise: () => ({ recommended: "build", reason: `Cash is the one asset you can spend at any time without selling. ${money(cushion - mix.cash)} more is enough for six months.`, flip: "If you have steady pay, a home-equity line or a large brokerage account, three months may be enough." }),
      basisOf: (p) => JSON.stringify([r2(bucketTotals(p.savings).cash), r2(cushion)]),
      revisitMonths: 12,
    });
  }

  if (couple) {
    plan.people.forEach((p, i) => {
      if (retireMonth(p) <= nowM || p.workIncome <= 0) return;
      const other = plan.people[i === 0 ? 1 : 0];
      const age = Math.floor(ageAt(p, nowM)) + 1;
      const check = earlyDeathCheck(plan, { person: i as PersonIndex, age, spending: SURVIVOR_SPENDING, pay: p.workIncome }, today);
      if (check.coverNeeded <= 0) return;
      const cover = check.coverNeeded;
      out.push({
        key: `life-cover:${i}`,
        stage: "basics",
        question: `Protect ${other.name} if ${p.name} dies while working?`,
        why: `If ${p.name} died at ${age}, ${other.name}'s plan would be ${pct(check.survivor.fundedRatio)} funded instead of ${pct(check.base.fundedRatio)}: their pay and saving would stop. About ${money(cover)} more cover until ${p.name} stops working closes the gap.`,
        advisor: "insurance",
        needs: ["pay", "policy", "savings", "spending"],
        after: [],
        provisional: null,
        priced: false,
        options: [
          {
            id: "term",
            label: `About ${money(cover)} of term cover to ${ageLabel(p.retireAge)}`,
            detail: "Level term, ending when they'd stop working. Enter the premium once you have quotes.",
            apply: (q) => ({ ...q, policies: [...q.policies, { id: newId(), name: "", insured: i as PersonIndex, kind: "term", benefit: cover, premium: 0, ends: { type: "age", person: i as PersonIndex, age: Math.ceil(p.retireAge) } }] }),
            actions: [
              { text: `Get quotes for ${money(cover)} of level term life on ${p.name} to ${Math.ceil(p.retireAge)}, from an independent broker`, who: "insurance", dueDays: 60 },
              { text: `Enter the premium on Money → Protection once you've chosen a policy`, who: "you", dueDays: 90 },
            ],
          },
          { id: "none", label: "Rely on what we have", detail: `${other.name} would manage on savings, Social Security and a lower lifestyle.`, current: true },
        ],
        advise: () => ({
          recommended: "term",
          reason: `Term cover is cheap while you're working and in good health, and it's the only thing that replaces pay that stops. It ends when ${p.name} would stop working, when the risk ends too.`,
          flip: `If ${other.name} would rather work longer or spend less than pay premiums, or ${p.name} has enough cover through work that continues after leaving, skip it.`,
        }),
        basisOf: (q) => JSON.stringify([r2(q.people[i].workIncome), q.people[i].retireAge, q.policies.filter((x) => x.insured === i).map((x) => r2(x.benefit))]),
        revisitMonths: 24,
      });
    });
  }

  if (plan.people.some((p) => p.lifeExpectancy >= 85)) {
    const ltc = plan.baseline.find((b) => b.id === "long-term-care");
    const on = !!ltc?.enabled && ltc.amount > 0;
    const insuring = latestRecord(plan, "long-term-care")?.choice === "insure";
    out.push({
      key: "long-term-care",
      stage: "basics",
      question: "How will you pay for care late in life?",
      why: `The plan runs into your 90s. Care at home or in a facility often runs ${money(ltc?.amount ?? 80_000)} a year or more, and Medicare doesn't pay for ongoing care.`,
      advisor: "insurance",
      needs: ["savings", "spending"],
      after: [],
      provisional: null,
      priced: true,
      options: [
        { id: "self", label: "Pay from savings", detail: `Keep the built-in care cost: ${money(ltc?.amount ?? 0)} a year for ${ltc?.years ?? 2} years each, from ${ltc?.startAge ?? 85}.`, apply: (p) => setBaseline(p, "long-term-care", true), current: on && !insuring },
        {
          id: "insure",
          label: "Insure part of it",
          detail: "Keep the cost in the plan while you price a traditional or hybrid policy.",
          apply: (p) => setBaseline(p, "long-term-care", true),
          current: on && insuring,
          actions: [{ text: "Get quotes for a traditional and a hybrid long-term care policy from an independent broker", who: "insurance", dueDays: 90 }],
        },
        { id: "off", label: "Leave care out of the plan", detail: "Family will help, or the home pays for it.", apply: (p) => setBaseline(p, "long-term-care", false), current: !on },
      ],
      advise: (ev, obj) => {
        const self = ev.find((e) => e.option.id === "self")?.metrics;
        const off = ev.find((e) => e.option.id === "off")?.metrics;
        if (!self || !off) return { recommended: null, reason: "Working out the figures…", flip: null };
        if (safe(self, obj)) return { recommended: "self", reason: `With care paid from savings, needs still last in ${percent(self.needsLast)} of market histories. Self-funding keeps the money yours if you never need care.`, flip: "If a long stay in care would be ruinous for the survivor, insuring part of it caps the risk." };
        if (safe(off, obj)) return { recommended: "insure", reason: `Care is what tips the plan: with it, needs last in ${percent(self.needsLast)} of market histories; without it, ${percent(off.needsLast)}. Insurance spreads the cost of the worst case.`, flip: "Premiums can rise; a hybrid policy fixes them but costs more up front." };
        return { recommended: "self", reason: `Needs aren't safe in ${percent(obj.needsSafe)} of market histories even without care (${percent(off.needsLast)}), so insurance wouldn't fix that. Keep the cost in the plan, and close the gap with the freedom date and saving.`, flip: "Once needs are safe, look again: insurance may then be what keeps them safe with care." };
      },
      basisOf: (p) => JSON.stringify([p.baseline.find((b) => b.id === "long-term-care"), p.people.map((x) => x.lifeExpectancy)]),
      revisitMonths: 36,
    });
  }

  out.push({
    key: "estate-documents",
    stage: "basics",
    question: "Are your wills, powers of attorney and beneficiaries up to date?",
    why:
      "Without them, state law and old beneficiary forms decide who inherits, and who makes decisions if one of you can't." +
      (plan.legacy.mode !== "spend" ? " Your plan intends to leave money, which makes this matter more." : ""),
    advisor: "estate",
    needs: [],
    after: [],
    provisional: null,
    priced: false,
    options: [
      { id: "current", label: "Done, and reviewed in the last five years", detail: "Wills or a trust, financial and health-care powers of attorney, and every account's beneficiary." },
      {
        id: "update",
        label: "Make them, or bring them up to date",
        detail: "Missing, older than five years, or written before a move, a marriage, a birth or a death.",
        actions: [
          { text: "Book an estate planning attorney in your home state: wills or a trust, powers of attorney, health-care directives", who: "estate", dueDays: 90 },
          { text: "Check the beneficiary on every retirement account and life policy", who: "you", dueDays: 30 },
        ],
      },
    ],
    advise: () => ({ recommended: null, reason: "Only you know whether they're done. If you're not sure, they need a look.", flip: null }),
    basisOf: (p) => JSON.stringify([p.people.length, p.legacy.mode]),
    revisitMonths: 60,
  });

  /* --- goals */

  if (couple) {
    for (const g of plan.goals) {
      const [a, b] = g.votes;
      if (!a || !b || a === b) continue;
      const votes = [a, b] as Vote[];
      const given = votes.filter((v): v is Priority => v !== "skip");
      const options: Option[] = (["need", "want", "wish"] as Priority[]).map((p) => ({
        id: p,
        label: PRIORITY_LABEL[p],
        detail: votes.map((v, k) => (v === p ? plan.people[k].name : null)).filter(Boolean).join(" and ") + (votes.includes(p) ? "'s view" : "Neither of you said this"),
        apply: (q) => ({ ...q, goals: q.goals.map((x) => (x.id === g.id ? { ...x, priority: p, votes: x.votes.map(() => p) } : x)) }),
        current: g.priority === p,
      }));
      options.push({ id: "skip", label: "Leave it out", detail: votes.includes("skip") ? `${plan.people[votes.indexOf("skip")].name}'s view` : "Neither of you said this", apply: (q) => removeGoal(q, g.id) });
      // The two views, higher priority first; "skip" last.
      const order = [...given.sort((x, y) => PRIORITY_RANK[x] - PRIORITY_RANK[y]), ...(votes.includes("skip") ? ["skip"] : [])];
      out.push({
        key: `goal-priority:${g.id}`,
        stage: "goals",
        question: `What is "${g.name}" to the plan?`,
        why: `${plan.people[0].name} sees it as ${PRIORITY_LABEL[a].toLowerCase()}, ${plan.people[1].name} as ${PRIORITY_LABEL[b].toLowerCase()}. The plan uses one priority; a need is paid before anything else.`,
        advisor: "you",
        needs: ["spending"],
        after: [],
        provisional: null,
        priced: true,
        options,
        advise: (ev, obj) => {
          // Moving a goal down a tier makes needs look safer without paying for anything more, so the
          // advice never trades a view for a better needs figure: it keeps the more cautious view and
          // says what that costs.
          const first = ev.find((x) => x.option.id === order[0]);
          const m = first?.metrics;
          if (!first || !m) return { recommended: null, reason: "Working out the figures…", flip: null };
          const lower = order[1] ? ev.find((x) => x.option.id === order[1])?.metrics : undefined;
          const reason = safe(m, obj)
            ? `The higher of your two views, and needs still last in ${percent(m.needsLast)} of market histories.`
            : `The higher of your two views. Needs last in ${percent(m.needsLast)} of market histories, short of your ${percent(obj.needsSafe)}; calling it something lower would raise that figure without paying for anything more, so close the gap with the freedom date or saving instead.`;
          const flip = lower ? `As "${PRIORITY_LABEL[order[1] as Priority] ?? "left out"}", the plan pays for ${pct(funded(lower))} of everything, against ${pct(funded(m))}.` : null;
          return { recommended: first.option.id, reason, flip };
        },
        basisOf: (q) => {
          const x = q.goals.find((y) => y.id === g.id);
          return JSON.stringify(x ? [r2(x.amount * x.count), x.frequency, x.everyYears, x.start, x.end] : null);
        },
        revisitMonths: null,
      });
    }
  }

  /* --- freedom date */

  const contribution = plan.savings.monthlyContribution;
  const max = plan.objective.maxMonthlySaving;
  const freedomOptions: Option[] = [{ id: "keep", label: `Keep ${monthLabel(t.freedom)}, saving ${money(contribution)} a month`, detail: "The plan as it stands.", current: true }];
  if (r.earliestFreedom !== null && Math.abs(r.earliestFreedom - t.freedom) >= 3) {
    const shift = r.earliestFreedom - t.freedom;
    freedomOptions.push({
      id: "date",
      label: `Freedom in ${monthLabel(r.earliestFreedom)}`,
      detail: `${duration(shift)} ${shift < 0 ? "sooner" : "later"}, at today's saving: the date it all funds.`,
      apply: (p) => shiftRetirement(p, shift),
      caveat: shift > 0 ? `That's ${duration(shift)} more work for each of you.` : undefined,
    });
  }
  const savingAction = (to: number): OptionAction => ({ text: `${to > contribution ? "Raise" : "Lower"} saving to ${money(to)} a month: payroll contributions and automatic transfers`, who: "you", dueDays: 30 });
  if (r.requiredMonthly !== null && Math.abs(r.requiredMonthly - contribution) >= 100) {
    const need = Math.round(r.requiredMonthly / 50) * 50;
    const more = need > contribution;
    // Pay is known only when every one of you still working has given take-home pay.
    const takeHome = working.length && working.every((p) => p.workIncome > 0) ? working.reduce((s, p) => s + p.workIncome, 0) / 12 : null;
    freedomOptions.push({
      id: "saving",
      label: `Save ${money(need)} a month, keep ${monthLabel(t.freedom)}`,
      detail: more ? `${money(need - contribution)} more a month until you stop working.` : `${money(contribution - need)} less a month, and still fully funded.`,
      apply: (p) => withMonthlySaving(p, need),
      caveat: more && max === null ? `Only if you can find ${money(need - contribution)} more a month from pay without strain; say the most you could save under "How we'll choose".` : undefined,
      ruledOut:
        more && max !== null && need > max
          ? `More than the ${money(max)} a month you said you could save.`
          : more && takeHome !== null && need - contribution > takeHome
            ? `${money(need - contribution)} more a month is more than you take home (${money(takeHome)} a month).`
            : undefined,
      actions: [savingAction(need)],
    });
  }
  if (max !== null && max >= contribution + 50 && (r.requiredMonthly === null || r.requiredMonthly > max)) {
    const stretched = withMonthlySaving(plan, max);
    const at = project(stretched, { today, runs: 0 }).earliestFreedom;
    if (at !== null && at !== t.freedom && at !== r.earliestFreedom) {
      freedomOptions.push({
        id: "stretch",
        label: `Save ${money(max)} a month, freedom in ${monthLabel(at)}`,
        detail: `The most you said you could save, and the date it all funds then: ${duration(at - t.freedom)} ${at < t.freedom ? "sooner" : "later"}.`,
        apply: (p) => shiftRetirement(withMonthlySaving(p, max), at - t.freedom),
        actions: [savingAction(max)],
      });
    }
  }
  if (!freedomOptions.some((o) => o.id === "date" && r.earliestFreedom === t.freedom + 12)) {
    freedomOptions.push({ id: "later", label: `One year later, ${monthLabel(t.freedom + 12)}`, detail: "Each of you works a year more, at today's saving.", apply: (p) => shiftRetirement(p, 12) });
  }
  out.push({
    key: "freedom-date",
    stage: "freedom",
    question: "When does freedom start, and what will you save until then?",
    why:
      r.gap > 0
        ? `Today's path reaches ${money(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}; everything you want takes ${money(r.requirement.nestEgg)}.`
        : `Today's path reaches ${money(r.projectedAtFreedom)} by ${monthLabel(t.freedom)}, ${money(-r.gap)} more than everything you want takes. You have room to choose.`,
    advisor: "you",
    needs: ["savings", "spending", "social-security", "income", "pay", "asset"],
    after: ["goal-priority"],
    provisional: null,
    priced: true,
    options: freedomOptions,
    advise: byObjective,
    basisOf: (p) => JSON.stringify([p.people.map((x) => [x.retireAge, x.lifeExpectancy]), r2(p.savings.monthlyContribution), p.goals.map((g) => [g.id, g.priority]), p.legacy.mode]),
    revisitMonths: 12,
  });

  /* --- bridge to 59½ and 65 */

  const early = plan.people.filter((p) => ageAt(p, t.freedom) < 59.5);
  if (early.length) {
    const years = Math.max(...early.map((p) => 59.5 - ageAt(p, t.freedom)));
    const bridge = Math.round(Math.max(0, years * (r.spendingAtFreedom - r.incomeAtFreedom)) / 1_000) * 1_000;
    const reachable = reachableEarly(plan.savings);
    const short = reachable === null ? null : Math.max(0, bridge - reachable);
    const at55 = early.filter((p) => p.retireAge >= 55);
    const yearsToGo = Math.max(0, (t.freedom - nowM) / 12);
    const options: Option[] = [];
    options.push({
      id: "brokerage",
      label: "Build the bridge in brokerage and cash",
      detail: short === null ? "Saving beyond retirement accounts goes to a regular account you can reach any time." : short > 0 ? `${money(short)} more there by ${monthLabel(t.freedom)}, about ${money(yearsToGo > 0 ? short / (yearsToGo * 12) : short)} a month.` : `Already enough: ${money(reachable!)} against ${money(bridge)}.`,
      current: short === 0,
      actions: short ? [{ text: `Send about ${money(yearsToGo > 0 ? short / (yearsToGo * 12) : short)} a month of new saving to brokerage until ${monthLabel(t.freedom)}`, who: "you", dueDays: 30 }] : [],
    });
    if (at55.length) {
      options.push({
        id: "rule-55",
        label: "Draw on a workplace plan under the rule of 55",
        detail: `${at55.map((p) => p.name).join(" and ")} leave${at55.length === 1 ? "s" : ""} work at 55 or later, so that employer's 401(k) or 403(b) can pay out without the penalty. Money rolled to an IRA loses this.`,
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
      why: `${early.map((p) => p.name).join(" and ")} will be under 59½ at freedom: about ${Math.ceil(years)} ${Math.ceil(years) === 1 ? "year" : "years"} of spending, roughly ${money(bridge)}. Retirement accounts generally charge 10% on top of tax before then.`,
      advisor: "tax",
      needs: ["savings", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: false,
      options,
      advise: () => {
        if (short === null) return { recommended: "brokerage", reason: "Enter savings account by account to see how much you can already reach early.", flip: null };
        if (short === 0) return { recommended: "brokerage", reason: `Brokerage and cash already hold ${money(reachable!)}, enough for the ${money(bridge)} bridge.`, flip: null };
        if (yearsToGo >= 3) return { recommended: "brokerage", reason: `There are ${Math.floor(yearsToGo)} years to build the missing ${money(short)}, and money in brokerage stays flexible.`, flip: at55.length ? "If redirecting saving costs you an employer match, the rule of 55 is the next best." : "A 72(t) schedule is the fallback, but it's rigid." };
        if (at55.length) return { recommended: "rule-55", reason: `Only ${Math.floor(yearsToGo)} years remain to build ${money(short)} in brokerage; the rule of 55 reaches the workplace plan directly.`, flip: "Keep the money in that employer's plan; rolling it to an IRA ends the exception." };
        return { recommended: "72t", reason: `Only ${Math.floor(yearsToGo)} years remain to build ${money(short)} in brokerage.`, flip: "Working part-time for the first years can shrink the bridge instead." };
      },
      basisOf: (p) => JSON.stringify([p.people.map((x) => x.retireAge), r2(reachableEarly(p.savings) ?? -1), r2(bridge)]),
      revisitMonths: 12,
    });
  }

  if (plan.people.some((p) => p.retireAge < 65)) {
    const health = plan.baseline.find((b) => b.id === "health-before-medicare");
    const on = !!health?.enabled && health.amount > 0;
    const before = plan.people.filter((p) => p.retireAge < 65);
    // A health goal of your own already pays for cover; the built-in estimate on top would count it twice.
    // Only yearly health costs that start before the last of you turns 65 stand in for cover until Medicare.
    const lastAt65 = Math.max(...plan.people.map((p) => monthAtAge(p, 65)));
    const own = plan.goals.filter((g) => g.category === "health" && g.amount > 0 && g.frequency === "recurring" && resolveWhen(g.start, plan.people, t.freedom) < lastAt65);
    out.push({
      key: "health-bridge",
      stage: "bridge",
      question: "How will you cover health care until Medicare?",
      why: `${before.map((p) => `${p.name} stops working at ${ageLabel(p.retireAge)}`).join(" and ")}; Medicare starts at 65. Marketplace premium help depends on the income you report, so how you draw money changes the price.`,
      advisor: "insurance",
      needs: ["spending"],
      after: ["freedom-date"],
      provisional: "The premium help you'd get depends on taxable income each year, which the plan can't see yet.",
      priced: true,
      options: [
        {
          id: "marketplace",
          label: "Marketplace or private cover",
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
                detail: `${own.map((g) => `"${g.name}"`).join(" and ")} already pays for cover; the plan drops its own estimate so it isn't counted twice.`,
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
        const pts = m && k ? Math.round((m.fundedRatio - k.fundedRatio) * 100) : null;
        if (own.length)
          return {
            recommended: "own-goal",
            reason: `Your own health goal already pays for cover before Medicare, so the built-in estimate would count it twice. Check the goal covers ${before.length > 1 ? "both of you" : "you"} every year to 65.`,
            flip: "If the goal covers something else (dental, care), keep the built-in estimate as well.",
          };
        return {
          recommended: "marketplace",
          reason: "Unless an employer has promised retiree cover in writing, plan on buying it. It's one of the largest costs of stopping before 65.",
          flip: pts !== null ? `If an employer covers you, dropping the estimate adds about ${pts} ${pts === 1 ? "point" : "points"} of funding.` : null,
        };
      },
      basisOf: (p) => JSON.stringify([p.people.map((x) => x.retireAge), p.baseline.find((b) => b.id === "health-before-medicare")?.enabled]),
      revisitMonths: 12,
    });
  }

  /* --- where saving goes */

  if (plan.savings.detail === "accounts" && working.length) {
    const lim = limitsFor(today.getFullYear());
    const rooms = working.map((p) => {
      const i = plan.people.indexOf(p);
      const age = today.getFullYear() - p.birthYear;
      const own = plan.savings.accounts.filter((a) => a.owner === i);
      const sum = (kinds: string[]) => own.filter((a) => kinds.includes(a.kind)).reduce((t2, a) => t2 + a.monthlyContribution * 12, 0);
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
      .map((x) => [x.hsa > 0 && `${money(x.hsa)} HSA`, x.workplace > 0 && `${money(x.workplace)} workplace plan`, `${money(x.ira)} IRA`].filter(Boolean).join(", ") + ` for ${x.p.name}`);
    out.push({
      key: "next-dollar",
      stage: "saving",
      question: "Where should the next dollar of saving go?",
      why: (room > 0 ? `This year's limits leave room of ${lines.join("; ")}.` + (taxable > 0 ? ` ${money(taxable)} a year goes to brokerage and cash.` : "") : `You're using every tax-advantaged limit this year (${lim.year} figures).`) + " Whether that room should be Roth or traditional is the next question.",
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
      basisOf: (p) => JSON.stringify([p.savings.accounts.map((a) => [a.kind, a.owner, r2(a.monthlyContribution)]), today.getFullYear()]),
      revisitMonths: 12,
    });
  }

  const contributing = plan.savings.detail === "accounts" ? plan.savings.accounts.filter((x) => x.monthlyContribution > 0 && ["401k", "403b", "457b", "roth-401k", "traditional-ira", "roth-ira"].includes(x.kind) && x.owner !== "joint" && retireMonth(plan.people[x.owner]) > nowM) : [];
  if (contributing.length) {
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
        if (gap >= 0.03) return { recommended: "traditional", reason: `You'd save ${percent(now)} now on money taxed at about ${percent(later)} later.${extra}`, flip: "If you expect tax rates to rise, or want tax-free money for heirs, some Roth still hedges." };
        if (gap <= -0.01) return { recommended: "roth", reason: `Your bracket now (${percent(now)}) is at or below what you'd pay later (about ${percent(later)}), so paying the tax now costs less.${extra}`, flip: "If your income drops before freedom, traditional may win again." };
        return { recommended: "split", reason: `Your bracket now (${percent(now)}) and later (about ${percent(later)}) are close; splitting keeps choices open in freedom.${extra}`, flip: "A big change in income or tax law tips it one way." };
      },
      basisOf: (p) => JSON.stringify([p.tax.taxableNow === null ? null : r2(p.tax.taxableNow), p.tax.homes, p.tax.stateRate, p.savings.accounts.map((x) => [x.kind, r2(x.monthlyContribution)])]),
      revisitMonths: 12,
    });
  }

  /* --- Social Security */

  const ss = plan.income.filter((i): i is Extract<typeof i, { kind: "social-security" }> => i.kind === "social-security");
  const canChoose = ss.filter((s) => ageAt(plan.people[s.person], nowM) < 70);
  if (canChoose.length) {
    const minAge = (s: (typeof ss)[number]) => Math.max(62, Math.ceil(ageAt(plan.people[s.person], nowM)));
    const ages = (s: (typeof ss)[number]) => (ageAt(plan.people[s.person], nowM) >= 70 ? [s.claimAge] : [...new Set([62, 67, 70].map((a) => Math.max(a, minAge(s))))]);
    const combos: Record<string, number>[] = [];
    if (ss.length === 1) for (const a of ages(ss[0])) combos.push({ [ss[0].id]: a });
    else {
      const [x, y] = [...ss].sort((a, b) => b.amount - a.amount);
      const pairs: [number, number][] = [[62, 62], [67, 67], [70, 70], [70, 67], [70, 62]];
      for (const [hi, lo] of pairs) {
        const ax = ages(x).includes(Math.max(hi, minAge(x))) ? Math.max(hi, minAge(x)) : x.claimAge;
        const ay = ages(y).includes(Math.max(lo, minAge(y))) ? Math.max(lo, minAge(y)) : y.claimAge;
        combos.push({ [x.id]: ax, [y.id]: ay });
      }
    }
    combos.push(Object.fromEntries(ss.map((s) => [s.id, s.claimAge])));
    const idOf = (c: Record<string, number>) => ss.map((s) => c[s.id]).join("-");
    const seen = new Set<string>();
    const options: Option[] = [];
    const currentId = idOf(Object.fromEntries(ss.map((s) => [s.id, s.claimAge])));
    for (const c of combos) {
      const id = idOf(c);
      if (seen.has(id)) continue;
      seen.add(id);
      const label = ss.map((s) => `${plan.people[s.person].name} at ${ageLabel(c[s.id])}`).join(", ");
      options.push({
        id,
        label,
        detail:
          ss.map((s) => `${plan.people[s.person].name}: ${money((s.amount * socialSecurityFactor(c[s.id])) / 12)} a month`).join("; ") +
          (ss.some((s) => monthAtAge(plan.people[s.person], c[s.id]) < t.freedom) ? ". Claimed before freedom, so the plan counts it from freedom: while you work, the earnings test holds most of it back." : ""),
        apply: (p) => ({ ...p, income: p.income.map((i) => (i.kind === "social-security" && c[i.id] !== undefined ? { ...i, claimAge: c[i.id] } : i)) }),
        current: id === currentId,
        actions: id === currentId ? [] : [{ text: `Note the claiming plan: ${label}. Claim about three months before each date at ssa.gov`, who: "you", dueDays: null }],
      });
    }
    out.push({
      key: "social-security",
      stage: "social-security",
      question: couple && ss.length > 1 ? "When should each of you claim Social Security?" : "When should you claim Social Security?",
      why:
        "Each year of waiting from 62 to 70 raises the benefit, for life and with inflation: 70 pays about 77% more than 62." +
        (couple ? " A spouse can take up to half the other's full-age benefit, once both have claimed. The survivor keeps the larger benefit, so the higher earner's age protects whoever lives longer." : ""),
      advisor: "planner",
      needs: ["social-security", "savings", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options,
      advise: byObjective,
      basisOf: (p) => JSON.stringify([p.income.filter((i) => i.kind === "social-security").map((i) => [i.id, r2(i.amount), i.kind === "social-security" ? i.claimAge : 0]), p.people.map((x) => [x.lifeExpectancy, x.retireAge])]),
      revisitMonths: 12,
    });
  }

  /* --- withdrawals and tax */

  const ledgerNow = taxPlan(plan, today);
  const preTaxNow = startingBalances(plan).preTax.reduce((s, x) => s + x, 0);
  if (preTaxNow > 0) {
    const strategies: { id: string; label: string; detail: string; tax: Plan["tax"] }[] = [
      { id: "conventional", label: "Brokerage and cash first, then pre-tax, Roth last", detail: "The usual order: lets tax-deferred money grow longest.", tax: { ...plan.tax, order: "conventional", convertTo: null } },
      { id: "convert-12", label: "Same, and convert to Roth up to the 12% bracket", detail: "", tax: { ...plan.tax, order: "conventional", convertTo: 0.12 } },
      { id: "convert-22", label: "Same, and convert to Roth up to the 22% bracket", detail: "", tax: { ...plan.tax, order: "conventional", convertTo: 0.22 } },
      { id: "convert-24", label: "Same, and convert to Roth up to the 24% bracket", detail: "", tax: { ...plan.tax, order: "conventional", convertTo: 0.24 } },
      { id: "proportional", label: "A little from every account each year", detail: "Keeps taxable income steady from year to year.", tax: { ...plan.tax, order: "proportional", convertTo: null } },
    ];
    const rmdStart = plan.people.map((p) => `${p.name} at ${rmdAge(p.birthYear)}`).join(", ");
    out.push({
      key: "drawdown",
      stage: "withdrawals",
      question: "In what order will you draw on your accounts, and will you convert to Roth?",
      why:
        `As the plan stands, about ${percent(ledgerNow.effectiveRate)} of each dollar you withdraw goes to tax. ` +
        `Required withdrawals start for ${rmdStart} and count as income whether you need them or not; heirs pay tax on pre-tax money they inherit.`,
      advisor: "tax",
      needs: ["savings", "social-security", "income", "spending"],
      after: ["freedom-date", "social-security"],
      provisional: plan.tax.taxableNow === null ? "Without this year's taxable income, the plan guesses how full your brackets are before freedom." : null,
      priced: true,
      options: strategies.map((s) => {
        const converted = s.tax.convertTo === null ? 0 : taxPlan({ ...plan, tax: s.tax }, today).converted;
        return {
          id: s.id,
          label: s.label,
          detail: s.tax.convertTo === null ? s.detail : `Fills each year's income to the top of the ${percent(s.tax.convertTo)} bracket with conversions: about ${money(converted)} in all, none while either of you relies on marketplace health cover. The tax is paid as you go.`,
          apply: (p: Plan) => ({ ...p, tax: { ...p.tax, order: s.tax.order, convertTo: s.tax.convertTo } }),
          current: plan.tax.order === s.tax.order && plan.tax.convertTo === s.tax.convertTo,
          actions:
            s.tax.convertTo === null
              ? [{ text: `Set up withdrawals in this order with each account's custodian when freedom starts`, who: "you" as Advisor, dueDays: null }]
              : [{ text: `Each December from freedom, convert pre-tax savings to Roth up to the top of the ${percent(s.tax.convertTo)} bracket; ask a tax advisor to size it each year`, who: "tax" as Advisor, dueDays: null }],
        };
      }),
      advise: (ev) => {
        // Strategies move tax between years, which the market histories can't see (the tax is worked
        // out once, on the steady path). So: keep only options as safe and as funded as the best, to
        // the point, then choose on what's left after every tax, including the heirs' at their rate.
        const priced = ev.filter((e) => e.metrics);
        if (!priced.length) return { recommended: null, reason: "Working out the figures…", flip: null };
        const bestNeeds = Math.max(...priced.map((e) => band(e.metrics!.needsLast)));
        const bestFunded = Math.max(...priced.map((e) => band(funded(e.metrics!))));
        const close = priced.filter((e) => band(e.metrics!.needsLast) >= bestNeeds - 1 && band(funded(e.metrics!)) >= bestFunded - 1);
        const ranked = [...close].sort((a, b) => b.metrics!.legacy - a.metrics!.legacy);
        const best = ranked[0];
        if (!best) return { recommended: null, reason: "Working out the figures…", flip: null };
        const next = ranked[1];
        const heirs = percent(plan.tax.heirsRate);
        const reason = next
          ? `Needs and funding come out within a point either way, and this leaves heirs ${money(best.metrics!.legacy - next.metrics!.legacy)} more after every tax than "${next.option.label}", with heirs paying ${heirs} on inherited pre-tax money.`
          : `It's the only option that keeps needs and funding as high as the best; heirs pay ${heirs} on inherited pre-tax money.`;
        const flip = `If your heirs' tax rate is far from ${heirs} (set it on Assumptions), the order can change: conversions pay off when heirs' rate is above the bracket you convert in. No conversions are made while either of you relies on marketplace health cover before 65.`;
        return { recommended: best.option.id, reason, flip };
      },
      basisOf: (p) => JSON.stringify([p.tax.order, p.tax.convertTo, p.tax.homes, p.tax.stateRate, p.tax.heirsRate, p.tax.taxableNow, r2(startingBalances(p).preTax.reduce((s, x) => s + x, 0)), p.income.map((i) => (i.kind === "social-security" ? i.claimAge : 0))]),
      revisitMonths: 12,
    });
  }

  /* --- which state is home */

  const homes = plan.tax.homes;
  const first = homes[0]?.state ?? "other";
  const homeKey = (h: Residence[]) => JSON.stringify(h.map((x) => [x.state, x.from]));
  const homesText = (h: Residence[]) =>
    h.map((x, i) => (i === 0 ? stateName(x.state) : `${stateName(x.state)} from ${x.from?.type === "freedom" ? "freedom" : x.from?.type === "age" ? `${plan.people[x.from.person]?.name}'s ${ageLabel(x.from.age)}` : x.from?.type === "year" ? x.from.year : "later"}`)).join(", then ");
  const choices: Residence[][] = [homes];
  for (const s of [first, ...STATES.map((x) => x.code)]) choices.push([{ state: s, from: null }]);
  for (const s of STATES.map((x) => x.code)) if (s !== first) choices.push([{ state: first, from: null }, { state: s, from: { type: "freedom" } }]);
  const seenHomes = new Set<string>();
  const homeOptions: Option[] = [];
  for (const h of choices) {
    const id = homeKey(h);
    if (seenHomes.has(id)) continue;
    seenHomes.add(id);
    const moves = h.slice(1).map((x) => x.state);
    const label = h.length === 1 ? `${stateName(h[0].state)} throughout` : `${homesText(h)}`;
    homeOptions.push({
      id,
      label,
      detail: h.map((x) => stateRules(x.state, plan).summary).filter((s, i, all) => all.indexOf(s) === i).join(". "),
      apply: (p: Plan) => ({ ...p, tax: { ...p.tax, homes: h } }),
      current: id === homeKey(homes),
      actions: moves.length
        ? [
            {
              text: `Make ${stateName(moves[moves.length - 1])} your legal home when you move: driver's license, voter and vehicle registration, a homestead filing, and a record of days spent in each state`,
              who: "tax" as Advisor,
              dueDays: null,
            },
            { text: "Ask an estate attorney whether your wills, trust and powers of attorney need redoing under the new state's law", who: "estate" as Advisor, dueDays: null },
          ]
        : [],
    });
  }
  out.push({
    key: "home-state",
    stage: "withdrawals",
    question: "Which state will be home for tax?",
    why:
      `States differ in whether they tax income at all, Social Security, retirement withdrawals and Roth conversions, and what you leave. Full rules are in for ${STATES.map((s) => s.name).join(" and ")}; any other state uses the flat rate you set. ` +
      (homes.length > 1 ? `Today the plan has you in ${homesText(homes)}.` : `Today the plan has you in ${stateName(first)} throughout.`),
    advisor: "tax",
    needs: ["savings", "income"],
    after: ["freedom-date"],
    provisional: first === "other" ? "With 'another state', one flat rate stands in for that state's own rules." : null,
    priced: true,
    options: homeOptions,
    advise: (ev, obj) => {
      const current = ev.find((e) => e.option.current);
      if (!current?.metrics) return { recommended: null, reason: "Working out the figures…", flip: null };
      const advice = firstSafe(ev, obj, [current.option.id, ...ev.filter((e) => !e.option.current).map((e) => e.option.id)], () => `Where you live is your call; the tax follows from it. As planned, ${percent(current.metrics!.taxRate ?? 0)} of each dollar withdrawn goes to tax and needs last in ${percent(current.metrics!.needsLast)} of market histories.`);
      const cheapest = ev.filter((e) => e.metrics?.taxRate !== undefined).sort((a, b) => a.metrics!.taxRate! - b.metrics!.taxRate!)[0];
      const gap = (current.metrics.taxRate ?? 0) - (cheapest?.metrics?.taxRate ?? 0);
      return gap >= 0.005 && cheapest !== current
        ? { ...advice, flip: `"${cheapest.option.label}" takes ${percent(cheapest.metrics!.taxRate!)} of each dollar withdrawn in tax, against ${percent(current.metrics.taxRate!)} as planned, and pays for ${pct(funded(cheapest.metrics!))} of your goals.` }
        : advice;
    },
    basisOf: (p) => JSON.stringify([p.tax.homes, p.tax.stateRate]),
    revisitMonths: 24,
  });

  /* --- investing */

  const presetOf = ASSUMPTION_PRESETS.find((pr) => (Object.keys(pr.values) as (keyof typeof pr.values)[]).every((k) => Math.abs(pr.values[k] - plan.assumptions[k]) < 1e-9))?.id;
  out.push({
    key: "outlook",
    stage: "investing",
    question: "Which market outlook should the plan rest on?",
    why: "Every figure here depends on the returns you assume. Planning on the optimistic end makes the plan look better without making it better.",
    advisor: "planner",
    needs: [],
    after: [],
    provisional: null,
    priced: true,
    options: ASSUMPTION_PRESETS.map((pr) => ({
      id: pr.id,
      label: pr.label,
      detail: `${percent(pr.values.returnBefore)} a year while saving, ${percent(pr.values.returnAfter)} in freedom, after inflation. ${pr.summary}`,
      apply: (p) => ({ ...p, assumptions: { ...p.assumptions, ...pr.values } }),
      current: presetOf === pr.id,
    })),
    advise: (ev, obj) => {
      const cautious = ev.find((e) => e.option.id === "cautious")?.metrics;
      if (!cautious) return { recommended: null, reason: "Working out the figures…", flip: null };
      return safe(cautious, obj)
        ? { recommended: "middle", reason: `Middle is the sensible default, and your needs hold even on cautious returns (${percent(cautious.needsLast)} of market histories).`, flip: "Cautious costs nothing to plan on if you're happy with what it funds." }
        : { recommended: "middle", reason: `Middle is the sensible default to plan on. As a stress test, on cautious returns needs last in only ${percent(cautious.needsLast)} of market histories: agree now what you'd cut after a poor decade.`, flip: "If you'd rather not count on cutting later, plan on cautious and accept what it funds." };
    },
    basisOf: (p) => JSON.stringify([p.assumptions.returnBefore, p.assumptions.returnAfter, p.assumptions.volatilityBefore, p.assumptions.volatilityAfter]),
    revisitMonths: 12,
  });

  if (plan.assumptions.fees > 0.003) {
    out.push({
      key: "fees",
      stage: "investing",
      question: "Pay less to invest?",
      why: `You pay ${rate(plan.assumptions.fees)} of your savings a year in fund and advice fees, every year, in good markets and bad.`,
      advisor: "planner",
      needs: ["savings"],
      after: [],
      provisional: null,
      priced: true,
      options: [
        { id: "keep", label: `Keep ${rate(plan.assumptions.fees)}`, detail: "What you pay today.", current: true },
        {
          id: "lower",
          label: "Cut to about 0.25%",
          detail: "Low-cost index funds, and advice paid by the hour or a flat fee.",
          apply: (p) => ({ ...p, assumptions: { ...p.assumptions, fees: 0.0025 } }),
          actions: [
            { text: "Add up what you pay a year, in dollars, for funds and advice", who: "you", dueDays: 30 },
            { text: "Interview a flat-fee or hourly fiduciary planner, and compare low-cost index funds with what you hold", who: "planner", dueDays: 90 },
          ],
        },
      ],
      advise: byObjective,
      basisOf: (p) => JSON.stringify([p.assumptions.fees]),
      revisitMonths: 12,
    });
  }

  const mixes = [...new Set([0.4, 0.6, 0.8, plan.investing.stocksAfter])].sort();
  out.push({
    key: "mix",
    stage: "investing",
    question: "How much in stocks once freedom starts?",
    why: `More in stocks earns more on average but swings harder, and losses in the first years of withdrawals do the most damage. The plan assumes stocks earn about ${percent(EQUITY_PREMIUM)} a year more than high-quality bonds, after inflation.`,
    advisor: "planner",
    needs: ["savings", "spending"],
    after: ["freedom-date"],
    provisional: null,
    priced: true,
    options: mixes.map((s) => ({
      id: `stocks-${Math.round(s * 100)}`,
      label: `${percent(s)} stocks, ${percent(1 - s)} bonds`,
      detail: `About ${percent(freedomMarkets({ ...plan, investing: { ...plan.investing, stocksAfter: s } }).ret)} a year after inflation, swinging about ${percent(freedomMarkets({ ...plan, investing: { ...plan.investing, stocksAfter: s } }).swing)} in a typical year.`,
      apply: (p: Plan) => ({ ...p, investing: { ...p.investing, stocksAfter: s } }),
      current: Math.abs(s - plan.investing.stocksAfter) < 1e-9,
      actions: Math.abs(s - plan.investing.stocksAfter) < 1e-9 ? [] : [{ text: `Plan to move savings to about ${percent(s)} stocks over the five years before freedom, and rebalance each year`, who: "planner" as Advisor, dueDays: null }],
    })),
    advise: byObjective,
    basisOf: (p) => JSON.stringify([p.investing.stocksAfter, p.assumptions.returnAfter, p.assumptions.volatilityAfter]),
    revisitMonths: 24,
  });

  const flexible = plan.goals.some((g) => g.priority !== "need" && g.frequency === "recurring" && g.amount > 0);
  if (flexible) {
    const rules: { id: string; label: string; detail: string; rule: Guardrail | null }[] = [
      { id: "none", label: "Spend as planned, whatever markets do", detail: "", rule: null },
      { id: "cut-10", label: "Trim yearly wants and wishes 10% after a bad run", detail: "In any year that starts with savings more than 20% behind where the plan expected. One-off purchases go ahead.", rule: { behind: 0.2, cut: 0.1 } },
      { id: "cut-25", label: "Trim yearly wants and wishes 25% after a bad run", detail: "Same trigger, a deeper cut.", rule: { behind: 0.2, cut: 0.25 } },
    ];
    const same = (a: Guardrail | null, b: Guardrail | null) => (a === null || b === null ? a === b : a.behind === b.behind && a.cut === b.cut);
    out.push({
      key: "guardrail",
      stage: "investing",
      question: "Will you spend less after a bad run in the markets?",
      why: "Agreeing now to trim wants and wishes for a year or two after a fall is one of the cheapest ways to make the money last; needs aren't touched.",
      advisor: "you",
      needs: ["spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: rules.map((x) => ({
        id: x.id,
        label: x.label,
        detail: x.detail,
        apply: (p: Plan) => ({ ...p, investing: { ...p.investing, guardrail: x.rule } }),
        current: same(plan.investing.guardrail, x.rule),
        actions: x.rule ? [{ text: `Each January in freedom, compare savings with the plan; if more than ${percent(x.rule.behind)} behind, trim recurring wants and wishes by ${percent(x.rule.cut)} that year`, who: "you" as Advisor, dueDays: null }] : [],
      })),
      advise: (ev) => {
        const none = ev.find((e) => e.option.id === "none")?.metrics;
        if (!none) return { recommended: null, reason: "Working out the figures…", flip: null };
        const better = ev.filter((e) => e.option.id !== "none" && e.metrics && e.metrics.lasts - none.lasts >= 0.03);
        if (!better.length) return { recommended: "none", reason: `A guardrail barely changes things here: the money lasts in ${percent(none.lasts)} of market histories either way.`, flip: null };
        const pick = better[0];
        const m = pick.metrics!;
        return {
          recommended: pick.option.id,
          reason: `The money lasts in ${percent(m.lasts)} of market histories instead of ${percent(none.lasts)}, and you'd be trimming in about ${percent(m.cutShare ?? 0)} of years.`,
          flip: "If a cut would spoil plans you can't move, like a family trip booked years ahead, keep wants as they are and save a little more instead.",
        };
      },
      basisOf: (p) => JSON.stringify([p.investing.guardrail, p.goals.filter((g) => g.priority !== "need").map((g) => [g.id, r2(g.amount)])]),
      revisitMonths: 24,
    });
  }

  /* --- home and legacy */

  const legacyOrder = plan.legacy.mode === "preserve" ? ["preserve", "half", "spend"] : plan.legacy.mode === "target" ? ["target", "spend"] : ["spend"];
  const half = availableLevers({ ...plan, legacy: { ...plan.legacy, mode: "preserve" } }).find((l) => l.id === "legacy-half");
  out.push({
    key: "legacy",
    stage: "legacy",
    question: "How much do you mean to leave?",
    why: `Today the plan ${plan.legacy.mode === "preserve" ? "keeps your savings intact for the next generation" : plan.legacy.mode === "target" ? `leaves ${money(plan.legacy.target)}` : "spends your savings over your lives"}. A legacy is a goal like any other, and it costs.`,
    advisor: "estate",
    needs: ["savings", "asset", "policy"],
    after: ["freedom-date"],
    provisional: null,
    priced: true,
    options: [
      { id: "preserve", label: "Keep the savings intact", detail: "Live off returns; pass the principal on.", apply: (p) => ({ ...p, legacy: { ...p.legacy, mode: "preserve" } }), current: plan.legacy.mode === "preserve" },
      ...(plan.legacy.mode === "target" ? [{ id: "target", label: `Leave ${money(plan.legacy.target)}`, detail: "Your target as it stands.", current: true }] : []),
      ...(half ? [{ id: "half", label: "Leave half the principal", detail: "Still passes on wealth, and lets you spend part of it.", apply: half.apply }] : []),
      { id: "spend", label: "Spend it over your lives", detail: "Whatever's left, plus the home, passes on.", apply: (p) => ({ ...p, legacy: { ...p.legacy, mode: "spend" } }), current: plan.legacy.mode === "spend" },
    ],
    advise: (ev, obj) => firstSafe(ev, obj, legacyOrder, (e) => `It's what you intend, and needs still last in ${percent(e.metrics!.needsLast)} of market histories. Heirs would get about ${money(e.metrics!.legacy)} after their tax.`),
    basisOf: (p) => JSON.stringify([p.legacy, r2(p.savings.balance)]),
    revisitMonths: 24,
  });

  const home = plan.assets.find((a) => a.kind === "home" && a.purchaseGoal === null && !a.sale && a.value > 0);
  const downsizeLever = home ? availableLevers(plan).find((l) => l.id === "downsize") : undefined;
  if (home && downsizeLever) {
    out.push({
      key: "home",
      stage: "legacy",
      question: "Stay in the home, or downsize later?",
      why: `The home is worth about ${money(home.value - (home.loan?.balance ?? 0))} to you after the loan. The plan never spends it unless you sell.`,
      advisor: "you",
      needs: ["asset", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: [
        { id: "stay", label: "Stay", detail: "Keep it for life; it passes on with everything else.", current: true },
        { id: "downsize", label: downsizeLever.label, detail: downsizeLever.detail, apply: downsizeLever.apply },
      ],
      advise: (ev, obj) => firstSafe(ev, obj, ["stay", "downsize"], (e) => `Needs are safe staying put (${percent(e.metrics!.needsLast)} of market histories). Downsizing is a choice about how you want to live, not one the money forces.`),
      basisOf: (p) => JSON.stringify(p.assets.filter((a) => a.kind === "home").map((a) => [a.id, a.sale, r2(a.value)])),
      revisitMonths: 36,
    });
  }

  const delay = availableLevers(plan).find((l) => l.id === "delay-purchase");
  if (delay) {
    out.push({
      key: "purchase-timing",
      stage: "legacy",
      question: delay.label.replace(/^Buy (.+) five years later$/, "When to buy $1?"),
      why: "A large purchase at the start of freedom takes money out just when a bad market would hurt most. Buying later keeps it invested and shortens the years of upkeep.",
      advisor: "planner",
      needs: ["spending", "savings"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: [
        { id: "planned", label: "As planned", detail: "", current: true },
        { id: "later", label: "Five years later", detail: delay.detail, apply: delay.apply },
      ],
      advise: (ev, obj) => {
        const planned = ev.find((e) => e.option.id === "planned")?.metrics;
        const later = ev.find((e) => e.option.id === "later")?.metrics;
        if (!planned || !later) return { recommended: null, reason: "Working out the figures…", flip: null };
        if (safe(planned, obj) && planned.fundedRatio >= 1) return { recommended: "planned", reason: `Everything is funded and needs are safe (${percent(planned.needsLast)} of market histories) buying when you planned. Enjoy it sooner.`, flip: `Waiting raises the chance the money lasts from ${percent(planned.lasts)} to ${percent(later.lasts)}.` };
        return { recommended: "later", reason: `Buying five years later takes funding from ${pct(planned.fundedRatio)} to ${pct(later.fundedRatio)}, and needs last in ${percent(later.needsLast)} of market histories.`, flip: "Renting there for a few summers first is a way to test the place before buying." };
      },
      basisOf: (p) => JSON.stringify(p.goals.filter((g) => g.frequency === "once").map((g) => [g.id, r2(g.amount * g.count), g.start])),
      revisitMonths: 12,
    });
  }

  return out;
}

/* --------------------------------------------------------------- status */

export interface Status {
  record: DecisionRecord | null;
  /** Why a recorded decision is worth another look; empty when it isn't. */
  revisit: string[];
  /** Checks on the figures it rests on that hold it up. */
  checks: Check[];
  /** Decisions that come first and aren't decided yet. */
  waitingOn: Decision[];
}

/** The decision recorded last for this key. */
export function latestRecord(plan: Plan, key: string): DecisionRecord | null {
  for (let i = plan.decisions.length - 1; i >= 0; i--) if (plan.decisions[i].key === key) return plan.decisions[i];
  return null;
}

const monthsSince = (iso: string, today: Date) => {
  const d = new Date(iso);
  return (today.getFullYear() - d.getFullYear()) * 12 + (today.getMonth() - d.getMonth());
};

/** `advice`: what the advisor recommends today, to notice when it no longer matches what you decided. */
export function statusOf(plan: Plan, d: Decision, all: Decision[], checks: Check[], advice: Advice | null, today: Date = new Date()): Status {
  const record = latestRecord(plan, d.key);
  const revisit: string[] = [];
  if (record) {
    if (record.basis !== d.basisOf(plan)) revisit.push(`Something it rested on has changed since ${new Date(record.date).toLocaleDateString("en-US", { month: "long", year: "numeric" })}.`);
    // What's in effect: the option the plan reflects now, or for one that changes no figure, what you chose.
    const chosen = d.options.find((o) => o.id === record.choice);
    const inEffect = chosen && (chosen.current || !chosen.apply) ? record.choice : d.options.find((o) => o.current)?.id;
    const now = advice?.recommended ?? null;
    const followed = record.choice === record.recommended;
    if (now && now !== inEffect && (followed || now !== record.recommended)) {
      revisit.push(`The advisor would now choose "${d.options.find((o) => o.id === now)?.label ?? now}".`);
    }
    if (d.revisitMonths !== null && monthsSince(record.date, today) >= d.revisitMonths) revisit.push(`It's been ${duration(monthsSince(record.date, today))} since you decided.`);
  }
  const waitingOn = all.filter((o) => o !== d && d.after.some((a) => o.key === a || o.key.startsWith(`${a}:`)) && !latestRecord(plan, o.key));
  return { record, revisit, checks: blocking(checks, d.needs), waitingOn };
}

export const canRecord = (s: Status) => s.checks.length === 0 && s.waitingOn.length === 0;

/** Undecided and ready, or decided and worth another look. */
export const needsAttention = (s: Status) => (s.record ? s.revisit.length > 0 : canRecord(s));

/** Applies the chosen option and records the decision with its actions. */
export function recordDecision(
  plan: Plan,
  d: Decision,
  choice: Option,
  entry: { agreed: boolean[]; note: string; advice: Advice; metrics: DecisionMetrics | null },
  today: Date = new Date(),
): Plan {
  const next = choice.apply ? choice.apply(plan) : plan;
  const day = (days: number) => {
    const t = new Date(today);
    t.setDate(t.getDate() + days);
    return isoDay(t);
  };
  const actions: ActionItem[] = (choice.actions ?? []).map((a) => ({ id: newId(), text: a.text, who: a.who, due: a.dueDays === null ? null : day(a.dueDays), done: null }));
  const record: DecisionRecord = {
    id: newId(),
    key: d.key,
    date: today.toISOString(),
    question: d.question,
    choice: choice.id,
    choiceLabel: choice.label,
    recommended: entry.advice.recommended,
    reason: entry.advice.reason,
    provisional: d.provisional !== null,
    agreed: entry.agreed,
    note: entry.note.trim(),
    metrics: entry.metrics,
    basis: d.basisOf(next),
    actions,
  };
  return { ...next, decisions: [...next.decisions, record] };
}

/** Marks an action done (today) or open again. */
export function setActionDone(plan: Plan, actionId: string, done: boolean, today: Date = new Date()): Plan {
  return {
    ...plan,
    decisions: plan.decisions.map((r) => (r.actions.some((a) => a.id === actionId) ? { ...r, actions: r.actions.map((a) => (a.id === actionId ? { ...a, done: done ? isoDay(today) : null } : a)) } : r)),
  };
}

/** Actions from the decisions that stand (the latest per key), open ones first, by due date. */
export function standingActions(plan: Plan): { action: ActionItem; record: DecisionRecord }[] {
  const latest = new Map<string, DecisionRecord>();
  for (const r of plan.decisions) latest.set(r.key, r);
  const out = [...latest.values()].flatMap((record) => record.actions.map((action) => ({ action, record })));
  return out.sort((a, b) => Number(!!a.action.done) - Number(!!b.action.done) || (a.action.due ?? "9999").localeCompare(b.action.due ?? "9999"));
}

/** Plain-data results posted back by the worker: metrics per decision key and option id. */
export type PricedOptions = Record<string, Record<string, DecisionMetrics>>;

/** Prices every option that changes the plan. Heavy: run it in a worker. */
export function priceDecisions(plan: Plan, today: Date = new Date()): PricedOptions {
  const out: PricedOptions = {};
  const base = decisionMetrics(plan, today);
  for (const d of decisionsFor(plan, today)) {
    if (!d.priced) continue;
    out[d.key] = Object.fromEntries(d.options.map((o) => [o.id, o.apply ? decisionMetrics(o.apply(plan), today) : base]));
  }
  return out;
}


/* ----------------------------------------------------------------- view */

export interface DecisionView {
  decision: Decision;
  evaluated: Evaluated[];
  advice: Advice;
  status: Status;
}

/** Every decision with its options priced (where `priced` has them), its advice and its status. */
export function advisorView(plan: Plan, priced: PricedOptions | null, material: Map<string, number> | null, today: Date = new Date()): { checks: Check[]; items: DecisionView[] } {
  const checks = checkFigures(plan, today, material ?? undefined);
  const decisions = decisionsFor(plan, today);
  const items = decisions.map((decision) => {
    const evaluated = decision.options.map((option) => ({ option, metrics: priced?.[decision.key]?.[option.id] ?? null }));
    const advice = decision.advise(evaluated, plan.objective);
    return { decision, evaluated, advice, status: statusOf(plan, decision, decisions, checks, advice, today) };
  });
  return { checks, items };
}

/** What the worker posts back: plain data only. */
export interface AdvisorSnapshot {
  priced: PricedOptions;
  /** Points of funding each figure moves at ±10%, by figure key. */
  material: [string, number][];
  /** Decisions that are ready to make or worth another look. */
  attention: number;
}

export function advisorSnapshot(plan: Plan, today: Date = new Date()): AdvisorSnapshot {
  const priced = priceDecisions(plan, today);
  const material = materiality(plan, listFigures(plan), today);
  const { items } = advisorView(plan, priced, material, today);
  return { priced, material: [...material], attention: items.filter((i) => needsAttention(i.status)).length };
}
