import type { Estate } from "./estate.ts";
import { heirWords, roleOf, rolesFor, termOf, termsFor } from "./estateAdvice.ts";
import { placeOf } from "./rules/placing.ts";
import { and, stateName } from "./format.ts";
import { jobs } from "./estateNext.ts";
import { COMPANY, needGuardian, type Design, type EstatePlan, type PlanThing, type Role, type Situation } from "./estatePlan.ts";

/*
 * What to do after a death, for whoever is left to do it: written to them, from their own accounts, places and people, in
 * the order it matters. It follows what is signed: the plan being made counts only once its papers are. The rules, with their sources, are in docs/estate-playbook.md, section 8.
 */

/** The first of a couple to die (their id), or the last: both, or the one person. */
export type After = string;
export const LAST = "last";

/** When something has to be done by, counted from the death. `words` says it without a date. */
export interface Due {
  words: string;
  days?: number;
  months?: number;
  /** April 15 of the year after. */
  april?: true;
}

export interface AfterStep {
  id: string;
  text: string;
  why: string;
  due?: Due;
}
export interface AfterStage {
  id: string;
  title: string;
  note?: string;
  /** Months from the death when it starts to matter. */
  from: number;
  steps: AfterStep[];
}
export interface AfterGuide {
  /** Who does it, "" when nobody has been chosen, or it isn't signed yet. */
  reader: string;
  /** What it goes by: the plan, once signed; else the papers there are today, or null where they haven't said. */
  by: "plan" | "will" | "trust" | "none" | null;
  stages: AfterStage[];
}

/** The day a deadline falls on, for a death on `died` (YYYY-MM-DD). Null for one that doesn't run from the death. */
export function dueOn(due: Due, died: string): Date | null {
  const [y, m, d] = died.split("-").map(Number);
  if (due.april) return new Date(y + 1, 3, 15);
  if (due.days !== undefined) return new Date(y, m - 1, d + due.days);
  if (due.months === undefined) return null;
  // The same day of the month, or its last day where there isn't one.
  const end = new Date(y, m - 1 + due.months + 1, 0);
  return new Date(end.getFullYear(), end.getMonth(), Math.min(d, end.getDate()));
}

/** Which deaths there is a guide for. */
export const deathsOf = (s: Situation): After[] => (s.two ? [...s.people.map((p) => p.id), LAST] : [LAST]);

const names = (things: PlanThing[]) => (things.length > 4 ? `${things.slice(0, 3).map((t) => t.called).join(", ")} and ${things.length - 3} more` : and(things.map((t) => t.called)));

/** Whether the papers for this plan are signed, as ticked off in Make it real. */
export const isSigned = (estate: Estate, design: Design) => estate.plan.design !== null && estate.plan.done.includes(design === "will" ? "wills" : "trust");

export function guideAfter(s: Situation, estate: Estate, design: Design, after: After): AfterGuide {
  const signed = isSigned(estate, design);
  const papers = s.people.filter((p) => !s.two || after === LAST || p.id === after).map((p) => estate.wills[p.id]?.document ?? null);
  const today = papers.includes("trust") ? "trust" : papers.includes("will") ? "will" : papers.includes(null) ? null : "none";
  const by = signed ? "plan" : today;
  /** There is a trust to deal with. What it says is known only when it is this plan's. */
  const trust = signed ? design !== "will" : today === "trust";
  const gone = s.two ? s.people.find((p) => p.id === after) : undefined;
  const left = gone ? s.people.find((p) => p.id !== gone.id)! : null;
  const both = s.two && !left;
  const whose = both ? "their" : `${(gone ?? s.people[0]).name}'s`;
  const them = both ? "they" : (gone ?? s.people[0]).name;
  const name = (id: string | null) => (id === null ? "" : id === COMPANY ? "the trust company" : estate.relatives.find((r) => r.id === id)?.name.trim() || "");
  const role = (r: "first" | "guardian") => { const info = rolesFor(s, estate, design).find((x) => x.role === r); return info ? name(roleOf(info, estate)) : ""; };
  const reader = left ? left.name : signed ? role("first") : "";

  const things = s.things.filter((t) => t.value > 0);
  /** What the death touches: theirs, or anything of either of them once both are gone. */
  const touched = things.filter((t) => !left || t.owners.includes(gone!.id));
  const alone = touched.filter((t) => t.owners.length === 1);
  const policies = alone.filter((t) => t.sort === "policy");
  const accounts = alone.filter((t) => t.sort === "retirement");
  const property = touched.filter((t) => t.sort === "home" || t.sort === "property");
  // Something the freedom plan has yet to buy isn't there to divide or share.
  const keep = signed && s.place && trust && things.includes(s.place) && placeOf(s.place, s, estate).place === "in" ? s.place : null;
  const home = things.find((t) => t.sort === "home");
  const place = (t: PlanThing) => placeOf(t, s, estate).place;
  // Not in the trust, not passed by a form, and with nobody left who already owns it.
  // As signed today, what was moved into a trust isn't known, so with one, only the attorney can say.
  const court = !signed && trust ? [] : touched.filter((t) => t.sort !== "policy" && t.sort !== "retirement" && t.route.by !== "form" && !(left && t.owners.length > 1) && !(trust && place(t) !== "out"));
  const elsewhere = [...new Set(court.filter((t) => s.elsewhere.includes(t)).map((t) => stateName(t.state)))];
  const terms = new Map(termsFor(s, estate, design).map((t) => [t.id, termOf(t, estate).value]));
  /** Part of the trust can't be changed any more. */
  const fixed = trust && (!left || !signed || terms.get("first") === "income");
  const gift = signed && left && trust ? Number(terms.get("gift") ?? 0) : 0;
  /** Rules that are only for a husband or wife. */
  const spouse = left !== null && s.married === true;
  const minors = needGuardian(estate, s.year).map((r) => r.name.trim() || "your child");
  const helpedKids = estate.relatives.filter((r) => r.benefits && r.relation === "child").map((r) => r.name.trim() || "your child");
  const disabled = helpedKids.length ? ` Ask about ${and(helpedKids)} too: an unmarried grown child whose disability began before 22 may get payments on a parent's record, and that can change their SSI.` : "";
  const FL = s.state === "FL";
  const NC = s.state === "NC";
  const copies = Math.min(15, Math.max(8, touched.length + 3));
  const heirs = signed && s.heirs.length > 0 ? heirWords(s) : "the people it is for";

  const stages: (Omit<AfterStage, "steps"> & { steps: (AfterStep | false)[] })[] = [
    {
      id: "days",
      from: 0,
      title: "The first few days",
      note: "Very little has to happen now. Look after yourself and each other first.",
      steps: [
        !left && minors.length > 0 && { id: "children", text: `Make sure ${and(minors)} ${minors.length > 1 ? "are" : "is"} with ${role("guardian") || "someone they know and trust"}`, why: "Everything else can wait for this. An attorney can make it official in the coming days." },
        { id: "someone", text: "Ask someone to be with you", why: "Let them answer the phone, make the calls and write things down. You don't have to do this alone." },
        { id: "home", text: "If it happened at home, call hospice, or 911", why: "Hospice if they were in its care. Otherwise 911. Someone has to confirm the death before anything else can happen." },
        { id: "funeral", text: "Choose a funeral home, and look for any wishes", why: "Look in the papers and the letter first. Funeral homes must give you prices by phone and a list in person, so it's fine to compare, or to ask a friend to." },
        { id: "safe", text: left ? "Keep the house and any pets looked after" : "Lock the house, and look after any pets", why: `${left ? "" : "Collect the mail, and don't let anyone take things away yet, even family. "}Keep the insurance on every home and car paid.` },
      ],
    },
    {
      id: "weeks",
      from: 0.1,
      title: "The first two weeks",
      note: "Don't move money, sell or give away anything, or sign anything about an account until you've spoken to the attorney.",
      steps: [
        { id: "copies", text: `Ask the funeral home for about ${copies} certified copies of the death certificate`, why: "Most banks and insurers want one, and some keep it. Ordering them together is easier than going back." },
        { id: "will", text: by === null || by === "none" ? `Look for ${both ? "their wills" : `${whose} will`} or trust` : `Find ${whose} will${both ? "s" : ""}${trust ? " and the trust" : ""}`, why: FL ? "In Florida, whoever has the original will must give it to the court clerk within 10 days of hearing of the death, even when a trust covers everything." : NC ? "In North Carolina the original goes to the clerk of superior court. After 60 days, someone other than the person it names can ask to take it on." : "The original usually has to go to the court. Ask the attorney how soon, where you live.", ...(FL ? { due: { words: "Within 10 days of hearing", days: 10 } } : NC ? { due: { words: "Within 60 days", days: 60 } } : {}) },
        { id: "attorney", text: "Call the estate attorney", why: `Before any money moves. Ask what has to be filed, and what you should leave alone.${trust ? " Take the trust and this page." : by === "none" ? " With no will, state law says who gets what, and the court puts someone in charge." : " Take the will and this page."}` },
        { id: "security", text: "Check that Social Security knows", why: `The funeral home usually tells them. If not, call 800-772-1213. No payment is due for the month of the death, so leave it in the account to be taken back.` },
        { id: "work", text: `Call ${whose} work, if ${both ? "either was" : `${them} was`} still working`, why: `Ask about the last pay, any life insurance through work, and savings held there.` },
        left !== null && { id: "health", text: "Check your own health insurance", why: `If yours came through ${gone!.name}, you can usually keep it for a time or buy your own. Both have a 60-day limit from when it ends, or from the notice.`, due: { words: "60 days from when it ends" } },
        { id: "phone", text: `Keep ${whose} phone and email working`, why: "Banks send sign-in codes there. Cancel them last." },
        { id: "fraud", text: "Tell the banks and a credit bureau", why: "Ask them to mark the file as deceased. Be wary of anyone who calls about a debt, a prize or an unpaid policy. Family usually don't owe a relative's debts from their own money." },
      ],
    },
    {
      id: "months",
      from: 0.5,
      title: "The first three months",
      steps: [
        policies.length > 0 && { id: "insurance", text: "Claim the life insurance", why: `${cap(names(policies))}. ${left ? "Whoever the form names" : "Each person the form names"} fills in a claim and sends a death certificate. The payment itself isn't usually taxed as income. Leave it in a savings account until you've had time to think.` },
        { id: "values", text: "Write down what everything was worth that day", why: `${property.length ? `Ask for a written valuation of ${names(property)}, and` : "Ask"} each bank or firm for its value on the date of death. It sets the tax when something is sold.` },
        fixed && { id: "trust", text: !signed ? "Ask the attorney what the trust does now" : left ? "Have the attorney divide the trust" : `${reader ? `${cap(reader)} takes` : "Whoever is in charge takes"} over the trust`, why: !signed ? `${left ? "Part of it may lock now, and have to be kept apart from yours. It also says who runs it from here." : "It says who runs it now. They sign to accept, get a tax number for it from the IRS (free), and keep its money apart from their own."} Don't move or spend from it until you know.` : left ? `${gone!.name}'s part locks now, and has to be kept apart from yours. ${keep ? `${cap(keep.called)} goes in the locked part first. ` : ""}Only what was moved into the trust counts, so ask which accounts those are. Don't move or spend from them until this is done.` : "Sign to accept the job, get a tax number for the trust from the IRS (free), and open an account in the trust's name. Keep every receipt, and keep this money apart from your own." },
        fixed && { id: "notice", text: `Tell ${heirs} about the trust in writing`, why: FL ? "Florida gives whoever runs it 60 days to say that it exists, who made it, and that they can ask for a copy and for accounts. A short notice of the trust also goes to the court." : "Whoever runs it has to keep them reasonably informed, and give a copy when asked. The attorney has a standard letter.", ...(FL ? { due: { words: "Within 60 days", days: 60 } } : {}) },
        court.length > 0 && { id: "court", text: "Open the court process for what needs it", why: `${cap(names(court))} ${court.length > 1 ? "aren't" : "isn't"} covered by a form${trust ? " or the trust" : ""}, so ${court.length > 1 ? "they go" : "it goes"} through court. The court gives ${reader && !left ? reader : "one person"} a letter that lets them act.${elsewhere.length ? ` ${and(elsewhere)} needs its own, smaller process.` : ""} Small estates can often use a quicker form.` },
        accounts.length > 0 && { id: "accounts", text: spouse ? `Move ${whose} retirement accounts to your name` : "Move each retirement account into inherited accounts", why: spouse ? `${cap(names(accounts))}. You can usually treat them as your own. If you're under 59½ and might need the money, ask first: keeping it as inherited can avoid a penalty.` : `${cap(names(accounts))}. Never take the money out in one go: it would all be taxed that year. Ask for a direct transfer to an inherited account${trust ? ", in the trust's name where the form names the trust" : ""}. Most people then have until the end of the tenth year after the death to empty it.` },
        // Nobody has to take money out each year before their seventies.
        accounts.length > 0 && s.people.some((p) => (!left || p.id === gone!.id) && p.age >= 72) && { id: "withdrawal", text: "Ask whether this year's withdrawal was taken", why: `If ${them} ${both ? "were" : "was"} old enough to have to take money out each year, the rest of this year's amount still has to come out, by December 31. The penalty is dropped if it's done by the end of next year.`, due: { words: "By December 31" } },
        spouse && { id: "benefits", text: "Ask Social Security what you can get", why: `A one-time $255, which you have two years to ask for, and perhaps monthly payments on ${gone!.name}'s record from age 60${minors.length ? `, or sooner while you're raising ${and(minors)}. A child under 18 can usually get payments too` : ""}. When you start changes the amount, so ask before you choose.${disabled}`, due: { words: "Within 2 years, for the $255", months: 24 } },
        !spouse && minors.length > 0 && { id: "benefits", text: `Ask Social Security about payments for ${and(minors)}`, why: `Children under 18 can usually get monthly payments on a parent's record.${disabled}` },
        !spouse && minors.length === 0 && disabled !== "" && { id: "benefits", text: `Ask Social Security about ${and(helpedKids)}`, why: disabled.trim() },
        spouse && (FL || NC) && {
          id: "rights",
          text: "Ask what the law sets aside for you",
          why: FL ? `A husband or wife can claim a share of what ${gone!.name} left, whatever the papers say, and has choices about a home that was in ${gone!.name}'s name alone. You may not need either, but the time to ask runs out: 6 months from the death for the home, and usually 6 months from the court's notice for the share.` : `A husband or wife can claim $60,000 to live on, ahead of most bills, and a share of what ${gone!.name} left, whatever the papers say. You may not need either, but each has to be asked for within 6 months of the court putting someone in charge.`,
          due: FL ? { words: "Within 6 months", months: 6 } : { words: "6 months from the court's letter" },
        },
      ],
    },
    {
      id: "year",
      from: 3,
      title: "The first year",
      steps: [
        { id: "refuse", text: "Decide whether anyone wants to turn something down", why: `Someone who doesn't need what they're left can refuse it, in writing, so that it passes to whoever is next. It only works if they haven't used it. ${left ? "It can be a good way to pass something to the family early. " : ""}Ask the attorney before accepting anything you might refuse.`, due: { words: "Within 9 months", months: 9 } },
        { id: "estate-tax", text: spouse ? "Ask whether to file an estate tax return, even if no tax is due" : "Ask whether an estate tax return is needed", why: spouse ? `It passes ${gone!.name}'s unused estate tax limit to you, which could save your family tax later.${fixed ? " A locked trust may need a choice made on it too." : ""} If it's missed and none was required, there are usually five years to put it right.` : "Few families owe it. A return is needed only above the federal limit, or in some states a lower one.", due: { words: "Within 9 months", months: 9 } },
        { id: "income-tax", text: `File ${whose} last income tax return${both ? "s" : ""}`, why: `${spouse ? "You can file together for the year of the death. " : ""}It covers the year up to the death. Ask a tax preparer whether the ${trust ? "trust" : "estate"} needs a return of its own: it does in most years it earns $600 or more.`, due: { words: "By April 15 next year", april: true } },
        gift > 0 && { id: "gift", text: `Pay ${heirs} what the plan gives them now`, why: `${gift}% of the savings. Do it once the attorney says the bills and taxes are covered.` },
        !left && { id: "pay", text: "Pay what's owed, then hand things over", why: `Bills and taxes come first. If you pay the family too soon, you can be asked to make up what's missing. ${FL || NC ? "Once notice is published, people who are owed money usually have 3 months to say so. " : ""}${!signed ? "Then each person gets what the papers say, and signs for it." : design === "long" ? `Then each person's share goes into their own trust, with its own account${s.heirs.length > 1 ? "" : " and tax number"}.` : design === "stage" ? "Then each share is held, and handed over at the ages the trust sets." : `Then it goes to ${heirs}, and each signs for what they get.`}` },
        !left && keep !== null && { id: "place", text: `Agree how ${keep.called} will be shared`, why: "Read what the trust says about costs, time and selling. Meet once, together, before the first season." },
        !left && s.heirs.some((h) => h.benefits) && { id: "special", text: `Ask before paying ${and(s.heirs.filter((h) => h.benefits).map((h) => h.name))} anything`, why: `Never pay it to them directly, even a small amount: it could end their SSI or Medicaid. ${signed ? "Their share stays in the special needs trust." : "The attorney can say whether a special needs trust can still hold it."}` },
        left !== null && { id: "own", text: "Bring your own papers up to date", why: `Your will, your powers of attorney and every form that names ${gone!.name} need someone new. Without it, the backup decides, or nobody does.` },
        left !== null && { id: "living", text: "Look at what you have to live on", why: "Your freedom plan was made for two. Change it when you're ready, or ask someone you trust to sit down with you." },
      ],
    },
    {
      id: "wait",
      from: 12,
      title: "What can wait",
      note: "Give yourself about a year before anything you can't undo.",
      steps: [
        { id: "big", text: left ? "Moving, selling the house, or lending money" : "Selling the house or anything the family cares about", why: left ? `People will have opinions. You're allowed to say “not this year”.${home && spouse ? " If you do sell your home, up to $500,000 of the gain can be free of tax for two years after the death, and $250,000 after that." : ""}` : "Agree it together, and in writing. A rushed sale is the thing families regret, and argue about, most.", ...(home && spouse ? { due: { words: "2 years, for the larger tax break", months: 24 } } : {}) },
        { id: "belongings", text: "Going through belongings", why: "There's no deadline. Let everyone say what matters to them before anything is given away." },
        { id: "advice", text: "Anyone selling you something", why: "Investments and insurance pitched to you now can wait. A good adviser will say the same." },
      ],
    },
  ];
  return { reader, by, stages: stages.map((g) => ({ ...g, steps: g.steps.filter((x): x is AfterStep => x !== false) })) };
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/* ------------------------------------------------------------------ who to call, and where things are */

/** One thing only they can answer, for whoever has to find it without them. */
export interface StartAsk {
  id: string;
  /** What the answer is, on a line or a button. */
  short: string;
  /** The question. */
  label: string;
  why: string;
  /** `person`: a name and a phone number. `phone`: someone already named, so only the number. `place`: where it is. */
  kind: "person" | "phone" | "place";
  example: string;
  /** One of the few someone needs in the first two weeks. */
  first: boolean;
}
export interface StartGroup {
  id: "people" | "papers";
  title: string;
  asks: StartAsk[];
}

const JOB: Record<Role, string> = { first: "in charge after you", next: "the backup", ill: "looks after money if you can't", health: "speaks to doctors", guardian: "would raise the children", guardianNext: "would raise the children, as the backup" };

type Ask = Omit<StartAsk, "first"> & { first?: true };

/** What to write down now, from what this plan holds and who it names: who to call, and where things are. */
export function startAsks(s: Situation, estate: Estate, design: Design): StartGroup[] {
  const trust = design !== "will";
  const things = s.things.filter((t) => t.value > 0);
  const policies = things.filter((t) => t.sort === "policy");
  const property = things.filter((t) => t.sort === "home" || t.sort === "property");
  const accounts = things.filter((t) => t.what === "account");
  const several = s.two ? "s" : "";
  const papers: (Ask | false)[] = [
    { first: true, id: "originals", short: trust ? `Original will${several} and trust` : `Original will${several}`, kind: "place", label: `Where ${s.two || trust ? "are" : "is"} the signed original will${several}${trust ? " and trust" : ""}?`, why: "The originals, not copies. The court will ask for them.", example: "Attorney's safe, or a fireproof box at home" },
    { id: "powers", short: "Powers of attorney", kind: "place", label: "Powers of attorney and health papers", why: `And your health papers. They're needed if ${s.two ? "one of you is" : "you're"} ill, long before ${s.two ? "anyone dies" : "you die"}.`, example: "Same folder. The doctor has a copy" },
    policies.length > 0 && { id: "policies", short: "Life insurance", kind: "place", label: policies.length > 1 ? "Life insurance policies" : "Life insurance policy", why: `${cap(names(policies))}. Nobody is paid until someone claims.`, example: "Blue folder, top drawer" },
    accounts.length > 0 && { id: "accounts", short: "Account statements", kind: "place", label: accounts.length > 1 ? "A list of your accounts" : "Your account statement", why: accounts.length > 1 ? `You've listed ${accounts.length}. A recent statement from each is enough.` : "A recent statement is enough.", example: "Statements, in the desk" },
    property.length > 0 && { id: "deeds", short: "Home papers", kind: "place", label: "Deeds, loans and home insurance", why: `Deeds, loans and insurance for ${names(property)}.`, example: "Fireproof box" },
    { id: "taxes", short: "Tax returns", kind: "place", label: "Your last tax returns", why: "They show every account and income someone might miss.", example: "With the accountant" },
    { id: "certificates", short: "Certificates", kind: "place", label: s.married ? "Birth and marriage certificates" : "Birth certificate and ID", why: `Birth${s.married ? " and marriage" : ""}. Social Security and insurers ask for them.`, example: "Fireproof box" },
    { id: "keys", short: "Safe or deposit box", kind: "place", label: "Safe or deposit box, and who has the key", why: "And who has the key. A bank may not open a box for someone who isn't on its list.", example: "First Bank, Main St. Key in the desk" },
    { id: "devices", short: "Phones and computers", kind: "place", label: "How to get into your phones and computers", why: "Where the instructions for getting in are kept. Never write a password here.", example: "Sealed envelope with the attorney" },
    { id: "wishes", short: "Funeral wishes", kind: "place", label: "Your wishes for a funeral", why: "It's the first decision, and the hardest one to guess.", example: "One page, with the wills" },
  ];
  const groups: { id: StartGroup["id"]; title: string; asks: Ask[] }[] = [
    {
      id: "people",
      title: "Who to call",
      asks: [
        { first: true, id: "call", short: "Who to call first", kind: "person", label: "Who should be called first?", why: "Someone steady, who would come over that day.", example: "Name" },
        { first: true, id: "attorney", short: "Estate attorney", kind: "person", label: "Who is your estate attorney?", why: "They get the second call, before any money moves. Leave it until you've chosen one.", example: "Name and firm" },
        ...jobs(s, estate, design).map((j): Ask => ({ id: `job:${j.id}`, short: j.name, kind: "phone", label: j.name, why: `${cap(and(j.roles.map((r) => JOB[r])))}.`, example: "" })),
        { id: "tax", short: "Tax preparer", kind: "person", label: "Who does your taxes?", why: "There's a last return to file, and perhaps one for the estate.", example: "Name" },
        { id: "money", short: "Financial advisor", kind: "person", label: "Who is your financial advisor?", why: "They can help move accounts. No decisions are needed at first.", example: "Name and firm" },
        ...s.people.map((p): Ask => ({ id: `work:${p.id}`, short: `${p.name}'s work`, kind: "person", label: `${p.name}'s work`, why: "Last pay, insurance and savings held there. Skip it if there isn't one.", example: "Company, and who to ask for" })),
      ],
    },
    { id: "papers", title: "Where things are", asks: papers.filter((x): x is Ask => x !== false) },
  ];
  return groups.map((g) => ({ ...g, asks: g.asks.map((a) => ({ first: false, ...a })) }));
}

/** Whether a question has been answered. */
export const answered = (a: StartAsk, start: EstatePlan["start"]) => (start[a.id]?.[a.kind === "phone" ? "phone" : "what"] ?? "").trim() !== "";
