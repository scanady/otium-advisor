import { COMPANY } from "../estatePlan.ts";
import type { Block, Draft } from "../estateDrafts.ts";
import { and, type Case } from "./case.ts";
import { on, type StateLaw } from "./law.ts";
import type { TrustPapers } from "./trust.ts";

/*
 * A will, and the list of belongings it points to. The same in every state but for what each state's law makes different:
 * the home, how it is signed and proved, and how long someone may look after a young person's money (see law.ts).
 */
export function willPapers(c: Case, law: StateLaw, trust: TrustPapers | null) {
  const { s, estate, facts, full, county, born, called, chosen, nobody, relative, ageOf, heirs, backup, childrenEqually, helped, helpedLater, parentsAre, shared, signLine } = c;
  const L = on(law);
  const willFor = (id: string): Draft => {
    /** The other of them, married or not: the clauses say "my spouse", and `print` puts "my partner" where they aren't. */
    const spouse = s.two ? s.people.find((p) => p.id !== id)!.id : null;
    const print = (text: string) => (s.married ? text : text.replace(/\bmy spouse\b/g, "my partner").replace(/\bMy spouse\b/g, "My partner"));
    // Each will speaks only of its own maker's children.
    const children = c.children.filter(c.mine(id));
    const minors = c.minors.filter(c.mine(id));
    const theirs = spouse ? c.before(spouse) : [];
    const before = c.before(id);
    /** A share for children from before, while the other of them is living. */
    const early = !trust && spouse && before.length ? (facts.early ?? 0) : 0;
    const first = chosen("first");
    const next = chosen("next");
    const pr = [...(spouse ? [spouse] : []), ...[first, next].filter((x): x is string => x !== null)];
    const b: Block[] = [];
    let part = 0;
    let clause = 0;
    const people = heirs.filter((h) => !h.charity);
    const keepers = [chosen("first"), chosen("next")].filter((x): x is string => x !== null && (x === COMPANY || (relative(x) !== undefined && (ageOf(relative(x)!) ?? 0) >= law.minors.under)));
    const article = (title: string) => { part++; clause = 0; b.push({ is: "heading", text: `Article ${part}. ${title}` }); };
    const say = (text: string, ...law: string[]) => { clause++; b.push({ is: "item", mark: `${part}.${clause}`, text: print(text), law }); };
    const item = (mark: string, text: string, ...law: string[]) => b.push({ is: "item", mark: `(${mark})`, text: print(text), law });

    b.push({ is: "text", text: `I, ${full(id)}, of ${county()} County, ${law.name}, declare this to be my will. I revoke every will and codicil I have made before.` });

    article("My family");
    say(spouse && !s.married ? `I am not married. "My partner" in this will means ${full(spouse)}.` : spouse ? `I am married to ${full(spouse)}. "My spouse" in this will means ${full(spouse)}.` : "I am not married.");
    say(
      children.length
        ? `My children are ${and(children.map((c) => `${full(c.id)}, born ${born(c.id)}`))}. "My children" also means any child born to me, or legally adopted by me before turning 18, after I sign this will.`
        : `I have no living children. "My children" in this will means any child born to me, or legally adopted by me before turning 18, after I sign it.`,
      ...L("child.later", "words.descendants"),
    );
    if (theirs.length) say(`${and(theirs.map((r) => full(r.id)))} ${theirs.length > 1 ? "are children of my spouse and not of mine. They aren't" : "is a child of my spouse and not of mine, and isn't"} among "my children" unless I legally adopt them. Either way, ${theirs.length > 1 ? "they take" : "that child takes"} only what this will gives by name${trust ? `, or what ${trust.name} gives` : ""}.`);
    if (spouse && early) say(`If my spouse survives me, ${children.length > before.length ? `${and(children.filter((r) => !before.includes(r)).map((r) => full(r.id)))}, and any child born to me or adopted by me later, get nothing under Article 3` : "any child born to me or adopted by me later gets nothing under Article 3"}. I do this on purpose.`, ...L("child.onPurpose"));
    else if (spouse) say(law.will.childrenLater, ...L("child.onPurpose"));
    if (trust) say(`A child born to me or adopted by me after I sign this is provided for in ${trust.name}, so I leave them nothing more here, apart from what this will gives the people who share in that trust. I do this on purpose.`, ...L("child.onPurpose"));
    else if (!childrenEqually) say(`If ${spouse ? "my spouse doesn't survive me and " : ""}a child is born to me, or adopted by me before turning 18, after I sign this will, I haven't left that child out on purpose. They take the share ${law.name} law gives them.`, ...L("child.later"));

    article("My personal belongings");
    say(law.list.will, ...L("list.counts"));
    say(
      people.length
        ? `I give ${law.will.belongings}, except money and property used in a business, ${spouse ? "to my spouse, if my spouse survives me. If not, I give it " : ""}to ${trust ? `the people (but not any charity) who then share in ${trust.name}` : "the people (but not any charity) who take my remaining estate under Article 3"}, to share as they agree. If they can't agree within 60 days, or one of them is under 18, my personal representative divides it as fairly as is practical, and may sell what nobody wants and add the money to my remaining estate. Personal items may be handed straight to anyone under 21, or to the adult a child lives with.`
        : `${spouse ? `I give ${law.will.belongings}, except money and property used in a business, to my spouse, if my spouse survives me. If not, it is` : "The rest of my belongings are"} part of my remaining estate.`,
    );

    article("Everything else");
    const rest = `everything else I own when I die, wherever it is and whenever I got it ("my remaining estate")`;
    if (trust) {
      say(`I give ${rest} to the trustee then serving of ${trust.name}, dated ____________________, ________, which ${s.two ? "we both" : "I"} signed before this will. It is added to that trust and held on its terms as they stand when I die. It is the only trust of that name, and a missing or wrong date doesn't undo this gift.`, ...L("pour.gift"));
      say(`If that trust has been cancelled, or can't take this gift, ${spouse ? "I give my remaining estate to my spouse, if my spouse survives me. If not, I give it" : "I give my remaining estate"} to the trustee that trust names to follow ${s.two ? "us" : "me"}, to hold under this will on the terms that trust had, when I signed this will, for after ${s.two ? "we have both died" : "my death"}. I make those terms part of this will for that purpose only.`, ...L("pour.byReference", "pour.lapse"));
    } else {
    if (spouse && early) {
      const many = before.length > 1;
      say(`If my spouse survives me, I give ${early === 50 ? "half" : "a quarter"} of ${rest} ${many ? "in equal shares " : ""}to ${and(before.map((r) => full(r.id)))}, and what is left of it to my spouse. If ${many ? "one of those children" : "that child"} doesn't survive me, that share goes to their descendants who survive me, per stirpes. If there are none, it ${many ? "is added to the others' shares or, if none of them can take, " : ""}goes to my spouse.`, ...L("will.reaches", "will.standIn"));
    } else if (spouse) say(`I give ${rest} to my spouse, if my spouse survives me.`, ...L("will.reaches"));
    const first3 = estate.plan.heirs;
    say(`${spouse ? "If my spouse doesn't survive me, I give my remaining estate" : `I give ${rest}`} ${childrenEqually ? "to my children, in equal shares" : shared(heirs, first3?.firstShares, first3?.first ?? [])}.`, ...(spouse ? [] : [...L("will.reaches")]));
    if (people.length) say(`If ${childrenEqually ? "a child of mine" : people.length > 1 ? "one of these people" : full(people[0].id)} doesn't survive me, that share goes to their descendants who survive me, per stirpes.${heirs.length > 1 || childrenEqually ? " If there are none, it is added to the other shares in proportion." : ""}`, ...L("will.standIn"));
    if (backup.length) say(`If nobody in the paragraphs above can take my remaining estate, I give it ${shared(backup.map((id) => ({ id, charity: relative(id)?.relation === "charity" })), first3?.backupShares, backup)}.${backup.length > 1 ? " The share of anyone who doesn't survive me is added to the others in proportion." : ""}`);
    if (heirs.some((h) => h.charity) || backup.some((id) => relative(id)?.relation === "charity")) say("If nobody above can take a gift I left to charity, my personal representative gives it to a charity whose work is as close to it as possible.");
    say(`If any of my estate is still not given to anyone, it goes to the people who would inherit from me under ${law.name} law if I had died without a will${s.married ? " and without a spouse" : ""}.`, ...L("heirs.byLaw"));
    }
    say("I am not using any power I may have to say who gets property that belongs to a trust or to someone else.", ...L("will.noPower"));

    law.will.home?.({ article, say, trust, spouse: spouse !== null, minor: minors.length > 0, people: people.length, two: s.two });

    // A share of someone on benefits, whoever it comes from here, is never put in their own hands.
    const onBenefits = [...helped, ...helpedLater].filter((r) => (r.parent !== null && helpedLater.includes(r)) || heirs.some((h) => h.id === r.id) || backup.includes(r.id) || (early > 0 && before.some((x) => x.id === r.id)));
    let young = 0;
    if (!trust && people.length) {
      article("Money for young people");
      young = part;
      const kept = (keepers.length ? full(keepers[0]) : nobody("Who looks after money for a child", "first"));
      say(`Except for personal items under 2.2, if something from my estate is due to a person who is under ${law.minors.under} on the day it is handed over, my personal representative must hand it to a custodian for that person under the ${law.minors.act}, and not to the person or to a parent as such. It belongs to that person from the start, and is used for their benefit. The custodianship ends when they reach ${law.minors.until}, or at their death if sooner, when it goes to their estate. The transfer papers must say it lasts until ${law.minors.until}.`, ...L("custodian.byWill", "custodian.until", "custodian.under"));
      for (const h of people.filter((x) => x.age !== null && x.age < law.minors.under && !onBenefits.some((r) => r.id === x.id))) say(`For ${full(h.id)}, I name ${kept} as custodian for ${full(h.id)} under the ${law.minors.act}.${keepers.length > 1 ? ` If ${kept} can't, won't or isn't eligible to serve for any property, I name ${full(keepers[1])} for that property, as custodian for ${full(h.id)} under the ${law.minors.act}.` : ""}`, ...L("custodian.name", "custodian.who"));
      say(`For anyone else under ${law.minors.under}, I name ${kept}${keepers.length > 1 ? `, or for any property ${kept} can't hold, ${full(keepers[1])}` : ""}, as custodian for that person under the ${law.minors.act}. If none can serve, my personal representative chooses another eligible adult.`, ...L("custodian.name", "custodian.chosen", "custodian.who"));
      if (law.will.land) say(law.will.land, ...L("custodian.name", "custodian.byWill"));
    }

    if (!trust && onBenefits.length) {
      article("Money for someone on benefits");
      const here = part;
      const holders = keepers.filter((x) => !onBenefits.some((r) => r.id === x));
      const named = and(onBenefits.map((r) => full(r.id)));
      say(`Anything this will gives, a home or part of one included, to ${named}, or to anyone else${spouse ? " but my spouse" : ""} who is due something and, on the day it is handed over, gets, has applied for or in the trustee's judgment will soon need Supplemental Security Income, Medicaid for a disability or long-term care, or another public disability benefit limited by what they own, isn't handed to them, to a custodian or to a guardian. I give it instead to the trustee named in ${here}.5, to hold as a trust of its own for that one person for as long as they live, as far as the law allows. Student aid and help paying for ordinary health insurance don't count as benefits here. This Article comes before every other Article. Personal items under 2.2 that they can use may still be handed to them.`, "SSA POMS SI 01120.200", ...L("trust.create"));
      say("The trustee may, but never has to, pay for things that make that person's life better, as much and as often as the trustee alone thinks best. These payments are meant to add to public benefits, not replace them. The trustee pays whoever provides something, not the person, unless the trustee has checked that paying them won't do harm. The trustee may pay for food or a home even if that lowers a benefit, when it leaves the person better off, and may pay into an ABLE account of theirs, keeping in mind that a state may claim what is left in one. What isn't spent is added to the trust.", "SSA POMS SI 01120.200", "26 U.S.C. §529A", ...L("owed.upToTrustee"));
      say("That person can't take anything from the trust, make the trustee pay, or decide anything about it, and can't sell it, promise it or give it away. It is subject to a spendthrift trust, and nobody they owe can take it before it is spent for them, as far as the law allows. Nothing that already belongs to them may be added to it.", ...L("owed.spendthrift", "owed.upToTrustee"));
      say(`When that person dies, the trustee may pay for their funeral, and gives what is left to their descendants then living, per stirpes. If there are none, it goes to whoever would take my remaining estate under Article 3 if I${spouse ? " and my spouse" : ""} had died right then. ${young ? `A share for someone under ${law.minors.under} is handed over as Article ${young} says, and a` : "A"} share for someone this Article covers is held under it. This is my own money, not theirs, so no state is to be paid back from it.`, "42 U.S.C. §1396p(d)", ...L("words.descendants"));
      say(`${holders.length ? full(holders[0]) : nobody(`Who looks after ${called(onBenefits[0].id)}'s share`, "first")} is the trustee.${holders.length > 1 ? ` If ${full(holders[0])} can't, won't or stops, it is ${full(holders[1])}.` : ""} If nobody named can serve, the last trustee names the next in a signed paper or, if they haven't, a court does. It can never be the person it is for, or their husband or wife. No trustee has to post a bond. A trustee may be paid a reasonable amount, and gives an account every year to ${holders.length > 1 ? `${full(holders[1])} or, once ${full(holders[1])} is the trustee, to an` : "an"} adult who isn't the trustee, looks out for that person and wouldn't get what is left.`, ...L("trustee.next", "trustee.bond", "trustee.tells"));
      say(`The trustee has every power ${law.name} law gives a trustee, may keep a home for that person to live in without rent, and may join this trust with another held for them only if none of the money in that one was ever theirs, no state has to be paid back from it, and its terms protect their benefits just as well. If the person needs no such benefit any more, the trustee may pay for anything that is good for them, but the trust goes on. Ninety years after I die, each trust here ends. What is left goes to another trust for that person that protects their benefits just as well or, if there can't be one, to whoever would take it under ${here}.4 if they had died that day. It is never handed to them. No trustee may end a trust here because it is small, under ${law.trust.small}, except by moving it to a trust like that.`, ...L("trustee.powers", "trust.limit", "trust.small"));
    }

    let raising = 0;
    if (minors.length) {
      article("Who raises my children");
      raising = part;
      const g = chosen("guardian");
      const g2 = chosen("guardianNext");
      say(`If a child of mine is under 18 and has no living parent able to care for them, I ask the court to appoint ${g ? full(g) : nobody("Who raises your children", "guardian")} as guardian of the person of each of them${g2 ? `, or ${full(g2)} if the first can't or won't serve` : ""}. If a child needs ${law.will.propertyGuardian}, I ask for ${keepers.length ? full(keepers[0]) : nobody("Who looks after money for a child", "first")}${keepers.length > 1 ? `, or ${full(keepers[1])} as alternate` : ""}.${law.will.guardianBond}${law.will.raising(parentsAre)}`, ...L("guardian.wish", "guardian.paper"));
    }

    article("Who carries this out");
    say(`I appoint ${pr.length ? full(pr[0]) : nobody("Who settles your estate", "first")} as ${law.will.executor}.${pr.slice(1).map((x, i) => ` If ${full(pr[i])} can't, won't or isn't qualified to serve, I appoint ${full(x)}.`).join("")}`, ...L("settle.resident", "settle.cannot", "settle.away"));
    if (!chosen("first")) nobody("Who settles your estate", "first");
    say(law.will.bond, ...L("settle.bond"));
    say(`My personal representative has every power ${law.name} law gives, and these as well, without asking a court:`, ...L("settle.powers"));
    item("a", "to sell, mortgage or lease any property I own, including land and buildings, publicly or privately, for cash or on credit;", ...L("settle.sells"));
    item("b", "to keep, insure, repair or run any property or business for as long as it makes sense;");
    item("c", "to divide my estate in money, in things, or in both, and to put particular things in particular shares at their value that day;");
    item("d", "to see and manage my online accounts and other digital assets, and I consent to disclosure to my personal representative of all of them, including the content of electronic communications I sent or received;", ...L("online.agree", "online.content"));
    item("e", "to settle claims, choose how my taxes are filed, and hire and pay people to help.");
    say("My personal representative pays my funeral, the costs of settling my estate, and the debts that can be enforced against it. A gift of property with a loan on it does not include paying off the loan.", ...L("debts.loans"));
    say(`Any estate tax is shared out the way ${law.name} law says when a will is silent.`, ...L("tax.shared"));

    article("What the words mean");
    say("Someone survives me only if they are still living 30 days after I die. A child conceived before I die and born afterwards counts as surviving me if they live 30 days after birth.", ...L("survive.days", "words.unborn"));
    say("Descendants are children, grandchildren and so on, by birth or legal adoption. Per stirpes means each branch of a family shares equally, starting with the children, and the children of someone who has died divide that person's share.", ...L("words.descendants"));
    if (spouse) say("My spouse and I may sign wills that match. We haven't promised each other to keep them: either of us may change ours at any time, even after the other has died.", ...L("will.noPromise"));
    const cut = theirs.length ? ` ${theirs.length > 1 ? "My spouse's own children, unless I have adopted them, and those children's" : "My spouse's own child, unless I have adopted them, and that child's"} descendants are read then as having died before me too, even if this will names them.` : "";
    if (spouse && !s.married) say(`If, when I die, my partner and I are no longer together as a couple, this will is read as if my partner had died before me.${cut} We are no longer together once either of us has told the other so in a dated, signed paper, or married someone else, or we have lived apart for six months because one of us wanted to end it. Living apart for work, care or health doesn't count. If we have got back together since, this paragraph doesn't apply. If we have married each other, this counts instead: ${law.parting.will}${minors.length ? ` It doesn't change Article ${raising}: my children's other parent is still their parent.` : ""}`, ...L("guardian.parent"));
    if (s.married) say(`${law.parting.will}${cut} This doesn't apply if we have married each other again.${minors.length ? ` It doesn't change Article ${raising}: my children's other parent is still their parent.` : ""}`, ...L("will.divorce", "guardian.parent")); // words-ok: the legal term
    say(`This will is governed by ${law.name} law. If part of it can't be carried out, the rest still stands.`);

    b.push(...law.will.signs(id, c));
    return {
      id: `will-${id}`,
      name: `${called(id)}'s will`,
      whose: [id],
      blocks: [{ is: "heading", text: `Last Will of ${full(id)}` }, ...b],
      signing: law.will.signing(c),
    };
  };

  /** Belongings, thing by thing: filled in by hand, and changed whenever they like. */
  const listFor = (id: string): Draft => ({
    id: `list-${id}`,
    name: `${called(id)}'s list of belongings`,
    whose: [id],
    blocks: [
      { is: "heading", text: "Who gets my belongings" },
      { is: "text", text: `I, ${full(id)}, ${law.list.opens} It covers personal belongings only: not money, accounts, land or anything used in a business. It replaces any earlier list wherever the two differ.`, law: [...L("list.counts")] },
      { is: "text", text: "If someone listed here doesn't survive me, that item passes under my will. Cross out the lines you don't use before you sign. To change this list, sign and date a new one." },
      ...Array.from({ length: 8 }, (): Block => ({ is: "sign", lines: ["What it is, clearly enough to tell it from anything else", "Who gets it: full name"] })),
      { is: "sign", lines: signLine(id) },
    ],
    signing: law.list.signing,
  });
  return { willFor, listFor };
}
