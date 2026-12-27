import { DRAFT_KEY } from "../pages/decide/checkin/draft";
import { project } from "@kumiren/engine";
import { completeReview } from "../review";
import { blankPlan, samplePlan, type Account, type AccountKind, type ActionItem, type DecisionRecord, type Goal, type GoalCategory, type Plan, type PersonIndex } from "@kumiren/engine/plan";

/**
 * Made-up households that put the app in states the sample never reaches, so every interface change
 * can be looked at in them (see `docs/reviewing-the-interface.md`). Every figure is synthetic.
 */
export interface Household {
  id: string;
  /** One line on what state it puts the app in. */
  description: string;
  plan: (today: Date) => Plan;
  /** Browser storage this household needs beside its plan (the app keeps check-in drafts there). */
  storage?: (today: Date) => Record<string, string>;
}

const account = (id: string, kind: AccountKind, owner: PersonIndex | "joint", balance: number, monthlyContribution: number, name = "", provider = ""): Account => ({
  id,
  name,
  provider,
  kind,
  owner,
  balance,
  monthlyContribution,
  employerMatch: 0,
});

/** Savings held as accounts, with the totals the plan keeps beside them. */
const withAccounts = (plan: Plan, accounts: Account[]): Plan => ({
  ...plan,
  savings: {
    ...plan.savings,
    detail: "accounts",
    accounts,
    balance: accounts.reduce((s, a) => s + a.balance, 0),
    monthlyContribution: accounts.reduce((s, a) => s + a.monthlyContribution + a.employerMatch, 0),
  },
});

const sample = (): Plan => samplePlan();

const single = (): Plan => {
  const p = samplePlan();
  const alex = p.people[0];
  return {
    ...p,
    people: [{ ...alex, workIncome: 95_000, vision: "" }],
    savings: { ...p.savings, balance: 820_000, monthlyContribution: 4_000 },
    assets: p.assets.filter((a) => a.id === "a-tampa").map((a) => ({ ...a, owner: 0, loan: null })),
    policies: [],
    goals: p.goals
      .filter((g) => g.id !== "g-nc-buy" && g.id !== "g-nc-run")
      .map((g) => ({ ...g, amount: g.id === "g-living" ? 62_000 : g.amount, votes: [g.votes[0]] })),
    legacy: { ...p.legacy, mode: "spend", target: 0 },
    income: p.income.filter((i) => i.kind === "social-security" && i.person === 0),
  };
};

const retired = (today: Date): Plan => {
  const p = samplePlan();
  const year = today.getFullYear();
  const [a, j] = p.people;
  return withAccounts(
    {
      ...p,
      people: [
        { ...a, birthYear: year - 68, retireAge: 62, workIncome: 0, lifeExpectancy: 92 },
        { ...j, birthYear: year - 66, retireAge: 63, workIncome: 0, lifeExpectancy: 94 },
      ],
      assets: p.assets.filter((x) => x.id === "a-tampa").map((x) => ({ ...x, loan: null })),
      policies: [],
      goals: p.goals
        .filter((g) => g.id !== "g-nc-buy" && g.id !== "g-nc-run")
        .map((g) => ({ ...g, amount: g.id === "g-living" ? 74_000 : g.amount, end: g.end.type === "age" ? { type: "age", person: 0, age: 82 } : g.end })),
      legacy: { mode: "spend", target: 0, countAssets: true },
      income: [
        { id: "i-ss-a", kind: "social-security", name: "", person: 0, amount: 38_000, claimAge: 67 },
        { id: "i-ss-j", kind: "social-security", name: "", person: 1, amount: 27_500, claimAge: 66 },
      ],
      setupDone: false,
    },
    [
      account("k-1", "traditional-ira", 0, 900_000, 0, "", "Fidelity"),
      account("k-2", "traditional-ira", 1, 540_000, 0, "", "Vanguard"),
      account("k-3", "roth-ira", "joint", 260_000, 0, "", "Schwab"),
      account("k-4", "brokerage", "joint", 180_000, 0, "", "Schwab"),
      account("k-5", "cash", "joint", 80_000, 0, "Two years of cash"),
    ],
  );
};

const underfunded = (): Plan => {
  const p = samplePlan();
  const [a, j] = p.people;
  return {
    ...p,
    people: [
      { ...a, retireAge: 55, workIncome: 0 },
      { ...j, retireAge: 56, workIncome: 60_000 },
    ],
    savings: { ...p.savings, balance: 85_000, monthlyContribution: 600 },
    assets: p.assets.map((x) => (x.id === "a-tampa" ? { ...x, loan: { balance: 410_000, rate: 0.0525, monthlyPayment: 2_700 } } : x)),
    policies: [],
    legacy: { mode: "target", target: 1_000_000, countAssets: true },
    goals: p.goals.map((g) => (g.id === "g-living" ? { ...g, amount: 120_000 } : g)),
  };
};

const wellfunded = (): Plan => {
  const p = samplePlan();
  const [a, j] = p.people;
  return {
    ...p,
    people: [
      { ...a, retireAge: 58, workIncome: 0 },
      { ...j, retireAge: 58, workIncome: 140_000 },
    ],
    savings: { ...p.savings, balance: 6_800_000, monthlyContribution: 14_000 },
    assets: p.assets.map((x) => (x.id === "a-tampa" ? { ...x, loan: null } : x)),
    legacy: { mode: "preserve", target: 2_000_000, countAssets: true },
  };
};

/**
 * Funded on their plan, with a set amount to leave that they would cut first: a worse market takes some of
 * it (and a wish or two) before it touches wants.
 */
const legacyCore = (): Plan => {
  const p = samplePlan();
  const [a, j] = p.people;
  return {
    ...p,
    people: [
      { ...a, retireAge: 60, workIncome: 0 },
      { ...j, retireAge: 60, workIncome: 110_000 },
    ],
    savings: { ...p.savings, balance: 5_400_000, monthlyContribution: 6_000 },
    legacy: { mode: "target", target: 2_000_000, countAssets: false },
    cutOrder: ["legacy", "wish", "want"],
  };
};

/** The sample with its setup recorded long enough ago that a check-in is due. */
const checkinDue = (today: Date): Plan => {
  const p = samplePlan();
  const then = new Date(today.getFullYear(), today.getMonth() - 9, Math.min(today.getDate(), 28));
  const done = completeReview(p, project(p, { today: then, runs: 200, skipEarliest: true }), { kind: "setup", changes: [], notes: "" }, then);
  return { ...done, synthetic: true };
};

const checkinHalf = (today: Date): Record<string, string> => {
  const plan = checkinDue(today);
  // The plan as it was when this check-in began: smaller savings, so "since last time" has something to show.
  const before: Plan = { ...plan, savings: { ...plan.savings, balance: plan.savings.balance - 60_000 } };
  return {
    [DRAFT_KEY]: JSON.stringify({
      at: today.getTime(),
      historyLength: plan.reviews.history.length,
      done: ["checkin-since", "checkin-balances", "checkin-life"],
      before,
      life: { income: { on: true, note: "Jordan is going down to four days a week." }, health: { on: false, note: "" } },
      notes: "",
      sameOk: false,
    }),
  };
};

const CATEGORIES: GoalCategory[] = ["living", "home", "travel", "health", "family", "giving", "other", "property"];
const PRIORITY_CYCLE = ["need", "want", "wish"] as const;

const longNames = (): Plan => {
  const p = samplePlan();
  const [a, j] = p.people;
  const goals: Goal[] = Array.from({ length: 18 }, (_, i) => ({
    ...p.goals[i % p.goals.length],
    id: `g-long-${i}`,
    name: `${["Everyday living in the house by the lake, as it is today", "A long summer of slow travel through the smaller towns of Portugal and northern Spain", "Helping both grandchildren through their first years of university", "Replace the car, the other car, and the boat trailer"][i % 4]} (${i + 1})`,
    category: CATEGORIES[i % CATEGORIES.length],
    amount: 1_500 * (i + 2),
    priority: PRIORITY_CYCLE[i % 3],
    votes: [PRIORITY_CYCLE[i % 3], PRIORITY_CYCLE[(i + 1) % 3]],
    note: i % 3 === 0 ? "A note that runs on for a while, to see how the row copes when someone writes a whole paragraph about a single goal and its history." : "",
    asset: undefined,
  }));
  const kinds: AccountKind[] = ["401k", "roth-401k", "traditional-ira", "roth-ira", "hsa", "brokerage", "cash", "403b", "457b", "sep-ira"];
  const accounts = Array.from({ length: 14 }, (_, i) =>
    account(`k-long-${i}`, kinds[i % kinds.length], i % 3 === 2 ? "joint" : ((i % 2) as PersonIndex), 40_000 + 31_000 * i, 150 * (i % 5), i % 2 === 0 ? `The account we opened with the second employer in 20${10 + i}` : "", "Fidelity Investments and Trust Company"),
  );
  return withAccounts(
    {
      ...p,
      people: [
        { ...a, name: "Alexandria Montgomery-Featherstonehaugh", vision: `${a.vision} ${a.vision}` },
        { ...j, name: "Bartholomew Wolstenholme-Ravenscroft", vision: `${j.vision} ${j.vision}` },
      ],
      assets: p.assets.map((x) => ({ ...x, name: x.id === "a-tampa" ? "The Tampa residence with the long driveway and the detached garage apartment" : "North Carolina mountain retreat and the acreage behind it" })),
      goals: [...goals, ...p.goals.filter((g) => g.asset)],
    },
    accounts,
  );
};

/** Three decisions in: some of what they take is late, waiting, done, or years off, and the plan counts on it already. */
const carryingOut = (today: Date): Plan => {
  const p = samplePlan();
  const on = (days: number) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const saving = p.savings.monthlyContribution;
  const record = (key: string, question: string, choiceLabel: string, actions: Partial<ActionItem>[], changes: string[]): DecisionRecord =>
    ({ id: `r-${key}`, key, date: `${on(-45)}T12:00:00.000Z`, question, choice: "chosen", choiceLabel, recommended: null, reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: "", actions: actions.map((a, i) => ({ id: `${key}-${i}`, text: "", who: "you", due: null, done: null, ...a })), applied: { changes, revert: [] } }) as DecisionRecord;
  const q: Plan = {
    ...p,
    setupDone: true,
    savings: { ...p.savings, monthlyContribution: saving + 1_000, confirmedContribution: saving },
    income: p.income.map((i) => (i.kind === "social-security" && i.person === 0 ? { ...i, claimAge: 70 } : i)),
    policies: [...p.policies, { id: "p-new", name: "", insured: 1, kind: "term", benefit: 400_000, premium: 0, ends: { type: "age", person: 1, age: 60 } }],
    decisions: [
      record("freedom-date", "When does freedom start?", "Save $1,000 more a month", [{ text: `Raise saving to $${(saving + 1_000).toLocaleString("en-US")} a month: payroll contributions and automatic transfers, then check the next statement`, due: on(-15) }], ["Saving goes up by $1,000 a month"]),
      record("life-cover:1", "Protect Alex if Jordan dies while working?", "$400,000 of term life insurance to 60", [{ text: "Get quotes for $400,000 of level term life on Jordan to 60, from an independent broker", who: "insurance", due: on(15), asked: on(-6) }, { text: "Enter the premium on Money → Protection once you've chosen a policy", due: on(45) }], ["Adds $400,000 of term life insurance on Jordan"]),
      record("fees", "What are you paying for advice and funds?", "Cut to about 0.25%", [{ text: "Add up what you pay a year, in dollars, for funds and advice", due: on(-15), done: on(-20) }, { text: "Interview a flat-fee or hourly fiduciary planner, and compare low-cost index funds with what you hold", who: "planner", due: on(45) }], ["Fees go down to 0.25%"]),
      record("social-security", "When should each of you claim Social Security?", "Alex at 70, Jordan at 67", [{ text: "Claim Social Security for Alex at 70, applying about three months before at ssa.gov" }, { text: "Claim Social Security for Jordan at 67, applying about three months before at ssa.gov" }], ["Alex claims at 70"]),
      record("drawdown", "In what order will you draw on your accounts, and will you convert to Roth?", "Same, and convert to Roth up to the 22% bracket", [{ text: "Each December from freedom, convert pre-tax savings to Roth up to the top of the 22% bracket; ask a tax advisor to size it each year", who: "tax" }], ["Converts to Roth"]),
    ],
  };
  const then = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 50, 12);
  return completeReview(q, project(q, { today: then, runs: 200, skipEarliest: true }), { kind: "setup", changes: [], notes: "" }, then);
};

/** Everything funded with money over, one goal already done, and no wish to leave a set amount: the choice of where extra goes. */
const extraMoney = (): Plan => {
  const p = wellfunded();
  const [trip] = p.goals.filter((g) => g.category === "travel");
  return {
    ...p, synthetic: false, setupDone: true, savings: { ...p.savings, balance: 9_000_000 }, legacy: { ...p.legacy, mode: "target", target: 1_000_000 }, extra: "sooner",
    goals: [...p.goals, { ...trip, id: "g-party", name: "A big anniversary party", category: "other", frequency: "once", amount: 40_000, count: 1, asset: undefined, start: { type: "freedom" } }],
    finished: [{ goal: { ...trip, id: "g-canada", name: "Drive across Canada", frequency: "once", amount: 18_000, count: 1 }, on: "2026-08-14" }],
  };
};

export const HOUSEHOLDS: readonly Household[] = [
  { id: "sample", description: "The sample household as it ships: two people still working, setup not done.", plan: sample },
  { id: "blank", description: "Nothing entered yet: a fresh start.", plan: blankPlan },
  { id: "single", description: "One person, no partner.", plan: single },
  { id: "retired", description: "Both already retired, drawing down, Social Security in pay.", plan: retired },
  { id: "underfunded", description: "Heavily underfunded: needs not safe, the money runs out early.", plan: underfunded },
  { id: "wellfunded", description: "Comfortably over-funded.", plan: wellfunded },
  { id: "extra-money", description: "Everything funded with money over, and a goal already done.", plan: extraMoney },
  { id: "checkin-due", description: "Setup done nine months ago on a six-month cadence: a check-in is due.", plan: checkinDue },
  { id: "checkin-half", description: "Check-in due, with a half-finished check-in saved in the browser.", plan: checkinDue, storage: checkinHalf },
  { id: "carrying-out", description: "Five decisions made, and what they take part done: late, waiting, done, and years off.", plan: carryingOut },
  { id: "long-names", description: "Very long names, 20+ goals and 14 accounts, to stress layout.", plan: longNames },
  { id: "legacy-core", description: "Funded on its plan, with a set amount to leave that is cut first: a worse market cuts into what they leave.", plan: legacyCore },
];
