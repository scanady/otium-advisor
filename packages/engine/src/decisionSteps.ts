import { freedomMonth, monthAtAge, resolveWhen, type Advisor, type Month } from "./engine.ts";
import { beneficiariesToConfirm, bucketTotals } from "./accounts.ts";
import { ageLabel, money } from "./format.ts";
import { confirmedSaving, unconfirmedSaving, type ActionItem, type DecisionRecord, type PersonIndex, type Plan } from "./plan.ts";
import { nameOf } from "./people.ts";
import { isoDay } from "./days.ts";
import { setActionDone, standingActions } from "./decisionRecords.ts";
import { NEAR, roundOf } from "./rounds.ts";

/*
 * Carrying out what was decided. A decision changes the plan the moment it is agreed, so the plan can count on money or
 * cover that isn't there yet. Each step says how to do it, by when, and what proves it; where the plan's own figures show
 * whether it happened (saving seen going in, cash held, a policy with a premium), they decide, never a tick.
 */

/** `later`: its day is more than three months off. `check`: marked done, but the plan's own figures say otherwise. */
export type StepState = "open" | "asked" | "check" | "later" | "done";

export interface Step {
  id: string;
  /** Which of the kinds below it is. */
  kind?: string;
  action: ActionItem;
  record: DecisionRecord;
  /** The decision's own words hold something the rest doesn't: an order, a share, an amount. */
  says: boolean;
  /** What it is, in a few words; the decision's own words are in `text`. */
  title: string;
  text: string;
  how: string[];
  proof: string;
  /** The words for having seen it. */
  did: string;
  /** The words for having sent it in, or asked, when there is a wait. */
  sent?: string;
  /** A figure to put on record with it. */
  ask?: { label: string; value: number; /** Nothing at all is an answer. */ zero?: boolean };
  /** Settled only there: nothing to confirm here. */
  there?: { href: string; label: string };
  state: StepState;
  note?: string;
  /** The plan already has what this step is to bring about. */
  counted: boolean;
  /** One of the two of you, by place, or both. */
  by: PersonIndex | "both";
  /** Who to do it with; "you" when nobody else is needed. */
  who: Advisor;
  due: string | null;
  /** Comes round every year. */
  yearly: boolean;
  /** The last year it came round and wasn't done. */
  missed: number | null;
}

interface Kind {
  id: string;
  title: string | ((c: Ctx) => string);
  /** Recognises the step by its words, so decisions recorded before steps said how are helped too. A test holds every step the advisor writes to one of these. */
  is: RegExp;
  how: (c: Ctx) => string[];
  proof: string | ((c: Ctx) => string);
  did: string;
  sent?: string;
  ask?: (c: Ctx) => { label: string; value: number; /** Nothing at all is an answer. */ zero?: boolean };
  there?: { href: string; label: string };
  /** Whether the plan's own figures show it done; left out when they can't. */
  shows?: (c: Ctx) => boolean;
  /** Why the figures disagree with a step marked done. */
  shown?: (c: Ctx) => string;
  /** When it falls due, for a step whose day follows the plan. */
  month?: (c: Ctx) => Month | null;
  yearly?: { month: number; closes?: boolean; from: (c: Ctx) => Month };
  by?: (c: Ctx) => PersonIndex | "both" | undefined;
}
interface Ctx {
  plan: Plan;
  today: Date;
  action: ActionItem;
  record: DecisionRecord;
}

/** The first dollar amount in a step's words. */
const amountIn = (text: string) => {
  const [, n = "0", unit = ""] = /\$([\d,.]*\d)([KM]?)/.exec(text) ?? [];
  return Number(n.replace(/,/g, "")) * ({ K: 1_000, M: 1_000_000 }[unit] ?? 1);
};
const cashHeld = (plan: Plan) => bucketTotals(plan.savings).cash;
const insuredIn = (r: DecisionRecord) => Number(r.key.split(":")[1]) as PersonIndex;
const insuredName = (c: Ctx) => nameOf(plan1(c, insuredIn(c.record)), insuredIn(c.record));
const claims = ({ plan }: Ctx) => plan.income.filter((i) => i.kind === "social-security");
/** Whose claim it is: by name, or whoever claims first. */
const claimOf = (c: Ctx) => claims(c).find((i) => c.action.text.includes(` for ${nameOf(plan1(c, i.person), i.person)} at `)) ?? [...claims(c)].sort((a, b) => monthAtAge(plan1(c, a.person), a.claimAge) - monthAtAge(plan1(c, b.person), b.claimAge))[0];
const plan1 = (c: Ctx, i: PersonIndex) => c.plan.people[i] ?? c.plan.people[0];
const freedom = (c: Ctx) => freedomMonth(c.plan);
const quotes = ["Ask an independent broker for at least three quotes, all for the same cover and the same years.", "Ask who the insurer is rated by, and how strongly.", "Keep any cover you have now until the new policy is in force."];

const KINDS: Kind[] = [
  {
    id: "saving", title: ({ plan }) => (plan.savings.monthlyContribution > 0 ? `Save ${money(plan.savings.monthlyContribution)} a month` : "Stop saving"), is: /^(Raise|Lower) saving to /,
    how: ({ plan }) => plan.savings.monthlyContribution <= 0 ? ["Stop your payroll contributions and automatic transfers, but keep any that earn an employer match.", "Wait for one full month, then check the statements."] : [`Change your payroll contributions, or the automatic transfers from your bank, so ${money(plan.savings.monthlyContribution)} goes in each month.`, "If it's more than an account may take in a year, send the rest to a brokerage account.", "Wait for one full month, then add up what went in from the statements."],
    proof: ({ plan }) => `Last month's statements show ${plan.savings.monthlyContribution > 0 ? money(plan.savings.monthlyContribution) : "nothing"} going in.`,
    did: "This went in last month", ask: ({ plan }) => ({ label: "What went in last month", value: plan.savings.monthlyContribution, zero: plan.savings.monthlyContribution <= 0 }),
    shows: ({ plan }) => Math.abs(unconfirmedSaving(plan)) < 1,
    shown: ({ plan }) => `What you've confirmed is ${money(confirmedSaving(plan))} a month, and the plan counts ${money(plan.savings.monthlyContribution)}`,
    by: () => "both",
  },
  {
    id: "cash", title: ({ action }) => `Build cash to ${money(amountIn(action.text))}`, is: /^Bring cash and savings accounts up to /,
    how: ({ action, plan }) => [`You need ${money(amountIn(action.text))} in cash and savings accounts. The plan shows ${money(cashHeld(plan))} there now.`, "Send new saving there first, or move some from brokerage. Selling may bring tax: ask first if it's a large gain.", "Use an account that is insured and pays interest.", "Update the balance on Money."],
    proof: ({ action }) => `Cash and savings accounts on Money come to ${money(amountIn(action.text))} or more.`,
    did: "", there: { href: "#/money/assets", label: "Update balances on Money" },
    shows: ({ plan, action }) => cashHeld(plan) >= amountIn(action.text) - 1,
    shown: ({ plan, action }) => `Money shows ${money(cashHeld(plan))} in cash, not ${money(amountIn(action.text))}`,
  },
  { id: "life-quotes", title: (c) => `Get life insurance quotes for ${insuredName(c)}`, is: /^Get quotes for .* level term life/, how: () => quotes, proof: "You have three quotes for the same cover, and you've chosen one.", did: "We've chosen one", sent: "We've asked for quotes" },
  {
    id: "policy", title: (c) => `Put ${insuredName(c)}'s life insurance in force`, is: /^Enter the premium on Money/,
    how: () => ["Apply, and answer every health question fully: a wrong answer can void the cover.", "Wait for the insurer to say the policy is in force. Applying isn't being covered.", "Enter what it costs a year."],
    proof: "The insurer's letter says the policy is in force, and the first premium is paid.",
    did: "It's in force at this premium", sent: "We've applied", ask: () => ({ label: "Premium a year", value: 0 }),
    shows: ({ plan, record }) => { const mine = plan.policies.filter((p) => p.insured === insuredIn(record)); return mine.length > 0 && mine.every((p) => p.premium > 0); },
    shown: () => "Money shows cover with no premium, so it may not be in force",
  },
  { id: "care-quotes", title: "Get quotes for long-term care insurance", is: /long-term care policy/, how: () => ["Ask for a traditional and a hybrid policy, both paying about the same a month in care.", "Ask how often the insurer has raised premiums, and by how much.", ...quotes.slice(1)], proof: "You have both quotes in writing, and you've decided whether to buy.", did: "We've decided", sent: "We've asked for quotes" },
  { id: "attorney", title: "See an estate planning attorney", is: /^Book an estate planning attorney/, how: () => ["Call two or three, and ask for a fixed price.", "Kumiren Estate can write your brief and draft the papers to bring.", "Sign them, and give copies to whoever is named."], proof: "The papers are signed, and you know where the originals are.", did: "They're signed", sent: "It's booked" },
  {
    id: "beneficiaries", title: "Check who your accounts and policies name", is: /^Check the beneficiary on /,
    how: () => ["Sign in to each account, or call, and ask who is named: first, and second.", "Change any that are wrong, and wait for written confirmation.", "Say which are named and current on Money. Check life insurance the same way."],
    proof: "Every account with a form is marked named and current on Money.", did: "", there: { href: "#/money/assets", label: "Say which are current on Money" },
    shows: ({ plan }) => beneficiariesToConfirm(plan).length === 0,
    shown: ({ plan }) => `${beneficiariesToConfirm(plan).length} on Money aren't marked named and current`,
  },
  { id: "bridge-saving", title: ({ action }) => `Send ${money(amountIn(action.text))} a month to brokerage`, is: /of new saving to brokerage/, how: () => ["Take any employer match first.", "Set an automatic transfer to a brokerage account for the day after payday.", "Check it on the next statement."], proof: "The next brokerage statement shows it arriving.", did: "It's arriving", sent: "The transfer is set up" },
  { id: "rule-of-55", title: "Ask the 401(k) provider about withdrawals at 55", is: /penalty-free withdrawals after separating at 55/, how: () => ["Ask whether the plan allows partial withdrawals after you leave, and from what age without a penalty.", "Don't move the money to an IRA first: that can lose it.", "Ask for the answer in writing."], proof: "The provider has confirmed it in writing.", did: "We have it in writing", sent: "We've asked them" },
  { id: "seventy-two-t", title: "Ask a tax advisor about a 72(t) schedule", is: /72\(t\)/, how: () => ["Ask what yearly amount it would come to, and how long it has to run.", "Ask what happens if you miss a payment or change the amount: the penalty can apply to every year back to the start."], proof: "You have the schedule in writing, and you know when it can stop.", did: "We have the schedule", sent: "We've asked" },
  { id: "marketplace", title: "Price health cover until Medicare", is: /^Price marketplace cover/, how: () => ["Work out next year's taxable income from Year by year: the price depends on it.", "Compare plans on your state's marketplace, or healthcare.gov.", "Ask how long you have to sign up once work cover ends."], proof: "You know the monthly price at your income, and the day to sign up by.", did: "We have the price", month: (c) => freedom(c) - 6 },
  { id: "retiree-cover", title: "Get the retiree health terms in writing", is: /retiree health terms/, how: () => ["Ask who is covered, until what age, what it costs, and whether they can end it."], proof: "You have the terms and the cost in writing.", did: "We have it in writing", sent: "We've asked them" },
  { id: "spending", title: "Agree what spending less means", is: /(out of the plan|in the plan by \d+%|by \d+% in the plan), and decide what that means/, how: () => ["Go through each goal the plan now spends less on, together.", "For each, say what you'd really do differently.", "If you wouldn't, change the goal's cost back on Goals, and decide again."], proof: "You could each say what changes, and the costs on Goals match it.", did: "We've agreed what changes", by: () => "both" },
  { id: "fees-now", title: "Add up what you pay in fees", is: /^Add up what you pay a year/, how: () => ["Look up each fund's expense ratio, and multiply it by what you hold.", "Add any advice fee from your statements.", "Put the total, as a share of your savings, on Assumptions."], proof: "You know the total in dollars.", did: "We've added it up" },
  { id: "fees-less", title: "Bring your fees down", is: /^Interview a flat-fee or hourly/, how: () => ["Ask each: are you a fiduciary all the time, and how else are you paid?", "Before you sell anything to switch funds, ask what tax it would bring."], proof: "Your statements show the lower cost.", did: "The lower cost is in place", sent: "We've met one" },
  { id: "next-dollar", title: "Fill tax-advantaged accounts first", is: /^Fill tax-advantaged room before brokerage/, how: () => ["Take every employer match first.", "Raise the health savings account and the workplace plan through payroll.", "Set up the IRA transfer yourself, and check the income limit for a Roth."], proof: "The next payslip and statements show the new amounts.", did: "They show the new amounts", sent: "We've changed them" },
  { id: "contribution-type", title: ({ action }) => (/to Roth/.test(action.text) ? "Send new workplace saving to Roth" : /^Split/.test(action.text) ? "Split new workplace saving with Roth" : "Send new workplace saving to traditional"), is: /new workplace contributions/, how: () => ["Change the split with your workplace plan, on its site or through payroll.", "It changes new money only. What's already there stays as it is."], proof: "The next payslip shows the new split.", did: "The payslip shows it", sent: "We've changed it" },
  {
    id: "claim", title: (c) => { const i = claimOf(c); return i && /^Claim/.test(c.action.text) ? `Claim Social Security for ${nameOf(plan1(c, i.person), i.person)} at ${ageLabel(i.claimAge)}` : "Claim Social Security, each on the day you chose"; }, is: /^(Note the claiming plan|Claim Social Security for )/,
    how: (c) => ["Create or open the account at ssa.gov, and check that the earnings record is right.", `Apply about three months before, and ask for benefits to start at ${ageLabel(claimOf(c)?.claimAge ?? 67)}.`, "Medicare is separate: look into signing up three months before 65, even if you wait for this."],
    proof: "The award letter shows the month it starts and the amount.", did: "The award letter is right", sent: "We've applied",
    month: (c) => { const i = claimOf(c); return i ? monthAtAge(plan1(c, i.person), i.claimAge) - 3 : null; },
    by: (c) => claimOf(c)?.person,
  },
  { id: "withdrawals", title: "Set up what you live on in freedom", is: /^Set up withdrawals in this order/, how: () => ["Turn off automatic reinvesting in the account you'll spend from first.", "Set a monthly transfer to your bank, and ask for tax to be held back if you want it.", "Keep a few months of spending in cash."], proof: "The first month's money arrives from the account you meant.", did: "The first one arrived", sent: "It's set up", month: freedom },
  { id: "convert", title: "Convert to Roth, every December", is: /^Each December from freedom, convert/, how: () => ["Early in December, ask your tax advisor how much to convert this year.", "Ask the firm to convert it before December 31, and pay the tax from other money.", "Set aside the tax: it's due with that year's return."], proof: "The December statement shows the conversion.", did: "This year's is done", sent: "We've asked the firm", yearly: { month: 11, closes: true, from: freedom } },
  { id: "rebalance", title: "Move toward your stock share, every January", is: /over the five years before freedom, and rebalance each year/, how: () => ["Compare today's stock share with the one you chose.", "Change it inside retirement accounts first: no tax is due there.", "Move about a fifth of the way each year until freedom, then keep it there."], proof: "Your accounts together are within about five points of the share you want.", did: "This year's is done", yearly: { month: 0, from: (c) => freedom(c) - 60 } },
  { id: "guardrail", title: "Check whether to trim spending, every January", is: /^Each January in freedom, compare savings with the plan/, how: () => ["Update balances on Money.", "Compare the total with what the plan expected by now, on Year by year.", "If it's far enough behind, cut the yearly wants and wishes you agreed, for this year only."], proof: "You've compared them, and set this year's spending.", did: "This year's is done", yearly: { month: 0, from: freedom } },
  { id: "move-home", title: "Make the new state your legal home", is: /your legal home when you move/, how: () => ["Change your driver's license, and your voter and vehicle registration.", "File for any homestead exemption the new state has.", "Keep a record of the days you spend in each state, and tell the old one you've left."], proof: "The license and registrations show the new address, and the first tax return is filed as a resident.", did: "It's all changed", month: movesIn },
  { id: "new-state-papers", title: "Have your papers checked in the new state", is: /need redoing under the new state's law/, how: () => ["Ask an attorney in the new state to read them all.", "Ask about the home, powers of attorney and health papers first: they differ most."], proof: "They've said which stay and which to sign again, and you've signed those.", did: "It's settled", sent: "It's booked", month: movesIn },
];

/** The month of the last move the plan has. */
function movesIn({ plan }: Ctx): Month | null {
  const from = plan.tax.homes.at(-1)?.from;
  if (!from) return null;
  return resolveWhen(from, plan.people, freedomMonth(plan));
}

const SAYS = new Set(["life-quotes", "beneficiaries", "bridge-saving", "spending", "next-dollar", "contribution-type", "withdrawals", "convert", "rebalance", "guardrail", "seventy-two-t", "care-quotes"]);
export const kindOf = (text: string) => KINDS.find((k) => k.is.test(text));

const firstOf = (m: Month) => isoDay(new Date(Math.floor(m / 12), m % 12, 1, 12));
const inDays = (today: Date, n: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 12));

/** Every step of the decisions that stand (with an estate plan in Kumiren Estate, seeing the attorney is done there): what is due or waiting first, then what comes later, then what is done. */
export function stepsOf(plan: Plan, today: Date, estate: { signed: boolean; href: string } | null = null): Step[] {
  let turn = 0;
  const steps = standingActions(plan).map(({ action, record }): Step => {
    const c: Ctx = { plan, today, action, record };
    const k = kindOf(action.text);
    const yearly = k?.yearly !== undefined;
    const month = k?.month?.(c) ?? null;
    const from = k?.yearly ? firstOf(k.yearly.from(c)) : "";
    const round = k?.yearly ? roundOf(k.yearly, from > record.date.slice(0, 10) ? from : record.date.slice(0, 10), action.done, isoDay(today)) : null;
    const due = round ? round.due : (action.due ?? (month === null ? null : firstOf(month)));
    const elsewhere = k?.id === "attorney" ? estate : null;
    const shows = elsewhere ? elsewhere.signed : k?.shows?.(c);
    const state: StepState = shows === true ? "done" : shows === false && action.done ? "check" : action.done && !yearly ? "done" : action.asked ? "asked" : due !== null && due > inDays(today, NEAR) ? "later" : "open";
    const errand = () => (plan.people.length > 1 ? ((turn++ % 2) as PersonIndex) : 0);
    const { applied } = record as { applied?: { changes: string[] } };
    return {
      id: action.id, action, record, title: k ? (typeof k.title === "function" ? k.title(c) : k.title) : action.text, text: action.text, says: k !== undefined && SAYS.has(k.id),
      how: k?.how(c) ?? ["Do it, then check that it happened."],
      proof: k ? (typeof k.proof === "function" ? k.proof(c) : k.proof) : "You've seen something that shows it.",
      did: k?.did || "We've seen it",
      ...(k?.sent && { sent: k.sent }), ...(k?.ask && { ask: k.ask(c) }), ...(elsewhere ? { there: { href: elsewhere.href, label: "Do it in Kumiren Estate" } } : k?.there && { there: k.there }),
      state, ...(state === "check" && { note: `You marked this done. ${elsewhere ? "Kumiren Estate doesn't show your plan signed" : k!.shown!(c)}.` }),
      counted: state !== "done" && !yearly && (applied?.changes.length ?? 0) > 0,
      by: action.by === "both" || (action.by !== undefined && plan.people[action.by]) ? action.by : (k?.by?.(c) ?? errand()),
      who: action.who, due, yearly, missed: round?.missed ?? null, ...(k && { kind: k.id }),
    };
  });
  const rank = (x: Step) => (x.state === "done" ? 2 : x.state === "later" ? 1 : 0);
  return steps.sort((a, b) => rank(a) - rank(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}

export const isLate = (x: Step, day: string) => x.due !== null && x.due < day && (x.state === "open" || x.state === "check" || x.state === "asked");
/** What there is to do or chase now. */
export const isNow = (x: Step) => x.state === "open" || x.state === "check" || x.state === "asked";

/** Changes what is said about one step. */
export function setStep(plan: Plan, id: string, patch: Partial<Pick<ActionItem, "by" | "due" | "asked" | "done">>): Plan {
  return { ...plan, decisions: plan.decisions.map((r) => (r.actions.some((a) => a.id === id) ? { ...r, actions: r.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) } : r)) };
}

/** Records what they saw: the day, and the figure where the step asks for one. A saving that fell short is kept as what it was, and the step stays open. */
export function confirmStep(plan: Plan, step: Step, today: Date, value?: number): Plan {
  const kind = kindOf(step.text)?.id;
  if (kind === "saving" && value !== undefined) {
    const { confirmedContribution: _was, ...savings } = plan.savings;
    const reached = Math.abs(value - savings.monthlyContribution) < 1;
    const next = { ...plan, savings: reached ? savings : { ...savings, confirmedContribution: value } };
    return reached ? setActionDone(next, step.id, true, today) : setStep(next, step.id, { asked: null, done: null });
  }
  const next = setStep(plan, step.id, { asked: null });
  if (kind === "policy" && value) {
    const who = insuredIn(step.record);
    return setActionDone({ ...next, policies: next.policies.map((p) => (p.insured === who && p.premium <= 0 ? { ...p, premium: value } : p)) }, step.id, true, today);
  }
  return setActionDone(next, step.id, true, today);
}
