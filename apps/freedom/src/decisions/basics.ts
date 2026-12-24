import { accountLabel, bucketTotals } from "@kumiren/engine/accounts";
import { ageAt, retireMonth, SURVIVOR_SPENDING } from "@kumiren/engine";
import { heirsStanding } from "@kumiren/engine/taxplan";
import { earlyDeath } from "./memo";
import { hasRoomToSpare } from "../narrative";
import { ageLabel, count, estimate, fundedPercent, money, plural, roundUpShown } from "@kumiren/engine/format";
import { ACCOUNT_KINDS, newId, type Account, type PersonIndex, type Plan } from "@kumiren/engine/plan";
import { nameOf, oneOfYou } from "@kumiren/engine/people";
import { r2, setBaseline } from "./helpers";
import { meetsBars } from "./answer";
import { barsText, standingText } from "./objective";
import type { Decision, DecisionContext, StageModule } from "./types";

/** Six months of everyday living, to the nearest thousand. */
const cushionOf = (plan: Plan) => {
  const living = plan.goals.filter((g) => g.category === "living" && g.frequency === "recurring").reduce((a, g) => a + (g.amount * g.count) / Math.max(1, g.everyYears), 0);
  return Math.round(living / 2 / 1_000) * 1_000;
};

/** Accounts with a beneficiary form, which overrides a will: retirement accounts (Roth too) and HSAs; brokerage and cash have none unless titled transfer-on-death. */
export const hasBeneficiaryForm = (a: Account) => ACCOUNT_KINDS[a.kind].bucket !== "taxable" && ACCOUNT_KINDS[a.kind].bucket !== "cash";

/** Accounts holding money whose beneficiary the household hasn't said is named and current. None when savings aren't kept as accounts: there is nothing to ask about. */
export const beneficiariesToConfirm = (plan: Plan): Account[] =>
  plan.savings.detail === "accounts" ? plan.savings.accounts.filter((a) => hasBeneficiaryForm(a) && a.balance > 0 && a.beneficiary !== "yes") : [];

function decide(ctx: DecisionContext): Decision[] {
  const { plan, today, nowMonth: nowM, couple, working, latest } = ctx;
  const out: Decision[] = [];

  /* --- basics */

  const mix = plan.savings.detail === "total" ? null : bucketTotals(plan.savings);
  // Named to the precision it is shown in, up: the target stated is the target to reach.
  const cushion = roundUpShown(cushionOf(plan));
  if (working.length && mix && cushion > 0 && mix.cash < cushion) {
    out.push({
      key: "emergency-cash",
      stage: "basics",
      question: "Keep six months of living costs in cash?",
      why: `While you're working, a job loss or a big repair shouldn't force a sale in a bad market. Six months of everyday living is about ${estimate(cushion)}; cash and savings accounts hold ${money(mix.cash)}.`,
      advisor: "you",
      needs: ["savings", "spending"],
      after: [],
      provisional: null,
      priced: false,
      options: [
        { id: "build", label: `Build cash to ${estimate(cushion)}`, detail: `Move ${estimate(cushion - mix.cash)} from brokerage, or direct new saving there until it's full.`, actions: [{ text: `Bring cash and savings accounts up to ${estimate(cushion)}`, who: "you", dueDays: 180 }] },
        { id: "keep", label: "Keep it as it is", detail: "Rely on brokerage or credit for surprises.", current: true },
      ],
      advise: () => ({ recommended: "build", reason: `Cash is the one asset you can spend at any time without selling. ${estimate(cushion - mix.cash)} more is enough for six months.`, flip: "If you have steady pay, a home-equity line or a large brokerage account, three months may be enough." }),
      basisOf: ({ plan: p }) => JSON.stringify([r2(bucketTotals(p.savings).cash), r2(cushionOf(p))]),
      revisitMonths: 12,
    });
  }

  if (couple) {
    plan.people.forEach((person, i) => {
      if (retireMonth(person) <= nowM || person.workIncome <= 0) return;
      const p = { ...person, name: nameOf(person, i) };
      const j = i === 0 ? 1 : 0;
      const other = { ...plan.people[j], name: nameOf(plan.people[j], j) };
      const age = Math.floor(ageAt(p, nowM)) + 1;
      const check = earlyDeath(plan, { person: i as PersonIndex, age, spending: SURVIVOR_SPENDING, pay: p.workIncome }, today);
      if (check.coverNeeded <= 0) return;
      // Up to the next $10,000, never down: the amount named is the amount entered.
      const cover = Math.ceil(check.coverNeeded / 10_000) * 10_000;
      out.push({
        key: `life-cover:${i}`,
        stage: "basics",
        question: `Protect ${other.name} if ${p.name} dies while working?`,
        why: `If ${p.name} died at ${age}, ${other.name}'s plan would have the core ${fundedWords(check.survivor.onPlan.coreCoverage)} instead of ${fundedWords(check.base.onPlan.coreCoverage)}: their pay and saving would stop. About ${estimate(cover)} more cover until ${p.name} stops working would bring the plan back to about where it is today.`,
        advisor: "insurance",
        needs: ["pay", "policy", "savings", "spending"],
        after: [],
        provisional: null,
        priced: false,
        options: [
          {
            id: "term",
            label: `${estimate(cover)} of term life insurance to ${ageLabel(p.retireAge)}`,
            detail: "Level term, ending when they'd stop working. Enter the premium once you have quotes.",
            apply: (q) => ({ ...q, policies: [...q.policies, { id: newId(), name: "", insured: i as PersonIndex, kind: "term", benefit: cover, premium: 0, ends: { type: "age", person: i as PersonIndex, age: Math.ceil(p.retireAge) } }] }),
            actions: [
              { text: `Get quotes for ${estimate(cover)} of level term life on ${p.name} to ${Math.ceil(p.retireAge)}, from an independent broker`, who: "insurance", dueDays: 60 },
              { text: `Enter the premium on Money → Protection once you've chosen a policy`, who: "you", dueDays: 90 },
            ],
          },
          { id: "none", label: "Rely on what we have", detail: `${other.name} would manage on savings, Social Security and a lower lifestyle.`, current: true },
        ],
        advise: () => ({
          recommended: "term",
          reason: `Term life insurance is cheap while you're working and in good health, and it's the only thing that replaces pay that stops. It ends when ${p.name} would stop working, when the risk ends too.`,
          flip: `If ${other.name} would rather work longer or spend less than pay premiums, or ${p.name} has enough cover through work that continues after leaving, skip it.`,
        }),
        urgency: "soon",
        questions: [
          "How long should the term run: until we stop working, or until everything is funded?",
          "Would two smaller policies with different end dates (a ladder) cost less?",
          "How much do we already have through work, and is it portable?",
        ],
        basisOf: ({ plan: q }) => JSON.stringify([r2(q.people[i].workIncome), q.people[i].retireAge, q.policies.filter((x) => x.insured === i).map((x) => r2(x.benefit))]),
        revisitMonths: 24,
      });
    });
  }

  if (plan.people.some((p) => p.lifeExpectancy >= 85)) {
    const ltc = plan.baseline.find((b) => b.id === "long-term-care");
    const on = !!ltc?.enabled && ltc.amount > 0;
    const insuring = latest("long-term-care")?.choice === "insure";
    out.push({
      key: "long-term-care",
      stage: "basics",
      question: "How will you pay for care late in life?",
      why: `The plan runs into your ${Math.floor(Math.max(...plan.people.map((p) => p.lifeExpectancy)) / 10) * 10}s. Care at home or in a facility often runs ${estimate(ltc?.amount ?? 80_000)} a year or more, and Medicare doesn't pay for ongoing care.`,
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
        if (meetsBars(self, obj)) return { recommended: "self", reason: `With care paid from savings, both bars still hold. ${standingText(self)} Self-funding keeps the money yours if you never need care.`, flip: "If a long stay in care would be ruinous for the survivor, insuring part of it caps the risk." };
        if (meetsBars(off, obj)) return { recommended: "insure", reason: `Care is what tips the plan. With it: ${standingText(self)} Without it: ${standingText(off)} Insurance spreads the cost of a long stay in care.`, flip: "Premiums can rise; a hybrid policy fixes them but costs more up front." };
        return { recommended: "self", reason: `Even without care the plan misses a bar. ${barsText(obj)} Without care: ${standingText(off)} So insurance wouldn't fix that. Keep the cost in the plan, and close the gap with the freedom date and saving.`, flip: "Once both bars are met, look again: insurance may then be what keeps them met with care." };
      },
      urgency: on ? "later" : "soon",
      questions: ["Self-fund, traditional long-term care policy, or a hybrid life insurance policy: what fits us?"],
      basisOf: ({ plan: p }) => JSON.stringify([p.baseline.find((b) => b.id === "long-term-care"), p.people.map((x) => x.lifeExpectancy)]),
      revisitMonths: 36,
    });
  }

  // A beneficiary form overrides a will, so the accounts that have one are named until the household says each is named and current.
  const unconfirmed = beneficiariesToConfirm(plan);
  const names = unconfirmed.map((a) => accountLabel(a, plan.people, plan.savings.accounts));
  const named = names.length > 6 ? `${names.slice(0, 5).join(", ")} and ${count(names.length - 5)} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join("");
  out.push({
    key: "estate-documents",
    stage: "basics",
    question: "Are your wills, powers of attorney and beneficiaries up to date?",
    why:
      `Without them, state law and old beneficiary forms decide who inherits, and who makes decisions if ${oneOfYou(plan.people)} can't.` +
      (plan.legacy.mode !== "spend" ? " Your plan intends to leave money, which makes this matter more." : "") +
      (unconfirmed.length > 0
        ? ` ${count(unconfirmed.length)} ${plural(unconfirmed.length, "account has", "accounts have")} no beneficiary confirmed: ${named}. A beneficiary form overrides a will; say on Money, under savings, which ones are named and current.`
        : ""),
    advisor: "estate",
    needs: [],
    after: [],
    provisional: null,
    priced: false,
    options: [
      // Not offered while an account's beneficiary is unconfirmed: the item isn't done until each is.
      ...(unconfirmed.length === 0 ? [{ id: "current", label: "Done, and reviewed in the last five years", detail: "Wills or a trust, financial and health-care powers of attorney, and every account's beneficiary." }] : []),
      {
        id: "update",
        label: "Make them, or bring them up to date",
        detail: "Missing, older than five years, or written before a move, a marriage, a birth or a death.",
        actions: [
          { text: "Book an estate planning attorney in your home state: wills or a trust, powers of attorney, health-care directives", who: "estate", dueDays: 90 },
          { text: unconfirmed.length > 0 ? `Check the beneficiary on ${named}, and on every life insurance policy` : "Check the beneficiary on every retirement account and life insurance policy", who: "you", dueDays: 30 },
        ],
      },
    ],
    advise: () => ({ recommended: null, reason: "Only you know whether they're done. If you're not sure, they need a look.", flip: null }),
    urgency: plan.legacy.mode !== "spend" ? "soon" : undefined,
    questions: [
      "Do we need a revocable living trust, or are wills enough?",
      "Are beneficiary designations on every retirement account and policy current?",
      "Most heirs must empty an inherited retirement account within 10 years. Which accounts are best to leave, and which to spend?",
      "Powers of attorney and health care directives for both of us: are they done?",
      // Raised when heirs' income tax on pre-tax money is a bill that matters: who gets which account changes it.
      ...(heirsStanding(ctx.result.heirsTax).material
        ? [
            "Should pre-tax accounts go to the heir with the lowest income, and Roth and brokerage to the others?",
            ...(plan.goals.some((g) => g.category === "giving" && g.amount > 0) ? ["Should a charity be the beneficiary of pre-tax money, so that what we meant to give carries no income tax?"] : []),
          ]
        : []),
    ],
    // The unconfirmed accounts join the basis only while there are any, so a household without them keeps the records it made.
    basisOf: ({ plan: p }) => {
      const left = beneficiariesToConfirm(p).map((a) => a.id);
      return JSON.stringify(left.length > 0 ? [p.people.length, p.legacy.mode, left] : [p.people.length, p.legacy.mode]);
    },
    revisitMonths: 60,
  });

  return out;
}

/** A steady-path funding share as it is said: "funded" at 100%, with "room to spare" only for a clear margin, never above 100%. */
const fundedWords = (ratio: number) => (hasRoomToSpare(ratio, 1) ? "fully funded, with room to spare" : ratio >= 0.995 ? "fully funded" : `${fundedPercent(ratio)} funded`);

export const basics: StageModule = {
  id: "basics", title: "Safety nets", heading: "Put the safety nets in first", lead: "Cash for surprises, protection if one of you dies early, care late in life, and the documents that say what you want. None of it is exciting; all of it comes first.",
  decide,
};
