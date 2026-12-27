import { COMPANY, type PlanThing } from "../estatePlan.ts";
import { on, type StateLaw } from "./law.ts";

/*
 * What a living trust needs once it goes on after them: the part locked at the first death, a trust for each person that
 * can last their whole life, a place kept in the family, and someone who can fix the wording. The rest of the paper is in
 * trust.ts. The federal tax rules it follows are named; each state's own are in its law.ts. No attorney has reviewed it.
 */

/** Before this nobody decides their own payments, whatever else they may do at 18. */
export const DECIDES_AT = 25;
const INVESTS_AT = 30;

/** Writes one article at a time; `at` is where an article falls. */
export interface Pen {
  say: (text: string, ...law: string[]) => void;
  at: (id: string) => number;
  two: boolean;
  law: StateLaw;
  /** The last day anything may still be held, the same all through the paper: "90 years after I die". */
  limit: string;
}


/** Who takes what someone leaves in their trust: the nearest branch first, so a sister before an uncle. */
export const lineage = ({ at, two }: Pen) =>
  `their descendants then living, per stirpes. If there are none, it goes to the descendants then living, per stirpes, of their nearest ancestor who was ${two ? "our" : "my"} descendant, or who had a trust under this Article, and who has any. If there are none of those either, it goes to those who would take under Article ${at("after")} if ${two ? "the last of us" : "I"} had died right then, with the descendants then living of anyone who outlived ${two ? "the last of us" : "me"} taking that person's place, per stirpes`;

/** Where the clauses about a couple's first death fall, which others point at. */
export const FIRST_AT = { all: { together: 3, divorce: 4 }, locked: { together: 8, divorce: 9 } };

/** The first seven clauses about the part that locks when the first of them dies. `keeps` is a place it should hold. */
export function lockedPart(pen: Pen, keeps: string | null) {
  const { say, at, law } = pen;
  const L = on(law);
  const here = at("first");
  say(`The part of the one who died, after what Article ${at("debts")} takes, is held apart for whoever is left, for as long as they live. This trust calls it the Locked Part. Whoever is left can't cancel it, change it or take it out alone, except as this Article says. It is subject to a spendthrift trust: nobody it is for, now or later, can sell, promise or give away what is due to them before they have it, and nobody they owe can take it before then, as far as the law allows.`, ...L("owed.spendthrift", "owed.reach"));
  say("The trustee pays whoever is left all the income of the Locked Part, at least once a year, and may never hold it back. The trustee also pays them, or pays for them, what they need from the rest of it for health, maintenance and support in their usual way of life. Before paying more than the income, the trustee counts what whoever is left has of their own. While they live, nobody may use any of it for anyone else.", "26 U.S.C. §2056(b)(7)(B)", ...L("spouse.lockedTrust", "trustee.ownPay"));
  say("Whoever is left may tell the trustee in writing to sell anything in the Locked Part that earns little or nothing, and to put the money into something that earns more, within a reasonable time. If the Locked Part is owed money each year from a retirement account, they may have the trustee collect at least what that account earned and pay it to them. An agent or guardian may ask for them.", "26 CFR §20.2056(b)-5(f)", ...L("spouse.productive"));
  say("What whoever is left put in, and anything they add later, stays their own. They may use, change or cancel that part alone, and Article 2 goes on for it, read as if they had made it alone.", ...L("trust.ours", "trust.howToChange"));
  say(`When whoever is left dies, what remains of the Locked Part, with any income not yet paid, passes under Article ${at("after")} as it stood when the first of us died. A change they made to their own part doesn't touch it, and neither does their will.`);
  say(`We mean the Locked Part to be able to qualify for the federal marital deduction, if the personal representative of the one who died, or the trustee if there is none, chooses that on a tax return. This trust is read that way, and nobody may use a power it gives them in a way that would prevent it. If the Locked Part adds to the estate tax when whoever is left dies, it pays what it added. The trustee keeps records of it apart from the rest under ${here}.4.`, "26 U.S.C. §2056(b)(7)", "26 CFR §20.2056(b)-7(b)(3)", "26 U.S.C. §2207A", ...L("trustee.apart"));
  say(`${law.trust.lockedHome}${keeps ? ` If we owned "${keeps}" together, or the one who died owned it, the trustee divides the trust by value and puts it in the Locked Part first, as far as that part's value allows. Whoever is left may use what the Locked Part holds of it without paying rent.` : ""}`, ...L("home.willLimits", "home.byLaw", "home.trustLimits"));
}

export interface LongTerms {
  /** A share of the trust a year, as a number of percent; null when nothing is regular. */
  pay: number | null;
  extra: string;
  purpose: string;
  invest: string;
  end: string;
  charity: boolean;
}

const HEMS = "health, education, maintenance and support, including a home that suits their usual way of life";

/** The clauses of the article on each person's trust. Its numbers are pointed at from outside: see LONG_AT. */
export function longShares(pen: Pen, t: LongTerms) {
  const { say, at, two, law } = pen;
  const L = on(law);
  const here = at("shares");
  const our = two ? "our" : "my";
  say(`${t.charity ? "A charity's share is handed over at once. Every other share" : "Each share"} is held as a trust of its own, for that one person, for as long as they live.`);
  say(
    t.pay === null
      ? "No regular payment is due. The next paragraph says what may be paid. What isn't paid out is added to their trust."
      : `Every year the trustee pays them ${t.pay}% of what their trust is worth, theirs to spend on anything. It is measured on the first business day of the year, or the day their trust begins, paid in four equal parts, and cut in proportion for a part of a year. It comes from what the trust earns first, then from what it holds. A home they live in isn't counted. While they are under 18, the trustee uses what is needed of it for their care and schooling and keeps the rest in their trust.`,
  );
  const kept = "It is never theirs to demand, and nobody they owe can force it.";
  say(
    t.extra === "alone"
      ? `From ${DECIDES_AT} they may take as much as they want from their trust, for any reason, by asking the trustee in writing. Before that the trustee pays them, or pays for them, what they need for ${HEMS}.`
      : t.extra === "own"
        ? `From ${DECIDES_AT}, while they can manage money, they serve beside the trustee for one thing only: to decide, alone, what their trust pays them for ${HEMS}. Before that the trustee pays them, or pays for them, what they need for the same things. For anything more, an independent trustee may pay as much as that trustee thinks best. ${kept}`
        : `The trustee may ${t.pay === null ? "pay them, or pay for them," : "also pay them, or pay for them, more than that,"} ${t.purpose === "open" ? "as much as the trustee thinks best, for anything. Whoever asks doesn't have to say why" : `for ${HEMS}, as the trustee thinks best`}. ${two ? "We" : "I"} hope the answer is yes, unless it would harm them. ${kept} Only an independent trustee may decide this. If the trustee isn't independent, the next person named to run the trust decides, if they are. If nobody named is, someone chosen as ${at("runs")}.${two ? 2 : 1} says decides.`,
    ...(t.extra === "alone" ? [...L("owed.canTake"), "26 U.S.C. §2041(b)(1)"] : [...L("owed.upToTrustee", "trustee.ownPay"), "26 U.S.C. §2041(b)(1)(A)"]),
  );
  say(
    t.invest === "them"
      ? `From ${INVESTS_AT}, while they can manage money, they may decide how their own trust is invested, by telling the trustee in writing. The trustee follows that, and doesn't have to check or warn, but must not take part in serious wrongdoing. They answer for it as a trustee would. This doesn't let them borrow from their trust, trade with it, use it for someone they have a duty to support, or decide anything about insurance on their own life. Until they say otherwise, the trustee invests it.`
      : t.invest === "adviser"
        ? "The trustee hires a licensed professional adviser who isn't related to the person their trust is for, and follows that adviser on how it is invested. Once 18, that person may change who the adviser is, for another like that. The adviser answers for it as a trustee would, and their trust pays them a reasonable amount."
        : "The trustee decides how each trust is invested.",
    ...(t.invest === "trustee" ? [...L("trustee.powers")] : [...L("direct.power", "direct.duty", "direct.follow", "direct.noWatch")]),
  );
  const line = lineage(pen);
  const carry = `what is left goes to ${line}. Each share is added to the trust of the person it is for, or held as a new one under this Article.`;
  say(
    t.end === "choose"
      ? `They may say who gets what is left when they die, in a will that names this paragraph: any of their descendants or ${our} descendants, or any charity, in whatever shares they like, outright or in trust. They can't choose themselves, their estate, the people they owe or the people their estate owes, and can't put off the day in ${here}.${LONG_AT.limit}. For whatever they don't say, ${carry}`
      : t.end === "stop"
        ? `When they die, what is left goes to ${line}. A share for someone who already has a trust under this Article is added to it. A share for someone ${here}.8 applies to is held as a trust for them under this Article. Any other share is handed over outright. For anyone under ${DECIDES_AT}, the trustee keeps it, pays what they need for health, education, maintenance and support, and hands over the rest at ${DECIDES_AT}, or to their estate if they die first.`
        : `When they die, ${carry}`,
    ...(t.end === "choose" ? ["26 U.S.C. §2041(b)(1)", ...L("trust.standIn")] : [...L("words.born", "trust.standIn")]),
  );
  say(`Every trust under this Article is subject to a spendthrift trust. The person it is for can't sell it, promise it or give it away before they have it, and nobody they owe can take it before then, as far as the law allows. ${t.extra === "alone" ? "What they may take whenever they like isn't protected this way." : `A home, a car or anything else may be bought in the trust's name for them to use without paying rent, and stays protected with it.`}`, ...L("owed.spendthrift", "owed.exceptions"));
  say(`For someone under 18, or who can't manage money, the trustee may pay for things directly, or pay a parent, a guardian, or whoever looks after them. If a trust is worth less than $50,000, the trustee may close it: by handing it to them if they are 21 or older and can manage money, or for anyone under 21 by handing it to a custodian the trustee chooses, under the ${law.minors.act}, ${law.minors.closes}`, ...L("trustee.powers", "trust.small", "custodian.byWill", "custodian.ends"));
  say(`If this paragraph and the rest of this Article disagree, this one counts, except for ${here}.${LONG_AT.limit}. It applies while someone can't manage money, or gets, has applied for, or in the trustee's judgment will soon need Supplemental Security Income, Medicaid for a disability or long-term care, or another public disability benefit limited by what they own. Student aid and help paying for ordinary health insurance don't count. The trustee keeps their trust, they can't take from it or decide anything about it, and no regular payment is due. If they get, have applied for or will soon need such a benefit, the trustee may, but never has to, pay for things that add to the benefit and don't replace it, whether or not they can manage money. If no such benefit is involved, the trustee pays for what they need for health, education, maintenance and support.${t.end === "choose" ? ` This doesn't undo what they said under ${here}.${LONG_AT.end} in a will they signed while they could.` : ""} If they are the trustee, the next person named to run the trust decides.`, "SSA POMS SI 01120.200", ...L("owed.upToTrustee"));
  say(`Whatever has happened, anything still held ${pen.limit} is handed over then to the person it is held for.`, ...L("trust.longest"));
}
export const LONG_AT = { pay: 2, extra: 3, invest: 4, end: 5, limit: 9 };

export interface PlaceTerms {
  thing: PlanThing;
  /** Years the money set aside should last; 0 for none. */
  years: number;
  sell: string;
  proceeds: string;
  /** The charities it could go to, by their full names. */
  charities: string[];
  /** How its money is held once it is sold: as shares are when they pass, or as a dead person's trust passes on. */
  handed: "held" | "ages" | "closed";
  /** Whether more than one person shares it. */
  many: boolean;
}

/** The article on a place kept in the family. */
export function keptPlace(pen: Pen, p: PlaceTerms) {
  const { say, at, two, law } = pen;
  const L = on(law);
  const we = two ? "we" : "I";
  const it = `"${p.thing.label}"`;
  say(`This Article is about the property ${we} call ${it}, if the trust holds it. ${two ? "After the last of us dies" : "After I die"}, the trustee keeps it as a trust of its own, for the people who share, under Article ${at("after")}, in the part or parts of the trust that hold it, not counting a charity. This trust calls them the family. When one of them dies, their descendants take their place, per stirpes. It is subject to a spendthrift trust: nobody it is for can sell, promise or give away their part in it, and nobody they owe can take it, as far as the law allows.`, ...L("trustee.powers", "owed.spendthrift"));
  say(
    p.years > 0
      ? `Before anything is divided, the trustee sets aside with it enough money, in the trustee's judgment, to pay its taxes, insurance and upkeep for about ${p.years} years, but never more than half of what there is to divide. If that money runs out, the family pays what it costs, in proportion to how much each of them uses it.`
      : "No money is set aside for it. The family pays its taxes, insurance and upkeep, in proportion to how much each of them uses it.",
  );
  say(`${p.many ? "Everyone in the family may use it, in turns the family agrees each year. If they can't agree, the trustee sets the turns, as evenly as possible." : "The family may use it whenever they like."} Nobody pays rent. The trustee may rent it out when nobody is using it, and the rent goes to its upkeep.`);
  const agree = p.many ? "all the adults in the family agree in writing" : "the family asks for it in writing";
  say(
    `${
      p.sell === "any" && p.many
        ? "Any adult in the family may ask in writing for it to be sold. The trustee then has it valued by someone independent. The others have 90 days to say they will buy it at that price, and 90 more to pay. If none of them does, the trustee sells it."
        : p.sell !== "unused"
          ? `The trustee sells it only if ${agree}.`
          : `The trustee sells it if ${agree}, or if nobody in the family has used it for three years in a row.`
    } The trustee may also sell it if its bills have gone unpaid for a year and nobody in the family will pay them, and sells it if nobody in the family is living.`,
    ...L("trustee.sells"),
  );
  const charity = `${p.charities.length > 1 ? "in equal shares to " : "to "}${p.charities.join(" and ")}`;
  const family = `in the shares Article ${at("after")} gave them when ${two ? "the last of us" : "I"} died, leaving out any charity. The descendants of anyone who has died since take that one's share, per stirpes. If there are none, it is added to the others in proportion. Each share is held${p.handed === "held" ? "" : " or handed over"} under Article ${at("shares")}${p.handed === "closed" ? ", as it would be if it came from the trust of the person whose place they took" : ""}`;
  say(`When it is sold, what it brings and any money left for its upkeep ${p.proceeds === "charity" ? `goes ${charity}` : p.proceeds === "half" ? `goes half ${charity}, and half to the family` : "goes to the family"}${p.proceeds === "charity" ? "" : `, ${family}`}.`);
  say(`If it is still kept ${pen.limit}, it is handed over then to the family, in the same shares as if it had been sold.`, ...L("trust.longest"));
}

export interface FixerTerms {
  name: string;
  address: string;
  /** Whether a part locks while one of them is living: the fixer could be needed from then. */
  locks: boolean;
  /** Whether they may replace a trustee: not where that was left to a court. */
  replaces: boolean;
}

/** The article on whoever can fix the trust once they can't: a trust protector. */
export function fixer(pen: Pen, f: FixerTerms) {
  const { say, at, two, law } = pen;
  const L = on(law);
  const when = two ? (f.locks ? "From the day the first of us dies, for the Locked Part, and from the day the last of us dies, for all of it" : "From the day the last of us dies") : "From the day I die";
  say(`${when}, ${f.name}, of ${f.address}, is the protector of this trust: someone who can put it right when the law or the family changes. If they can't, won't or stop, they name the next one in a signed paper. If they haven't, most of the adults the trust is then for choose an attorney or a trust company that isn't related to them and doesn't work for them. An agent or guardian chooses for someone who can't manage.`, ...L("direct.power"));
  say(`The protector may, in a signed paper given to the trustee and to every adult the trust is then for: ${f.replaces ? `replace a trustee with a bank or trust company, or with a lawyer or accountant who isn't related to anyone it is for and doesn't work for them${two && f.locks ? ` (for the Locked Part, only as ${at("runs")}.5 says)` : ""}; ` : ""}change the wording to follow a change in the law or in taxes, or to put a mistake right; and move where the trust is run, and which state's law governs how it is run.`, ...L("direct.power", "trust.where"));
  say(`The protector may not change who benefits, how much anyone gets or when, bring back a power someone has given up, give anything to themselves or to anyone they have a duty to support, or change this paragraph${two && f.locks ? `, and may not touch what whoever is left is due under Article ${at("first")}` : ""}. Nobody can be the protector while they are a trustee, or while the trust is or could be for them.`);
  say("The protector must act in good faith and for the good of everyone the trust is for, and answers for it as a trustee would. They don't have to keep watch over the trustee. They may resign with 30 days' written notice, and may be paid a reasonable amount for what they do.", ...L("direct.duty", "direct.noWatch"));
}

/** Who may replace whoever runs the locked part, while one of them is living. */
export const lockedKeeper = (protector: boolean) => `While one of us is living and can manage, only that one may replace the trustee of the Locked Part, and only with someone like that. While they can't manage, only ${protector ? "the protector" : "a court"} may.`;

/** Who may replace whoever runs each person's trust. */
export function replacing(pen: Pen, by: string, locks: boolean, protector: boolean) {
  const { say, at, two, law } = pen;
  const L = on(law);
  const someone = "a bank or trust company, or with a lawyer or accountant who isn't related to them and doesn't work for them";
  const own = two ? (locks ? lockedKeeper(protector && by !== "court") : "Until the last of us dies, only we may.") : "While I am living, only I may.";
  say(
    by === "them"
      ? `${two ? "After the last of us dies" : "After I die"}, anyone who is 18 or older may replace the trustee of their own trust, as often as they like, with ${someone}. Whoever they choose must be independent. ${own}`
      : by === "protector"
        ? `${two ? "After the last of us dies" : "After I die"}, only the protector named in Article ${at("fixer")} may replace a trustee without a court. ${own.replace("someone like that", someone)}`
        : `${two ? "After the last of us dies" : "After I die"}, only a court may remove a trustee who won't resign. ${own.replace("someone like that", someone)}`,
    ...L("trustee.vacancy", "trustee.remove"),
  );
}

/** Someone who could be the protector: not a person who shares in it, runs it, or isn't grown up. */
export const couldFix = (r: { id: string; relation: string; birthYear: number | null }, year: number, gets: string[], runs: (string | undefined)[]) =>
  r.relation !== "charity" && r.id !== COMPANY && !gets.includes(r.id) && !runs.includes(r.id) && (r.birthYear === null ? r.relation !== "child" && r.relation !== "grandchild" : year - r.birthYear > 18);
