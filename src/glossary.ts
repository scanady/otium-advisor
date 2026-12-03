/**
 * The words Otium uses, one for each idea a person sees: what it is called, what it means, and what it must not be
 * called. Every screen, message, event label and document is written from this table (DESIGN.md, Words). A new
 * concept gets its row here before the first screen that uses it.
 *
 * Case: sentence case everywhere (headings, tabs, buttons, labels, messages). The only exceptions are proper nouns
 * (Social Security, Medicare, Roth) and the navigation labels, which name places and so are capitalized as names
 * ("Year by Year" in the navigation, "Year by year" as the heading it opens). A button is the action and what it acts
 * on ("Decide: Save $6,250 a month", "Remove Big trips"); never "OK", "Yes" or "Submit". Amounts say their unit
 * ("a month", "a year", "in today's dollars") and go through `src/format.ts`.
 */

export interface Term {
  /** What the screens call it, as written in running text. */
  say: string;
  /** What it means, in the words a definition shows. */
  means: string;
  /** Words and phrases that must not stand for it anywhere a person reads. */
  never: readonly string[];
}

export const GLOSSARY = {
  // The three answers to "are we OK?", and what a year costs.
  needsSafe: {
    say: "needs safe",
    means: "in how many of 100 futures the built-in costs and your needs are funded every year of freedom. In the bad ones, wants and wishes may be cut back.",
    never: ["needs paid for", "needs covered", "needs met", "success rate", "chance of success", "safe odds"],
  },
  everythingFunded: {
    say: "everything funded",
    means: "in how many of the same 100 futures the money lasts to the end of the plan with every goal funded and nothing cut.",
    never: ["everything paid for", "everything covered", "goals paid for", "fully funded in N futures"],
  },
  steadyPath: {
    say: "steady path",
    means:
      "your savings projected to the freedom date, as a share of the nest egg freedom needs, if returns come in at the middle case every year. Shown as \"N% funded\", at most 100%; anything above is room to spare.",
    never: ["steady returns", "steady projection", "baseline", "base case", "average path", "deterministic"],
  },
  // "Cover" and "covers" stay for two other things: insurance cover ("life cover") and what income pays of a year's
  // spending ("Income covers 80% of the first year's goals"). Neither is a goal or a layer being funded.
  funded: {
    say: "funded",
    means: "the share of a goal's or layer's cost that the steady path pays for, filling needs first, then wants, then wishes. \"Needs 92% funded\", \"Not funded\".",
    never: ["paid for", "covered", "met", "reached", "Not reached yet", "financed", "paid in full", "afforded"],
  },
  roomToSpare: {
    say: "room to spare",
    means: "what the steady path holds above 100% funded, said in dollars and never as 101%.",
    never: ["101%", "surplus", "overfunded", "excess"],
  },
  futures: {
    say: "futures",
    means: "the 1,000 made-up market histories your plan is replayed through, shown as 100 so each one is a dot. A count is always \"N of 100 futures\".",
    never: ["scenarios", "simulations", "runs", "simulated markets", "trials", "paths", "markets (for a count of them)", "market histories (except in this definition and in How the plan works, where futures are explained)"],
  },

  // The destination.
  freedom: {
    say: "freedom",
    means: "the time after work. It starts when the first of you stops working.",
    never: ["retirement", "retire", "retired", "retire at", "retirement date"],
  },
  freedomDate: {
    say: "freedom date",
    means: "the month freedom starts: when the first of you stops working.",
    never: ["retirement date", "retire date", "target date"],
  },
  earliestFreedom: {
    say: "earliest freedom",
    means: "the first month you could stop working, keeping today's saving, with everything funded on the steady path.",
    never: ["earliest retirement", "earliest date"],
  },
  nestEggAtFreedom: {
    say: "nest egg at freedom",
    means: "your savings projected to the freedom date on the steady path, against what they have to hold then so that, after income, every goal is funded.",
    never: ["invested at freedom", "portfolio at freedom", "projected balance", "retirement savings"],
  },
  nestEggNeeded: {
    say: "nest egg needed",
    means: "what savings must hold at the freedom date, in today's dollars, so that after income they fund every goal, the built-in costs and tax through the end of the plan.",
    never: ["target nest egg", "required savings", "required nest egg", "the number"],
  },
  savingNeeded: {
    say: "saving needed",
    means: "the saving a month, from today, at which the steady path funds everything at the freedom date.",
    never: ["required saving", "required contribution", "monthly saving needed", "savings target"],
  },
  savingAMonth: {
    say: "saving a month",
    means: "what the household puts away each month until freedom, employer match included.",
    never: ["monthly saving", "saved each month", "saving each month", "contribution", "monthly contribution"],
  },
  moneyRunsOut: {
    say: "money runs out",
    means: "the month savings reach zero if returns come in at the middle case every year. Needs safe asks the same question across 100 futures.",
    never: ["depletion", "exhausted", "broke", "shortfall date"],
  },
  whatAYearCosts: {
    say: "what a year costs",
    means: "the average of every year of freedom, in today's dollars: your goals, the built-in costs and tax, before any income pays its share.",
    never: ["annual cost", "yearly spending", "burn rate", "annual spending"],
  },
  incomeAtFreedom: {
    say: "income at freedom",
    means: "Social Security, pensions and other income in the first year of freedom, before tax, in today's dollars.",
    never: ["retirement income", "guaranteed income"],
  },

  // What freedom holds.
  goal: {
    say: "goal",
    means: "something you want freedom to hold, with a cost and a priority: a need, a want or a wish.",
    never: ["expense", "budget item", "bucket", "objective (for a goal)"],
  },
  needWantWish: {
    say: "need, want and wish",
    means: "how much a goal matters. The plan funds needs first, then wants, then wishes. \"Leave out\" keeps a goal on the list but out of the plan.",
    never: ["tier (as a word on screen)", "essential", "discretionary", "nice to have", "priority 1", "bucket", "Skip"],
  },
  builtInCosts: {
    say: "built-in costs",
    means: "costs nearly every household has whether or not it lists them: health care before Medicare and on it, long-term care, and a cushion for the unplanned. Included by default, sourced, and adjustable.",
    never: ["baseline costs", "hidden costs", "default costs", "contingencies", "buffer", "costs you might not list"],
  },
  toHeirs: {
    say: "to heirs",
    means: "what your heirs would receive at the end of the plan, after their tax, home and other assets included.",
    never: ["legacy value", "estate value", "inheritance", "bequest"],
  },
  whereItGoes: {
    say: "where it goes",
    means: "what the money for freedom pays for, in the flow diagram: goals under their kind, the built-in costs, tax and what is left to heirs.",
    never: ["what it pays for", "uses", "outflows", "spending breakdown"],
  },
  whatYouLeave: {
    say: "what you leave",
    means: "the goal for the end of the plan: live off the returns, leave an amount you choose, or spend it all.",
    never: ["legacy", "bequest", "estate goal", "legacy target"],
  },
  todaysDollars: {
    say: "today's dollars",
    means: "every figure is in today's money, so an amount decades out still means something. A figure in another year's dollars says so.",
    never: ["real dollars", "inflation-adjusted dollars", "constant dollars", "current dollars"],
  },

  // The work.
  plan: {
    say: "plan",
    means: "the household's saved plan: the one file on this computer. Changes made as you type are saved at once.",
    never: ["profile", "model", "file (for the plan)", "snapshot"],
  },
  whatIf: {
    say: "what-if",
    means: "a trial copy of the plan with changes in it. Nothing in your plan changes until you make it the plan. The place that holds them is Explore.",
    never: ["scenario", "sandbox", "simulation", "test plan", "draft plan"],
  },
  sampleHousehold: {
    say: "sample household",
    means: "the made-up household Otium opens on. Every figure is made up.",
    never: ["demo", "example data", "dummy data", "test data"],
  },
  checkIn: {
    say: "check-in",
    means: "the periodic session, every 3, 6 or 12 months, that brings the plan up to date. The first one is Set up.",
    never: ["review", "reviews", "checkup", "annual review", "refresh"],
  },
  decide: {
    say: "decide",
    means: "settle a decision on the plan. It is recorded when both of you agree, and it can be undone. A decision recorded is \"decided\". You decide an item; you choose an option within it.",
    never: ["adopt", "approve", "confirm", "commit", "finalize", "lock in", "done (for a decision)"],
  },
  handled: {
    say: "handled",
    means: "you have already dealt with it outside Otium; nothing is changed in the plan. The button is \"Mark as handled\".",
    never: ["dismissed", "resolved", "ignored", "skipped", "done"],
  },
  notNow: {
    say: "Not now",
    means: "put an item off. It moves to Later and can be opened again at any time.",
    never: ["snooze", "postpone", "defer", "skip", "dismiss", "put off"],
  },
  askAPro: {
    say: "Ask a pro",
    means: "hand an item to a professional. It is marked for them, with the questions to bring, and leaves Now.",
    never: ["refer", "escalate", "consult", "outsource", "hand off"],
  },
  compromise: {
    say: "best compromise",
    means: "when no option keeps needs as safe as the household asked, the one that comes closest. Marked \"Best compromise\".",
    never: ["closest option", "fallback", "second best", "trade-off option"],
  },
  advisor: {
    say: "the advisor",
    means: "Otium's own suggestions: rules worked out on your plan, with the reason for each. It never sees anything outside your plan.",
    never: ["the AI", "the assistant", "the algorithm", "the bot", "the engine"],
  },
  professional: {
    say: "professional",
    means: "a person who can help: a fee-only planner, a tax advisor, an estate attorney, an insurance broker. Never called \"advisor\", which is Otium's own.",
    never: ["financial advisor (for a person)", "your advisor", "expert", "consultant"],
  },

  // Verbs.
  lifeInsurance: {
    say: "life insurance",
    means: "the policies on one of you or both. The amount a policy would pay is its cover (\"life cover\").",
    never: ["protection (as a name for a policy)", "life policy", "assurance"],
  },
  remove: {
    say: "remove",
    means: "take a goal, account, asset, income, policy or person out of the plan at once. \"Removed Big trips\" is shown with Undo.",
    never: ["delete", "trash", "erase", "drop"],
  },
  discard: {
    say: "discard",
    means: "throw away changes that were not kept: a what-if, a slider change, a recovered copy.",
    never: ["cancel (for changes)", "revert", "reset (for a what-if)"],
  },

  // Where things are kept.
  thisComputer: {
    say: "this computer",
    means: "where the plan file is: the Otium folder. Nothing leaves it. A few things are kept in this browser, and never in the plan.",
    never: ["this machine", "locally", "on-device", "offline", "the cloud", "server"],
  },
} as const satisfies Record<string, Term>;

export type TermId = keyof typeof GLOSSARY;

/** A definition as the info buttons show it: the term, then what it means. "Needs safe: in how many of 100 futures…". */
export const define = (id: TermId): string => {
  const { say, means } = GLOSSARY[id];
  return `${say.charAt(0).toUpperCase()}${say.slice(1)}: ${means}`;
};
