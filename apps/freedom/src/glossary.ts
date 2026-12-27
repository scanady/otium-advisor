/**
 * The words Kumiren uses, one for each idea a person sees: what it is called, what it means, and what it must not be
 * called. Every screen, message, event label and document is written from this table (DESIGN.md, Words). A new
 * concept gets its row here before the first screen that uses it.
 *
 * Case: sentence case everywhere (headings, tabs, buttons, labels, messages). The only exceptions are proper nouns
 * (Social Security, Medicare, Roth). A page's heading is its name in the navigation. A button is the action and what it acts
 * on ("Decide: Save $6,250 a month", "Remove Big trips"); never "OK", "Yes" or "Submit". Amounts say their unit
 * ("a month", "a year", "in today's dollars") and go through `@kumiren/engine/format`.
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
  // The freedom answer: on your plan, then if things go differently. Coverage is "funded"; a chance is a percentage of market runs. Never in one figure.
  onYourPlan: {
    say: "on your plan",
    means:
      "your assumptions (Cautious, Middle, Optimistic or your own figures) applied every year: today's steady path. It answers one question: is our freedom funded? Shown as \"Freedom funded\" or \"Freedom 53% funded\".",
    never: ["the expected case", "the most likely case", "projected outcome"],
  },
  core: {
    say: "core",
    means: "built-in costs, needs, wants and, when you chose to leave something, what you leave. Wishes are the stretch beyond it. The ring shows how much of the core your plan funds.",
    never: ["the basics", "non-negotiables", "must-haves", "the essentials"],
  },
  holds: {
    say: "needs last to the end in N% of market runs",
    means: "in what share of the 1,000 market runs built-in costs and needs last to the end of the plan. A chance, said with what it counts, as a percentage: \"Needs last to the end in 67% of market runs\". Your bar is the chance you ask for, \"your bar is 85%\". It is never a share of anything funded.",
    never: ["needs safe", "needs are safe", "everything funded", "everything is funded in", "of 100 markets", "success rate", "chance of success", "probability of success", "safe odds"],
  },
  worseMarket: {
    say: "a worse market",
    means:
      "one real market run, the one at the 10th percentile of how far down the cut order each reaches: one of the worst 10 in 100. It is worse for your goals, not just a lower balance. It shows only what gets cut, by name.",
    never: ["worst case", "downside case", "bad scenario", "stress case", "pessimistic case", "1 in 10"],
  },
  betterMarket: {
    say: "a better market",
    means: "one real market run, the one at the 75th percentile of the same ranking: it beats three in four. It shows only which wishes get added, by name.",
    never: ["best case", "upside case", "good scenario", "optimistic case", "1 in 4"],
  },
  warningLine: {
    say: "warning line",
    means:
      "a balance for each year to hold your nest egg against. On or above it you're on or near your plan; under it you're on course for a worse market. It is the balance a quarter of the market runs fall below that year, held between a worse market and your plan. Kumiren checks it at each check-in.",
    never: ["tripwire", "alarm line", "red line"],
  },
  cutOrder: {
    say: "cut order",
    means: "what goes first when money runs short: by default wishes, then wants, then what you leave. Built-in costs and needs are never cut and can't be reordered. Within a layer, goals are cut last-listed first.",
    never: ["drop order", "sacrifice order", "trimming order", "priority order (for what is cut)"],
  },
  steadyPath: {
    say: "steady path",
    means: "the path on your plan: returns at the middle of your assumptions every year. It is what \"on your plan\" is worked out from.",
    never: ["steady returns", "steady projection", "baseline", "base case", "average path", "deterministic"],
  },
  // "Cover" and "covers" stay for two other things: insurance cover ("more cover") and what income pays of a year's
  // spending ("Income covers 80% of the first year's goals"). Neither is a goal or a layer being funded.
  funded: {
    say: "funded",
    means: "the share of a goal's or layer's cost your plan pays for, most protected first: needs, then the layers the cut order cuts last, and what it cuts first comes last. \"Needs 92% funded\", \"Not funded\".",
    never: ["paid for", "covered", "met", "reached", "Not reached yet", "financed", "paid in full", "afforded"],
  },
  onTrack: {
    say: "on track",
    means: "your plan funds the goal, a worse market still does, and the saving it counts on has been seen going in. A need is on track when needs last to the end in as many market runs as your bar asks. When only the first is true the goal is at risk.",
    never: ["in good shape", "healthy"],
  },
  roomToSpare: {
    say: "room to spare",
    means: "what your plan holds above the core's cost, said in dollars and never as 101%, and only for a clear margin: a tenth or more above what everything asked for needs (wishes included). Inside a tenth the core is \"funded\" (\"$1.96M of $1.94M needed\"), because a poor few years or costs a tenth higher use that up.",
    never: ["101%", "surplus", "overfunded", "excess"],
  },
  markets: {
    say: "market runs",
    means: "the 1,000 made-up market histories your plan is replayed through. A chance is always a percentage of them: \"needs last to the end in 67% of market runs\". A single run is named \"a worse market\" or \"a better market\".",
    never: ["scenarios", "simulations", "simulated markets", "trials", "paths", "futures (for a count of them)", "of 100 markets", "market histories (except in this definition and in How the plan works, where market runs are explained)"],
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
    means: "the first month you could stop working, keeping today's saving, with the core funded on your plan.",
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
    means: "the least saving a month, from today, at which the steady path funds the core at the freedom date: your first bar, \"to fund the core on your plan\". Needs lasting to the end in enough market runs, your second bar, can take more; that is \"saving to meet both bars\".",
    never: ["required saving", "required contribution", "monthly saving needed", "savings target"],
  },
  savingBothBars: {
    say: "saving to meet both bars",
    means: "the least saving a month, from today, at which the core is funded on your plan and needs last to the end in at least as many market runs as your bar asks. Never less than the saving needed to fund the core, and often more.",
    never: ["safe saving", "saving needed to be safe"],
  },
  savingAMonth: {
    say: "saving a month",
    means: "what the household puts away each month until freedom, employer match included.",
    never: ["monthly saving", "saved each month", "saving each month", "contribution", "monthly contribution"],
  },
  moneyRunsOut: {
    say: "money runs out",
    means: "the month savings reach zero if returns come in at the middle case every year. \"Needs last to the end in N% of market runs\" asks the same question across the runs.",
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
    means: "how much a goal matters. Needs are funded first; the cut order sets what goes next. \"Leave out\" keeps a goal on the list but out of the plan.",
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
    means: "the made-up household Kumiren opens on. Every figure is made up.",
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
    means: "you have already dealt with it outside Kumiren; nothing is changed in the plan. The button says what you did, in the reminder's own words (\"We've set up a cash reserve\"), or \"We've dealt with this\".",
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
    means: "Kumiren's own suggestions: rules worked out on your plan, with the reason for each. It never sees anything outside your plan.",
    never: ["the AI", "the assistant", "the algorithm", "the bot", "the engine"],
  },
  assistant: {
    say: "your assistant",
    means: "an AI assistant the household chooses to connect (Claude Desktop, say) in Settings, off until they turn it on. It reads the plan and suggests changes; it never changes the plan, and each suggestion waits on Decide until everyone in the plan agrees. Kumiren prices what it suggests. Its words are shown as its own, and every figure is Kumiren's.",
    never: ["AI advisor", "robo-advisor", "chatbot", "your advisor (for it)", "the AI"],
  },
  professional: {
    say: "professional",
    means: "a person who can help: a fee-only planner, a tax advisor, an estate attorney, an insurance broker. Never called \"advisor\", which is Kumiren's own.",
    never: ["financial advisor (for a person)", "your advisor", "expert", "consultant"],
  },

  // Verbs.
  lifeInsurance: {
    say: "life insurance",
    means: "the policies on one of you or both. The amount a policy would pay is its cover.",
    never: ["life cover", "term cover", "protection (as a name for a policy)", "life policy", "assurance"],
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
    means: "where the plan file is: the Kumiren folder. Nothing leaves it. A few things are kept in this browser, and never in the plan.",
    never: ["this machine", "locally", "on-device", "offline", "the cloud", "server"],
  },
} as const satisfies Record<string, Term>;

export type TermId = keyof typeof GLOSSARY;

/** A definition as the info buttons show it: the term, then what it means. "A worse market: one real market run…". */
export const define = (id: TermId): string => {
  const { say, means } = GLOSSARY[id];
  return `${say.charAt(0).toUpperCase()}${say.slice(1)}: ${means}`;
};
