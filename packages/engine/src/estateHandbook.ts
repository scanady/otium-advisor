import { isoDay, dayDate } from "./days.ts";
import type { Estate } from "./estate.ts";
import { answered, startAsks } from "./estateAfter.ts";
import { heirWords, roleOf, rolesFor, termOf, termsFor } from "./estateAdvice.ts";
import { jobs } from "./estateNext.ts";
import { COMPANY, type Design, type PlanThing, type Role, type Situation } from "./estatePlan.ts";
import { isSigned } from "./estateSteps.ts";
import { and } from "./format.ts";
import type { FactId } from "./rules/facts.ts";
import { placeOf } from "./rules/placing.ts";

/*
 * The handbook: what someone else does when these people can't, how a trust is run once it is theirs to run, and ways to
 * find out now whether any of it would work. After a death has a guide of its own (estateAfter.ts). Everything is written
 * from this plan's people, things and terms, and each entry names the facts it rests on (rules/facts.ts).
 */

export interface HandbookStep {
  id: string;
  rests: FactId[];
  text: string;
  why: string;
}
export interface HandbookStage {
  id: string;
  title: string;
  note?: string;
  steps: HandbookStep[];
}
export interface Handbook {
  /** Who it is written to. */
  reader: string;
  stages: HandbookStage[];
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const several = (things: PlanThing[]) => (things.length > 3 ? `${things.slice(0, 2).map((t) => t.called).join(", ")} and ${things.length - 2} more` : and(things.map((t) => t.called)));
const said = (estate: Estate, id: string) => estate.plan.steps[id]?.seen !== undefined;
const kept = (stages: (Omit<HandbookStage, "steps"> & { steps: (HandbookStep | false)[] })[]): HandbookStage[] =>
  stages.map((g) => ({ ...g, steps: g.steps.filter((x): x is HandbookStep => x !== false) })).filter((g) => g.steps.length > 0);

/** Who has a job, by name; null when nobody has been chosen. */
function holder(s: Situation, estate: Estate, design: Design, role: Role): string | null {
  const info = rolesFor(s, estate, design).find((r) => r.role === role);
  const id = info ? roleOf(info, estate) : null;
  return id === null ? null : id === COMPANY ? "the trust company" : estate.relatives.find((r) => r.id === id)?.name.trim() || null;
}

/** Whether what lets someone else act has been signed, as they've confirmed it. */
export const powersSigned = (estate: Estate) => said(estate, "powers");

/** A name with the number they gave for it, so that "call" can be done from the page. */
function reach(s: Situation, estate: Estate, design: Design, role: Role): string | null {
  const name = holder(s, estate, design, role);
  const info = rolesFor(s, estate, design).find((r) => r.role === role);
  const phone = info && estate.plan.start[`job:${roleOf(info, estate)}`]?.phone.trim();
  return name && phone ? `${name}, ${phone}` : name;
}

/** `one`: one of a couple is ill, and the other is reading. `all`: nobody in the plan can manage, so whoever they named is. */
export type IllCase = "one" | "all";

/** What to do while someone is alive and can't manage. It goes by what is signed: with no papers, it says what happens without them. */
export function guideIll(s: Situation, estate: Estate, design: Design, which: IllCase): Handbook {
  const one = which === "one";
  const money = holder(s, estate, design, "ill");
  const healthName = holder(s, estate, design, "health");
  const health = reach(s, estate, design, "health");
  const signed = powersSigned(estate);
  const trust = design !== "will" && isSigned(s, estate, design);
  const where = estate.plan.start.powers?.what.trim();
  const whose = one || s.two ? "their" : `${s.people[0].name}'s`;
  const property = s.things.filter((t) => t.value > 0 && (t.sort === "home" || t.sort === "property"));
  const FL = s.state === "FL", NC = s.state === "NC";
  const same = healthName !== null && healthName === money;
  const speaks = "Until a doctor finds they can't decide for themselves, their own word counts.";
  return {
    reader: one ? "whichever of you is well" : (money ?? "whoever steps in"),
    stages: kept([
      {
        id: "days", title: "The first few days", note: "Their health comes first. Hardly any money matter has to be settled this week.",
        steps: [
          signed
            ? { id: "health", rests: ["healthSpeaks"], text: one ? "Take the health papers to the hospital, and speak for them" : same || health === null ? "Take the health papers to the hospital" : `Call ${health}, who speaks to the doctors`, why: `${where ? `They're here: ${where}. ` : "Look with the wills, or ask their doctor for a copy. "}Ask that they go on file. ${speaks}${same ? " After that, you speak for them." : ""}` }
            : { id: "health", rests: ["healthNoPapers"], text: one ? "Tell the hospital you're the one to ask" : health === null || same ? "Tell the hospital who the close family are" : `Call ${health}, and tell the hospital who the close family are`, why: `No health papers are signed. ${one && s.married ? "Doctors can usually turn to a husband or wife." : one ? "Doctors usually turn to close family first, so a partner may have to ask to be included." : "Doctors usually turn to the closest family, and a named friend may have to ask to be included."} ${speaks}` },
          signed
            ? { id: "papers", rests: [], text: "Find the power of attorney for money", why: `${where ? `It's here: ${where}. ` : "Look with the wills and the insurance papers, then ask the attorney. "}Take a copy out with you, and leave the original where it is.` }
            : { id: "papers", rests: ["courtChooses"], text: "Call an attorney this week", why: `No power of attorney is signed. ${one ? "You can still use what you own together, but nobody" : "Nobody"} can act on what is only in ${whose} name until a court appoints someone. If they still understand what they're signing, it may not be too late for the papers.` },
          { id: "pause", rests: [], text: "Don't move or sell anything yet", why: "Pay what falls due this week and leave the rest. Be wary of anyone who calls about money now." },
        ],
      },
      {
        id: "month", title: "The first month",
        steps: [
          signed && { id: "banks", rests: ["bankDays", "powersOutsideTrust"], text: "Show the power of attorney to each bank and firm", why: `Sign as yourself, for them.${FL ? " In Florida a bank or brokerage usually has about 4 business days to say yes or no, and has to give a reason in writing." : NC ? " In North Carolina they usually have 7 business days to say yes, say no or ask for more, if it was signed before a notary." : " If one says no, ask for the reason in writing."} If you get stuck, call the attorney.` },
          trust && { id: "takeover", rests: ["onlyInside"], text: one ? "Go on running the trust" : "Read what the trust asks for before you take it over", why: one ? "For most plans like yours, the one who is well carries on alone. Check that yours says so." : "It is often letters from two doctors. Show them, with the trust, to each firm that holds something in its name. The trust covers only what was moved into it." },
          { id: "bills", rests: [], text: "List every bill, and keep the insurance paid", why: `Look through three months of statements for what comes out by itself.${property.length ? ` ${cap(several(property))} must stay insured. Tell the insurer if a home will stand empty.` : ""}` },
          { id: "security", rests: ["payee"], text: "Ask Social Security to pay someone for them", why: "Only if they get payments and can't manage them. A power of attorney isn't enough: you have to apply to be their payee. Call 800-772-1213." },
          s.people.some((p) => p.age < 70) && { id: "work", rests: [], text: `Call ${whose} work, if they were working`, why: "Ask about sick pay, disability cover, and how to keep the health insurance." },
          { id: "claims", rests: [], text: "Look for cover that pays for care", why: "Long-term care and disability policies pay only when someone claims. Ask how soon you have to." },
        ],
      },
      {
        id: "while", title: "For as long as it lasts",
        steps: [
          { id: "record", rests: ["agentRecords"], text: "Write down everything that comes in and goes out", why: "The law asks it of anyone acting for someone else, and it protects you. A notebook and the receipts are enough." },
          { id: "apart", rests: ["agentRecords"], text: "Keep their money apart from yours", why: one ? "What you own together you can still use. Never move what is only theirs into your own name without asking the attorney." : "Never pay your own costs from it, or put it in an account of yours. Ask the attorney before you pay yourself anything." },
          { id: "forms", rests: ["agentRecords"], text: "Leave who gets what alone", why: "Don't change a form, sell something left to one person, or make large gifts, until the attorney has said it's allowed. You're expected to protect their plan, not improve it." },
          { id: "look", rests: ["secondLook"], text: "Show someone else the accounts once a year", why: "Another member of the family, or an accountant. It stops doubts before they start." },
          { id: "rest", rests: [], text: "Get help for yourself", why: "A bookkeeper can pay the bills, and a care manager can arrange the care. It's a fair use of their money." },
        ],
      },
      {
        id: "end", title: "When it ends",
        steps: [
          { id: "better", rests: [], text: "If they recover, hand it back", why: "Give them the record you kept. Tell the banks and firms, and keep copies of the papers for next time." },
          { id: "death", rests: ["agentEnds"], text: "If they die, stop using any power of attorney that day", why: "It ends with them. Don't pay or move anything with it, even a bill. Turn to After a death." },
        ],
      },
    ]),
  };
}

/** The trust's own instructions, by when each applies: paying at the wrong time is the mistake to prevent. */
export function trustAsks(s: Situation, estate: Estate, design: Design): { title: string; says: string[] }[] {
  const when = (id: string) => (id === "first" || id === "gift" ? 0 : id === "replace" || id === "fix" ? 2 : 1);
  // Written as wishes for the attorney; read back to whoever runs it, one of them isn't theirs to do.
  const says = (id: string, value: string, text: string) =>
    id === "fix" && value === "protector" ? "A protector can replace the trustee and update the wording, but not change who benefits. The trust says who it is."
    // Two different deaths: before it is shared out, and long after.
    : id === "child" ? text.replace(/^If someone has died,/, "If one of them has died before then,")
    : id === "end" ? text.replace(/^When someone dies,/, "Later, when one of them dies,")
    : text;
  const terms = termsFor(s, estate, design).map((t) => ({ id: t.id, says: says(t.id, termOf(t, estate).value, termOf(t, estate).says) }));
  // Someone whose benefits a payment could end comes before anything about paying.
  terms.sort((a, b) => Number(b.id === "special") - Number(a.id === "special"));
  return ["While one of us is still alive", s.two ? "After we have both died" : "After I have died", "Who can change things"].map((title, i) => ({ title, says: terms.filter((t) => when(t.id) === i).map((t) => t.says) })).filter((g) => g.says.length > 0);
}

/** How the trust is run, year after year, by whoever is in charge of it. Null when the plan is wills: there is nothing to run. */
export function guideYearly(s: Situation, estate: Estate, design: Design): Handbook | null {
  if (design === "will") return null;
  const terms = new Map(termsFor(s, estate, design).map((t) => [t.id, termOf(t, estate)]));
  const first = holder(s, estate, design, "first");
  const next = holder(s, estate, design, "next");
  const people = s.heirs.filter((h) => !h.charity);
  const special = terms.get("special")?.value === "special";
  const helped = special ? people.filter((h) => h.benefits).map((h) => h.name) : [];
  const others = people.filter((h) => !helped.includes(h.name)).map((h) => h.name);
  const FL = s.state === "FL";
  const pays = terms.get("pay");
  const arrives = s.things.filter((t) => t.value > 0 && t.sort === "retirement" && placeOf(t, s, estate).place === "form");
  const company = first === "the trust company";
  const place = s.place;
  const reader = first ?? "whoever is in charge";
  return {
    reader,
    stages: kept([
      {
        id: "start", title: "Before you pay anyone", note: company ? "A trust company does all of this itself. Use this to check that it does." : undefined,
        steps: [
          { id: "read", rests: [], text: "Read the trust twice, and the family letter once", why: "The trust says what you must and may do. The letter says why. Where they differ, the trust wins." },
          { id: "apart", rests: ["trustApart"], text: "Give it accounts of its own", why: "In the trust's name, with nothing of yours in them. Keep every statement and receipt." },
          { id: "invest", rests: ["investWithCare"], text: "Write one page on how it's invested", why: "Broad, low-cost funds, a mix that suits how long it has to last, and enough cash for a year of payments. A fee-only adviser can write it with you. The trust can pay for that." },
          { id: "deal", rests: ["noDealing"], text: "Never buy from it, sell to it or borrow from it yourself", why: "Nor let your family or your business. Even at a fair price it can be undone. Ask the attorney first." },
        ],
      },
      {
        id: "spring", title: "January to April",
        steps: [
          { id: "early", rests: ["trustTaxRate", "firstDays"], text: "Ask the tax preparer whether to pay more out for last year", why: "By about March 6. What is paid in the first 65 days can count for the year before, and a trust that keeps its income pays the top rate sooner than a person does." },
          { id: "return", rests: ["ownReturn", "trustReturn"], text: "File the trust's own tax return", why: `By April 15. Send each person their page from it, a Schedule K-1, by the same day: they need it for their own return.${s.heirs.length > 1 && design === "long" ? " Each person's trust files its own." : ""}` },
        ],
      },
      {
        id: "year", title: "Once a year, in a month you choose", note: "The same month every year, so nobody has to ask.",
        steps: [
          { id: "account", rests: ["yearlyAccount"], text: `Send the year's account to ${heirWords(s)}`, why: `What it holds, what came in, what went out, and what you were paid. ${FL ? "Florida asks for one at least once a year." : s.state === "NC" ? "North Carolina asks you to keep them informed, and a full account every year does that." : "Most states ask you to keep them informed."}` },
          pays !== undefined && pays.value !== "none" && others.length > 0 && { id: "pay", rests: ["paidEachYear"], text: `Work out the regular payment for ${and(others)}`, why: `The trust says: ${pays.says} Tell them the figure before the year starts.` },
          terms.has("ages") && others.length > 0 && { id: "ages", rests: ["agesPass"], text: "Check whether a share is due to be handed over", why: `The trust says: ${terms.get("ages")!.says}` },
          helped.length > 0 && { id: "special", rests: ["benefitsLimit"], text: `Go over what ${and(helped)} ${helped.length > 1 ? "need" : "needs"}`, why: "Pay the shop, the landlord or the school, never them. Check the benefit rules each year with someone who knows them." },
          { id: "review", rests: ["investWithCare"], text: "Check the investments against your page", why: "Bring the mix back to what you wrote. Change the page only when the family's needs change, not because markets did." },
          place !== null && place.route.by !== "form" && { id: "place", rests: ["placeQuarrels"], text: `Settle the year for ${place.called}`, why: `Agree who has it when, set the budget, and check the insurance and the taxes. Write it down and send it to everyone.${terms.has("sell") ? ` On selling, the trust says: ${terms.get("sell")!.says}` : ""}` },
          !company && { id: "paid", rests: ["fairPay"], text: "Pay yourself, and write down what for", why: "You're allowed a fair amount unless the trust says otherwise. Taking it openly every year causes less trouble than a large sum later. It's income, so it's taxed." },
          { id: "look", rests: ["secondLook"], text: "Have someone else go through the accounts", why: "An accountant, or one of the family who isn't paid by the trust." },
        ],
      },
      {
        id: "december", title: "Before December 31",
        steps: [
          arrives.length > 0 && { id: "withdrawal", rests: ["retirementLeft", "retirementYearly"], text: "Take what has to come out of any inherited retirement account", why: "Ask each firm for this year's amount, and which year the account has to be empty by. Write that year where you'll see it." },
          { id: "tax", rests: [], text: "Ask the tax preparer what to do before the year ends", why: "One call in November saves most of the surprises in April." },
        ],
      },
      {
        id: "asked", title: "When someone asks for money", note: "The same way every time, whoever asks.",
        steps: [
          { id: "ask", rests: [], text: "Get it in writing: how much, and by when", why: terms.get("purpose")?.value === "open" ? "A message is fine. This trust doesn't ask them to say what it's for." : "A message is fine. Ask what it's for, too." },
          { id: "terms", rests: ["upToTrustee"], text: "Read what the trust says about it", why: [terms.get("extra")?.says, terms.get("purpose")?.says].filter(Boolean).join(" ") || "Look for what it may be used for, and who has to agree." },
          helped.length > 0 && { id: "benefits", rests: ["benefitsLimit"], text: `If it's for ${and(helped)}, never pay ${helped.length > 1 ? "them" : `${helped[0]}`} directly`, why: "Buy the thing or pay the bill. Money in their hands can end their benefits." },
          { id: "answer", rests: [], text: "Answer within two weeks, and keep a note of why", why: "A clear no, with the reason, does less harm than silence. Give the next person the same answer for the same reason." },
        ],
      },
      {
        id: "help", title: "When to get help, or stop",
        steps: [
          { id: "call", rests: [], text: "Call the attorney before you act, if there's a quarrel", why: "Or a divorce, a lawsuit, a death, or a request you'd rather not answer alone. The trust can usually pay for the advice." },
          { id: "resign", rests: ["canResign"], text: next && next !== first ? `Hand over to ${next} when it's too much` : "Hand over when it's too much", why: "You usually give everyone at least 30 days' notice in writing. Give the next person the records and a last account." },
        ],
      },
    ]),
  };
}

/* ------------------------------------------------------------------ finding out now */

/** What came of trying something: the day it was tried, what went wrong when something did, and the day they mean to try it (next). */
export interface TrialResult {
  on?: string;
  fix?: string;
  by?: string;
}
/** `new`: never tried. `wait`: something has to be ready first. `fix`: something went wrong. `again`: it worked, long enough ago to try again. */
export type TrialState = "new" | "wait" | "fix" | "again" | "done";
export interface Trial {
  id: string;
  /** `run`: they try it themselves. `check`: someone outside looks. */
  kind: "run" | "check";
  rests: FactId[];
  text: string;
  why: string;
  how: string[];
  proof: string;
  /** Months until it is worth doing again. */
  every: number;
  /** The page to have open for it. */
  start?: string;
  /** Where to put right what it finds, when that is one place. */
  mend?: string;
  state: TrialState;
  /** What it waits for. */
  note?: string;
  on: string | null;
  fix: string | null;
  /** The day they chose, or when it comes round again. */
  due: string | null;
}

type Try = Omit<Trial, "state" | "on" | "fix" | "due" | "note"> & { after?: string | false };

/** Practice runs, then outside checks, from what this plan depends on. */
export function trialsFor(s: Situation, estate: Estate, design: Design, today: Date): Trial[] {
  const trust = design !== "will";
  const signed = isSigned(s, estate, design);
  const first = holder(s, estate, design, "first");
  const ill = holder(s, estate, design, "ill");
  const person = first && first !== "the trust company" ? first : null;
  const helper = person ?? jobs(s, estate, design)[0]?.name ?? "someone you trust";
  const heirs = s.heirs.filter((h) => !h.charity && !h.benefits);
  const asks = heirs.find((h) => h.age !== null && h.age >= 18) ?? heirs[0];
  const inside = s.things.filter((t) => t.value > 0 && t.route.inTrust);
  const property = s.things.filter((t) => t.value > 0 && (t.sort === "home" || t.sort === "property"));
  const powers = !powersSigned(estate) && "Once your powers of attorney are signed";
  const unsigned = !signed && `Once ${trust ? "the trust is" : s.two ? "your wills are" : "your will is"} signed`;
  const blank = startAsks(s, estate, design).some((g) => g.asks.some((a) => a.first && !answered(a, estate.plan.start))) && "Once who to call, the attorney and the originals are on Important details";
  const all: (Try | false)[] = [
    {
      id: "find", kind: "run", rests: ["tryItFirst"], text: `Ask ${helper} to find everything without you`, every: 12, start: "#/details", mend: "#/details", after: unsigned || blank,
      why: "On the day, you won't be there to ask. This shows what's missing while you still can fix it.",
      how: ["Print Important details, and hand over that page and nothing else.", "Ask for four things: the signed originals, the attorney's number, a statement for each account, and how to get into a phone.", "Don't help. Write down whatever they couldn't find."],
      proof: "They found all four within half an hour.",
    },
    {
      id: "bills", kind: "run", rests: ["tryItFirst"], text: s.two ? "Swap who pays the bills for a month" : `Have ${ill ?? "someone you trust"} watch you pay a month's bills`, every: 24, mend: "#/details",
      why: s.two ? "In most couples one person knows how it all works. If that one is ill, the other has to start the same day." : "They'd have to start the same day, with nobody to ask.",
      how: s.two ? ["Whoever doesn't usually do it pays everything for a month, signing in as themselves.", "The other answers no questions, but writes each one down.", "Add the answers to Important details. Never a password."] : ["Go through a month together: what is paid, from where, and what pays itself.", "Let them say what they'd do next, before you do it.", "Add what they asked to Important details. Never a password."],
      proof: s.two ? "Every bill was paid on time, without help." : "They could say what is due, and where it's paid from.",
    },
    {
      id: "weeks", kind: "run", rests: ["tryItFirst"], text: `Read After a death aloud with ${s.two ? "each other" : helper}`, every: 24, start: "#/after", mend: "#/details",
      why: "It's easier to talk about now than to work out then. Allow an hour.",
      how: ["Read its first two parts together: the first few days, and the first two weeks.", "At each step, say who you'd call and where you'd look.", "Write down every one you couldn't answer."],
      proof: "There was an answer for every step.",
    },
    trust && asks !== undefined && {
      id: "ask", kind: "run", rests: ["tryItFirst", "upToTrustee"], text: `Try a hard request on ${person ?? "whoever would run the trust"}`, every: 36, start: "#/real/plan", mend: "#/terms",
      why: "It shows whether your terms say what you mean, to someone who can't ask you.",
      how: [`Make one up: ${asks.name} wants a large sum, soon, for something you'd have doubts about.`, "Give them your plan in plain words, and nothing else. Ask what they'd decide, and why.", "Only then say what you'd have wanted."],
      proof: "Their answer was the one you'd have wanted, for the same reason.",
    },
    {
      id: "bank", kind: "check", rests: ["bankDays", "tryItFirst"], text: "Ask your main bank to accept the power of attorney", every: 36, after: powers,
      why: "Banks sometimes turn one down, or want to look it over first. Better now than in a crisis.",
      how: [`Take it in, and ask what ${s.two ? "the other of you" : (ill ?? "the person you named")} would have to bring.`, "Ask them to put it on file.", "If they say no, ask for the reason in writing, and take it to the attorney."],
      proof: "The bank has said in writing that it's on file.",
    },
    trust && {
      id: "titles", kind: "check", rests: ["onlyInside", "trustApart"], text: "See the trust's name on every statement and deed", every: 12, start: "#/in", mend: "#/in", after: unsigned || (inside.length === 0 && "Once something is in the trust"),
      why: "The trust controls only what is in its name. Accounts change hands and get reopened, and the name can be lost.",
      how: ["Get a fresh statement for each account you moved in. Look at whose name is on it.", "Look up each deed in the county's public records.", "Check anything you've opened or bought this year too."],
      proof: "Each one has the trust's full name on it.",
    },
    {
      id: "attorney", kind: "check", rests: ["readAgain"], text: "Have an attorney read your papers again", every: 36, after: unsigned,
      why: "Laws change, and so do families. Another attorney's fresh eye is worth paying for once.",
      how: ["Ask for a fixed price to read them, not to rewrite them.", "Say what has changed since you signed: births, deaths, moves, anything large.", "Ask what they'd change, and what happens if you don't."],
      proof: "You have their answer in writing.",
    },
    {
      id: "tax", kind: "check", rests: ["estateReturn", "halfNewValue"], text: "Ask a tax preparer what this plan would cost in tax", every: 36, start: "#/real/brief",
      why: "The attorney writes the plan. The tax on it often falls between the two of them.",
      how: ["Print your brief for the attorney, and take it with you.", `Ask which returns would be due when ${s.two ? "each of you dies" : "you die"}.`, "Ask what those who inherit would pay, on which accounts, and what would lower it."],
      proof: "You know which returns are due, and whether anything should change.",
    },
    s.money?.own === true && {
      id: "figures", kind: "check", rests: ["secondLook"], text: "Have a fee-only planner go over the figures", every: 36,
      why: "Kumiren works from rules and your answers. Nobody outside has checked either.",
      how: ["Pay by the hour, and ask them to say in writing that they earn nothing from what they suggest.", "Show them Assumptions and Year by year in Kumiren Freedom.", "Ask what they'd change, and what they think is missing."],
      proof: "You have their list, and you've decided about everything on it.",
    },
    property.length > 0 && {
      id: "insurer", kind: "check", rests: ["tellLender"], text: "Ask your insurer whose names are on the policy", every: 12,
      why: trust ? "Once a home is in the trust, the policy should name the trust as well as you." : "The policy should name everyone on the deed.",
      how: [`Ask for the page that names who is covered, for ${several(property)}.`, `Check that it matches the deed${trust ? ", the trust included" : ""}.`, "Ask what happens if a home stands empty while someone is ill."],
      proof: "The names on the policy match the deed.",
    },
  ];
  const day = isoDay(today);
  return all.filter((x): x is Try => x !== false).map(({ after, ...x }) => {
    const was = estate.plan.trials[x.id];
    const from = was?.on === undefined ? null : dayDate(was.on);
    const round = from && was!.fix === undefined ? isoDay(new Date(from.getFullYear(), from.getMonth() + x.every, from.getDate(), 12)) : null;
    const state: TrialState = was?.fix !== undefined ? "fix" : round !== null ? (round <= day ? "again" : "done") : after ? "wait" : "new";
    return { ...x, state, ...(state === "wait" && { note: after as string }), on: was?.on ?? null, fix: was?.fix ?? null, due: was?.by ?? round };
  });
}

/** What to try now: whatever went wrong, then what is due again, then the first never tried. */
export const nextTrial = (all: Trial[]): Trial | null => all.find((x) => x.state === "fix") ?? all.find((x) => x.state === "again") ?? all.find((x) => x.state === "new") ?? null;
/** Tried on `day`: it worked, or `fix` says what has to be put right. */
export const tried = (trials: Record<string, TrialResult>, id: string, day: string, fix?: string): Record<string, TrialResult> => ({ ...trials, [id]: { on: day, ...(fix !== undefined && { fix }) } });
/** The day they mean to try it, or none. */
export const planFor = (trials: Record<string, TrialResult>, id: string, by: string | undefined): Record<string, TrialResult> => {
  const { by: _was, ...rest } = trials[id] ?? {};
  const now: TrialResult = { ...rest, ...(by && { by }) };
  const { [id]: _all, ...others } = trials;
  return Object.keys(now).length ? { ...others, [id]: now } : others;
};
