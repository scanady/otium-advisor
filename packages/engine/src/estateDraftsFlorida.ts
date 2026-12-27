import { estateTaxFree, type Estate, type Relative, type Rule } from "./estate.ts";
import { blank, stateIn, type Ask, type Block, type Check, type Draft, type DraftFacts, type Packet, type Particulars, type Stop } from "./estateDrafts.ts";
import { COMPANY, situationOf, type PlanThing, type Role } from "./estatePlan.ts";
import { estimate } from "./format.ts";
import { couldFix } from "./estateLongTrustFlorida.ts";
import { trustPapers, trustStops, type TrustPapers } from "./estateTrustFlorida.ts";
import type { Household } from "./household.ts";

/*
 * The papers most Florida households need: the living trust when that is their plan (estateTrustFlorida.ts), a will with its affidavit, a power of attorney, the choice
 * of someone to speak for your health, a living will, a release of health records, and the choice of who raises the
 * children. Read against the 2026 Florida Statutes on the date below. No attorney has reviewed them yet.
 *
 * Where Florida gives a form (the health surrogate, the living will, a will's affidavit, a notary's certificate), its
 * words are used as they stand. Everything else is ours, and says which section it rests on.
 */

export const FLORIDA_CHECKED = "2026-12-25";
const S = (section: string) => `Fla. Stat. §${section}`;
const HIPAA = "45 CFR §164.508(c)";
/** A custodian looks after a young person's money until this age at the latest (§710.123). */
const HANDED_OVER = 25;
/** Someone younger than this when it reaches them counts as a minor for a custodian (§710.102(12)). */
const CUSTODY_UNDER = 21;
const and = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : words.length === 2 ? words.join(" and ") : `${words.slice(0, -1).join(", ")}, and ${words.at(-1)}`);

export function draftFlorida(household: Household, estate: Estate, facts: DraftFacts, today: Date): Packet {
  const year = today.getFullYear();
  const s = situationOf(household, estate, year);
  const asks: Ask[] = [];
  const ask = (a: Omit<Ask, "has">, has: boolean) => { if (!asks.some((x) => x.label === a.label)) asks.push({ ...a, has }); };
  const need = (label: string, value: string | undefined, a: Omit<Ask, "label" | "has">): string => {
    const said = value?.trim();
    ask({ ...a, label }, Boolean(said));
    return said || blank(label);
  };
  /** A job nobody has been given. */
  const nobody = (label: string, role: Role) => need(label, undefined, { fact: "job", role });
  const called = (id: string) => s.people.find((p) => p.id === id)?.name ?? estate.relatives.find((r) => r.id === id)?.name.trim() ?? "Someone";
  const their = (id: string) => `${called(id)}'s`;
  const of = (id: string): Partial<Particulars> => facts.of[id] ?? {};
  const full = (id: string) => (id === COMPANY ? need("Name of the bank or trust company", facts.company, { fact: "company" }) : need(`${their(id)} full legal name`, of(id).fullName, { fact: "fullName", about: id }));
  const address = (id: string) => need(`${their(id)} address`, of(id).address, { fact: "address", about: id });
  const phone = (id: string) => need(`${their(id)} phone`, of(id).phone, { fact: "phone", about: id });
  const born = (id: string) => need(`${their(id)} date of birth`, of(id).born && longDate(of(id).born!), { fact: "born", about: id });
  const county = () => need("The county you live in", facts.county, { fact: "county" });
  /** Only someone they picked themselves: the app's own suggestion never goes into a paper. */
  const relative = (id: string): Relative | undefined => estate.relatives.find((r) => r.id === id);

  /** By their birthday where we have it: by the year alone, someone is a child until the year they turn 18 is over. */
  const ageOf = (r: Relative): number | null => {
    const day = of(r.id).born;
    if (day) { const [y, m, d] = day.split("-").map(Number); return year - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0); }
    return r.birthYear === null ? null : year - r.birthYear - 1;
  };
  /** Only someone they picked themselves, old enough, and not the same person twice: the app's own suggestion never goes into a paper. */
  const FIRST: Partial<Record<Role, Role>> = { next: "first", guardianNext: "guardian" };
  const tooYoung = (id: string) => { const r = relative(id); return r !== undefined && (ageOf(r) ?? 99) < 18; };
  const chosen = (role: Role): string | null => {
    const id = estate.plan.roles[role] ?? null;
    return id === null || tooYoung(id) || (FIRST[role] && estate.plan.roles[FIRST[role]!] === id) ? null : id;
  };
  const minors = estate.relatives.filter((r) => r.relation === "child" && (ageOf(r) ?? 99) < 18);
  const children = estate.relatives.filter((r) => r.relation === "child");
  const home = s.things.find((t) => t.sort === "home");
  /** The home stays with the other of them, whatever a will says. */
  const homeShared = home !== undefined && home.owners.length > 1;
  const heirs = s.heirs.map((h) => ({ ...h, age: h.charity ? null : ageOf(relative(h.id)!) }));
  const backup = estate.plan.heirs?.backup ?? [];
  /** All their children, and nobody else, equally: then one born later shares too. */
  const childrenEqually = heirs.length > 0 && heirs.length === children.length && heirs.every((h) => children.some((c) => c.id === h.id) && Math.abs(h.share - 1 / heirs.length) < 0.01);

  /* ---- what these clauses can't do well */
  const stops: Stop[] = [];
  const noWill = (why: string, instead: string, at?: string) => stops.push({ papers: s.two ? "Your wills" : "Your will", why, instead, ...(at && { at }) });
  const LAWYER = "This part needs an attorney. If you can't afford one, your local legal aid office or a law school clinic may help for free.";
  if (!s.two && facts.single === null) noWill("You haven't said whether you're married to anyone. Being separated still counts as married, and a husband or wife has rights no will can take away.", "Say so with your details.", "papers/single");
  if (!s.two && facts.single === false) noWill("You're married to someone who isn't in this plan. Florida gives them rights in your home and in what you leave.", LAWYER);
  if (heirs.length === 0) noWill("You haven't said who it should go to.", "Say who on What matters.", "matters");
  if (s.two && estate.married === null) noWill("You haven't said whether you're married to each other. Florida gives a husband or wife rights no will can take away.", "Say so on People.", "people");
  if (s.two && estate.married === false) noWill("These wills are written for a married couple, or for one person. For two people who aren't married, some of the words and rights are different.", LAWYER);
  if (children.length > 0 && s.two && estate.plan.blended === null) noWill("You haven't said whether either of you has children from another relationship.", "Say so with your details.", "papers/blended");
  if (estate.plan.blended) noWill("One of you has children from another relationship. A will that leaves everything to each other lets whoever lives longer leave those children out.", LAWYER);
  const helped = estate.relatives.filter((r) => r.benefits && (heirs.some((h) => h.id === r.id) || backup.includes(r.id)));
  if (helped.length) noWill(`${and(helped.map((r) => called(r.id)))} ${helped.length > 1 ? "get" : "gets"} benefits that money left directly to them could end.`, `${LAWYER} Ask for a special needs trust.`);
  if (homeShared && s.married && facts.survivorDeed === null) noWill("We need to know how you own your home. If you were married when you both went on the deed, or it says \"right of survivorship\" or \"tenants by the entirety\", it goes to whoever lives longer. If not, half of it may be stuck.", "Look at the deed, then tell us with your details.", "papers/deed");
  if (homeShared && s.married && facts.survivorDeed === false) noWill("Your deed may not pass the home to whoever lives longer. Then a will can't always leave one half to the other.", `${LAWYER} A new deed may fix it.`);
  const leftOut = minors.filter((m) => !heirs.some((h) => h.id === m.id));
  if (heirs.length && leftOut.length) noWill(`${and(leftOut.map((m) => called(m.id)))} ${leftOut.length > 1 ? "are" : "is"} under 18 and left nothing.`, LAWYER);
  const ageless = children.filter((c) => ageOf(c) === null && !heirs.some((h) => h.id === c.id));
  if (ageless.length && home) noWill(`We don't know how old ${and(ageless.map((c) => called(c.id)))} ${ageless.length > 1 ? "are" : "is"}, so we can't tell whether a will can leave your home.`, "Add their birth years on People.", "people");
  const adrift = estate.relatives.filter((g) => g.relation === "grandchild" && (g.parent === null || !relative(g.parent)) && !heirs.some((h) => h.id === g.id));
  if (adrift.length && heirs.length) noWill(`We don't know who ${and(adrift.map((g) => their(g.id)))} parent is. If that parent has died, this may leave ${adrift.length > 1 ? "them" : called(adrift[0].id)} nothing.`, "Add the parent on People, or name the grandchild.", "people");
  for (const id of new Set(Object.values(estate.plan.roles))) if (id && tooYoung(id)) stops.push({ papers: `The jobs you gave ${called(id)}`, why: `${called(id)} is under 18 and can't do them.`, instead: "Choose someone else on Who runs it.", at: "who" });
  if (home && !homeShared && minors.length) noWill(`Florida doesn't let a will leave the home you live in while you have a child under 18, and yours isn't owned by you both.`, LAWYER);
  if (home && !homeShared && s.married) noWill("Only one of you owns the home. Florida limits who it can be left to when you're married.", LAWYER);
  if (minors.length && home && !childrenEqually) noWill("If you both die while a child is under 18, Florida decides who gets the home, and it may not match who you've chosen.", LAWYER);
  if (s.total > estateTaxFree(year)) noWill("You have more than one person can leave free of federal estate tax.", LAWYER);
  const youngUnknown = heirs.filter((h) => !h.charity && h.age === null);
  if (youngUnknown.length) noWill(`We don't know how old ${and(youngUnknown.map((h) => h.name))} ${youngUnknown.length > 1 ? "are" : "is"}, so we can't tell whether someone has to look after the money.`, "Add their birth years on People.", "people");

  const drafts: Draft[] = [];
  const checks: Check[] = [];

  /* ---- signing */
  const WITNESSES = "Two adults watch you sign, then sign themselves, all in the same room at the same time.";
  const NOTARY = "A notary is there too, checks who everyone is, and fills in the last page.";
  const signLine = (id: string) => [`Signature of ${full(id)}`, "Date"];
  const WITNESS_LINES: Block[] = ["First", "Second"].map((which) => ({ is: "sign", lines: [`${which} witness: signature`, "Print name", "Address"] }));
  const notarized = (ids: string[], paper: string): Block[] => [
    { is: "text", text: "STATE OF FLORIDA\nCOUNTY OF ____________________" },
    { is: "text", text: `The foregoing instrument was acknowledged before me by means of ☐ physical presence or ☐ online notarization, this ______ day of ____________________, ________, by ${and(ids.map(full))}. This certificate belongs to ${paper}.`, law: [S("117.05(13)(b)")] },
    { is: "sign", lines: ["Signature of Notary Public – State of Florida", "Print, type, or stamp commissioned name of Notary Public"] },
    { is: "text", text: "☐ Personally known   OR   ☐ Produced identification\nType of identification produced: ______________________________" },
  ];

  /* ---- wills */
  /** Who shares, in whole parts, so the shares always add up. */
  const shared = (list: { id: string; charity: boolean }[], rule: Rule["firstShares"], order: string[], living = "if they survive me"): string => {
    const who = (h: { id: string; charity: boolean }) => (h.charity ? full(h.id) : `${full(h.id)}${list === heirs ? "" : `, ${living}`}`);
    if (list.length === 1) return `to ${who(list[0])}`;
    const raw = list.map((h) => (rule?.length === order.length ? rule[order.indexOf(h.id)] : 1));
    const some = list.filter((_, i) => raw[i] > 0);
    if (some.length > 0 && some.length < list.length) return shared(some, rule, order, living);
    // 33, 33 and 34 is how a page writes thirds.
    if (Math.max(...raw) - Math.min(...raw) <= 1) return `in equal shares to ${and(list.map(who))}`;
    const whole = raw.map((x) => Math.round(x * 100));
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const by = whole.reduce(gcd);
    return `divided into ${whole.reduce((a, x) => a + x, 0) / by} equal parts: ${and(list.map((h, i) => `${whole[i] / by} to ${who(h)}`))}`;
  };
  /** Set once their living trust is written: the wills then send what was left out to it. */
  let trust: TrustPapers | null = null;
  const willFor = (id: string): Draft => {
    const spouse = s.married ? s.people.find((p) => p.id !== id)!.id : null;
    const first = chosen("first");
    const next = chosen("next");
    const pr = [...(spouse ? [spouse] : []), ...[first, next].filter((x): x is string => x !== null)];
    const b: Block[] = [];
    let part = 0;
    let clause = 0;
    const people = heirs.filter((h) => !h.charity);
    const keepers = [chosen("first"), chosen("next")].filter((x): x is string => x !== null && (x === COMPANY || (relative(x) !== undefined && (ageOf(relative(x)!) ?? 0) >= CUSTODY_UNDER)));
    const article = (title: string) => { part++; clause = 0; b.push({ is: "heading", text: `Article ${part}. ${title}` }); };
    const say = (text: string, ...law: string[]) => { clause++; b.push({ is: "item", mark: `${part}.${clause}`, text, law }); };
    const item = (mark: string, text: string, ...law: string[]) => b.push({ is: "item", mark: `(${mark})`, text, law });

    b.push({ is: "text", text: `I, ${full(id)}, of ${county()} County, Florida, declare this to be my will. I revoke every will and codicil I have made before.` });

    article("My family");
    say(spouse ? `I am married to ${full(spouse)}. "My spouse" in this will means ${full(spouse)}.` : "I am not married.");
    say(
      children.length
        ? `My children are ${and(children.map((c) => `${full(c.id)}, born ${born(c.id)}`))}. "My children" also means any child born to me, or legally adopted by me before turning 18, after I sign this will.`
        : `I have no living children. "My children" in this will means any child born to me, or legally adopted by me before turning 18, after I sign it.`,
      S("732.302"),
      S("732.608"),
    );
    if (spouse) say("If my spouse survives me, my children, including any born or adopted later, get only what my list of belongings leaves them. I do this on purpose.", S("732.302(1)"));
    if (trust) say(`A child born to me or adopted by me after I sign this is provided for in ${trust.name}, so I leave them nothing more here, apart from what this will gives the people who share in that trust. I do this on purpose.`, S("732.302(1)"));
    else if (!childrenEqually) say(`If ${spouse ? "my spouse doesn't survive me and " : ""}a child is born to me, or adopted by me before turning 18, after I sign this will, I haven't left that child out on purpose. They take the share Florida law gives them.`, S("732.302"));

    article("My personal belongings");
    say("I may leave a signed list that says who gets particular belongings. My personal representative must follow it. If I leave more than one, the latest decides wherever they differ. If no list is found within 30 days after my personal representative is appointed, they may go ahead as if there were none.", S("732.515"));
    say(
      people.length
        ? `I give the rest of my tangible personal property, except money and property used in a business, ${spouse ? "to my spouse, if my spouse survives me. If not, I give it " : ""}to ${trust ? `the people (but not any charity) who then share in ${trust.name}` : "the people (but not any charity) who take my remaining estate under Article 3"}, to share as they agree. If they can't agree within 60 days, or one of them is under 18, my personal representative divides it as fairly as is practical, and may sell what nobody wants and add the money to my remaining estate. Personal items may be handed straight to anyone under 21, or to the adult a child lives with.`
        : `${spouse ? "I give the rest of my tangible personal property, except money and property used in a business, to my spouse, if my spouse survives me. If not, it is" : "The rest of my belongings are"} part of my remaining estate.`,
    );

    article("Everything else");
    const rest = `everything else I own when I die, wherever it is and whenever I got it ("my remaining estate")`;
    if (trust) {
      say(`I give ${rest} to the trustee then serving of ${trust.name}, dated ____________________, ________, which ${s.two ? "we both" : "I"} signed before this will. It is added to that trust and held on its terms as they stand when I die. It is the only trust of that name, and a missing or wrong date doesn't undo this gift.`, S("732.513"));
      say(`If that trust has been cancelled, or can't take this gift, ${spouse ? "I give my remaining estate to my spouse, if my spouse survives me. If not, I give it" : "I give my remaining estate"} to the trustee that trust names to follow ${s.two ? "us" : "me"}, to hold under this will on the terms that trust had, when I signed this will, for after ${s.two ? "we have both died" : "my death"}. I make those terms part of this will for that purpose only.`, S("732.512"), S("732.513(4)"));
    } else {
    if (spouse) say(`I give ${rest} to my spouse, if my spouse survives me.`, S("732.6005(2)"));
    const first3 = estate.plan.heirs;
    say(`${spouse ? "If my spouse doesn't survive me, I give my remaining estate" : `I give ${rest}`} ${childrenEqually ? "to my children, in equal shares" : shared(heirs, first3?.firstShares, first3?.first ?? [])}.`, ...(spouse ? [] : [S("732.6005(2)")]));
    if (people.length) say(`If ${childrenEqually ? "a child of mine" : people.length > 1 ? "one of these people" : full(people[0].id)} doesn't survive me, that share goes to their descendants who survive me, per stirpes.${heirs.length > 1 || childrenEqually ? " If there are none, it is added to the other shares in proportion." : ""}`, S("732.603"));
    if (backup.length) say(`If nobody in the paragraphs above can take my remaining estate, I give it ${shared(backup.map((id) => ({ id, charity: relative(id)?.relation === "charity" })), first3?.backupShares, backup)}.${backup.length > 1 ? " The share of anyone who doesn't survive me is added to the others in proportion." : ""}`);
    if (heirs.some((h) => h.charity) || backup.some((id) => relative(id)?.relation === "charity")) say("If nobody above can take a gift I left to charity, my personal representative gives it to a charity whose work is as close to it as possible.");
    say(`If any of my estate is still not given to anyone, it goes to the people who would inherit from me under Florida law if I had died without a will${spouse ? " and without a spouse" : ""}.`, S("732.103"));
    }
    say("I am not using any power I may have to say who gets property that belongs to a trust or to someone else.", S("732.607"));

    article("The home I live in");
    say("Florida law and the state constitution limit how a home can be left by someone with a spouse or a child under 18. If I can't leave my home, or a share in it, as this will says, it goes as the law requires, and the rest of this will still stands.", S("732.401"), S("732.4015"));
    if (trust && (spouse || people.length)) say(`If I own a home that Florida's constitution protects, and the law lets me leave it by will, I give it ${spouse ? "to my spouse outright, if my spouse survives me" : ""}${spouse && people.length ? ". If not, I give it " : ""}${people.length ? `separately to the trustee of ${trust.name}, or if that trust can't take it, to the trustee in 3.2, for the people (but not any charity) who share in that trust after ${s.two ? "we have both died" : "my death"}, each having their part of the home itself in proportion to their shares` : ""}. It isn't part of my remaining estate. Neither the home nor what it sells for may be used to pay my debts, taxes or costs.`, S("732.4015(1)"), S("736.1109"), S("733.607(1)"));
    if (!trust && people.length) say(`If this will leaves the home I live in, or a share in it, to a person under ${CUSTODY_UNDER} on the day I die, I give it to the custodian named for them in Article 5, as custodian for that person under the Florida Uniform Transfers to Minors Act, who may keep, rent or sell it. This lasts until ${HANDED_OVER}, or the latest earlier age the law allows. My personal representative may sign and record what is needed to show this.`, S("710.104"), S("710.106"), S("710.123(1)"), S("733.607(1)"));

    if (!trust && people.length) {
      article("Money for young people");
      const kept = (keepers.length ? full(keepers[0]) : nobody("Who looks after money for a child", "first"));
      say(`Except for personal items under 2.2, if something from my estate is due to a person who is under ${CUSTODY_UNDER} on the day it is handed over, my personal representative must hand it to a custodian for that person under the Florida Uniform Transfers to Minors Act, and not to the person or to a parent as such. It belongs to that person from the start, and is used for their benefit. The custodianship ends when they reach ${HANDED_OVER}, or at their death if sooner, when it goes to their estate. The transfer papers must say it lasts until ${HANDED_OVER}.`, S("710.106"), S("710.123(1)(a)"), S("710.102(12)"));
      for (const h of people.filter((x) => x.age !== null && x.age < CUSTODY_UNDER)) say(`For ${full(h.id)}, I name ${kept} as custodian for ${full(h.id)} under the Florida Uniform Transfers to Minors Act.${keepers.length > 1 ? ` If ${kept} can't, won't or isn't eligible to serve for any property, I name ${full(keepers[1])} for that property, as custodian for ${full(h.id)} under the Florida Uniform Transfers to Minors Act.` : ""}`, S("710.104"), S("710.111(1)(g)"));
      say(`For anyone else under ${CUSTODY_UNDER}, I name ${kept}${keepers.length > 1 ? `, or for any property ${kept} can't hold, ${full(keepers[1])}` : ""}, as custodian for that person under the Florida Uniform Transfers to Minors Act. If none can serve, my personal representative chooses another eligible adult.`, S("710.104"), S("710.106(3)"), S("710.111(1)(g)"));
    }

    let raising = 0;
    if (minors.length) {
      article("Who raises my children");
      raising = part;
      const g = chosen("guardian");
      const g2 = chosen("guardianNext");
      say(`If a child of mine is under 18 and has no living parent able to care for them, I ask the court to appoint ${g ? full(g) : nobody("Who raises your children", "guardian")} as guardian of the person of each of them${g2 ? `, or ${full(g2)} if the first can't or won't serve` : ""}. If a child needs a guardian of property, I ask for ${keepers.length ? full(keepers[0]) : nobody("Who looks after money for a child", "first")}${keepers.length > 1 ? `, or ${full(keepers[1])} as alternate` : ""}.${s.two ? " I have also signed, or mean to sign, a separate declaration that says the same." : ""}`, S("744.312(3)(c)"), S("744.3046"));
    }

    article("Who carries this out");
    say(`I appoint ${pr.length ? full(pr[0]) : nobody("Who settles your estate", "first")} as my personal representative.${pr.slice(1).map((x, i) => ` If ${full(pr[i])} can't, won't or isn't qualified to serve, I appoint ${full(x)}.`).join("")}`, S("733.302"), S("733.303"), S("733.304"));
    if (!chosen("first")) nobody("Who settles your estate", "first");
    say("No personal representative has to post a bond.", S("733.402(1)"));
    say("My personal representative has every power Florida law gives, and these as well, without asking a court:", S("733.612"));
    item("a", "to sell, mortgage or lease any property I own, including land and buildings, publicly or privately, for cash or on credit;", S("733.613(2)"));
    item("b", "to keep, insure, repair or run any property or business for as long as it makes sense;");
    item("c", "to divide my estate in money, in things, or in both, and to put particular things in particular shares at their value that day;");
    item("d", "to see and manage my online accounts and other digital assets, and I consent to disclosure to my personal representative of all of them, including the content of electronic communications I sent or received;", S("740.003(2)"), S("740.006"));
    item("e", "to settle claims, choose how my taxes are filed, and hire and pay people to help.");
    say("My personal representative pays my funeral, the costs of settling my estate, and the debts that can be enforced against it. A gift of property with a loan on it does not include paying off the loan.", S("733.803"));
    say("Any estate tax is shared out the way Florida law says when a will is silent.", S("733.817"));

    article("What the words mean");
    say("Someone survives me only if they are still living 30 days after I die. A child conceived before I die and born afterwards counts as surviving me if they live 30 days after birth.", S("732.601"), S("732.106"));
    say("Descendants are children, grandchildren and so on, by birth or legal adoption. Per stirpes means each branch of a family shares equally, starting with the children, and the children of someone who has died divide that person's share.", S("732.608"));
    if (spouse) say("My spouse and I may sign wills that match. We haven't promised each other to keep them: either of us may change ours at any time, even after the other has died.", S("732.701"));
    if (spouse) say(`If our marriage has ended in divorce or annulment, or a case to end it is still open when I die, this will is read as if my spouse had died before me. A case that was dismissed or closed without ending the marriage doesn't count. This doesn't apply if we have married each other again.${minors.length ? ` It doesn't change Article ${raising}: my children's other parent is still their parent.` : ""}`, S("732.507(2)"), S("744.301(1)")); // words-ok: the legal term
    say("This will is governed by Florida law. If part of it can't be carried out, the rest still stands.");

    b.push(
      { is: "together", blocks: [
        { is: "text", text: `I sign this will on ____________________, ________, at ______________________________, Florida. It has ______ pages, counting this one and not the affidavit.` },
        { is: "sign", lines: [`Signature of ${full(id)}`] },
        { is: "text", text: `${full(id)} signed this will at the end, in front of us both, and said it was the will of ${full(id)}. At the request of ${full(id)}, and in front of ${full(id)} and of each other, we now sign as witnesses. We are both at least 18.`, law: [S("732.502")] },
        ...WITNESS_LINES,
      ] },
      { is: "break" },
      { is: "heading", text: "Affidavit that proves this will" },
      { is: "text", text: "STATE OF FLORIDA\nCOUNTY OF ____________________" },
      { is: "text", text: `I, ${full(id)}, declare to the officer taking my acknowledgment of this instrument, and to the subscribing witnesses, that I signed this instrument as my will.`, law: [S("732.503")] },
      { is: "sign", lines: ["Testator"] },
      { is: "text", text: "We, ______________________________ and ______________________________, have been sworn by the officer signing below, and declare to that officer on our oaths that the testator declared the instrument to be the testator's will and signed it in our presence and that we each signed the instrument as a witness in the presence of the testator and of each other." },
      { is: "sign", lines: ["Witness", "Witness"] },
      { is: "text", text: `Acknowledged and subscribed before me by means of ☐ physical presence or ☐ online notarization by the testator, ${full(id)}, who ☐ is personally known to me or ☐ has produced ____________________ as identification, and sworn to and subscribed before me by each of the following witnesses: ______________________________, who ☐ is personally known to me or ☐ has produced ____________________ as identification, by means of ☐ physical presence or ☐ online notarization; and ______________________________, who ☐ is personally known to me or ☐ has produced ____________________ as identification, by means of ☐ physical presence or ☐ online notarization. Subscribed by me in the presence of the testator and the subscribing witnesses, by the means specified herein, all on ____________________, ________.` },
      { is: "sign", lines: ["Signature of Officer", "Print, type, or stamp commissioned name and affix official seal"] },
    );
    return {
      id: `will-${id}`,
      name: `${called(id)}'s will`,
      whose: [id],
      blocks: [{ is: "heading", text: `Last Will of ${full(id)}` }, ...b],
      signing: [
        { says: `You sign at the end. ${WITNESSES}`, law: [S("732.502(1)")] },
        { says: `${NOTARY} Without that page the will still counts, but someone has to swear to it in court later, which can be hard after years.`, law: [S("732.503")] },
        { says: "Choose witnesses who get nothing from the will and aren't named in it. Florida allows others, but it invites arguments.", law: [S("732.504")] },
        { says: "Sign one original only. Keep it somewhere safe, and tell your personal representative where. Within 10 days of learning of the death, whoever holds it must give it to the clerk of the court, with any list of belongings.", law: [S("732.901(1)"), S("732.901(5)")] },
        { says: "Google, Apple and Facebook let you choose someone to reach your account. That choice beats the will, so make them match.", law: [S("740.003(1)")] },
        { says: "If you can't physically sign, someone else may write your name for you, in front of you, because you ask them to. The two witnesses must see it.", law: [S("732.502(1)(a)")] },
      ],
    };
  };

  /** Belongings, thing by thing: filled in by hand, and changed whenever they like. */
  const listFor = (id: string): Draft => ({
    id: `list-${id}`,
    name: `${called(id)}'s list of belongings`,
    whose: [id],
    blocks: [
      { is: "heading", text: "Who gets my belongings" },
      { is: "text", text: `I, ${full(id)}, leave this list as my will allows. It covers personal belongings only: not money, accounts, land or anything used in a business. It replaces any earlier list wherever the two differ.`, law: [S("732.515")] },
      { is: "text", text: "If someone listed here doesn't survive me, that item passes under my will. Cross out the lines you don't use before you sign. To change this list, sign and date a new one." },
      ...Array.from({ length: 8 }, (): Block => ({ is: "sign", lines: ["What it is, clearly enough to tell it from anything else", "Who gets it: full name"] })),
      { is: "sign", lines: signLine(id) },
    ],
    signing: [{ says: "You sign and date it. It needs no witness or notary, and you can replace it whenever you like. Keep it with your will.", law: [S("732.515")] }],
  });

  /* ---- money, if they can't manage */
  const powerFor = (id: string): Draft => {
    const spouse = s.married ? s.people.find((p) => p.id !== id)!.id : null;
    const partner = s.two ? s.people.find((p) => p.id !== id)!.id : null;
    const ill = chosen("ill");
    const agents = [...(partner ? [partner] : []), ...(ill && ill !== COMPANY ? [ill] : [])];
    /** Who takes over the checking once the successor is the one being checked. */
    const other = [facts.watch, ...(["first", "next", "health", "guardian", "guardianNext"] as const).map(chosen)].find((x) => x !== null && x !== COMPANY && !agents.includes(x) && !tooYoung(x)) ?? null;
    const b: Block[] = [];
    let n = 0;
    const say = (text: string, ...law: string[]) => { n++; b.push({ is: "item", mark: `${n}.`, text, law }); };
    const lead = agents.length ? full(agents[0]) : nobody("Who looks after your money if you can't", "ill");
    const checker = other ? full(other) : need("Who checks on whoever handles your money", undefined, { fact: "watch" });
    const successor = partner ? (agents[1] ? full(agents[1]) : nobody("Who looks after your money if your first choice can't", "ill")) : null;
    const watch = successor ?? checker;
    const watchNext = successor ? checker : null;
    b.push(
      { is: "recording", prepared: `${full(id)}, ${address(id)}` },
      { is: "heading", text: `Durable Power of Attorney of ${full(id)}` },
      { is: "text", text: "Read this first. It lets someone else use your money and property, starting the day you sign, while you are well and after you aren't. Florida doesn't allow one that waits until you're ill. Sign it only if you would trust this person with everything you have.", law: [S("709.2108")] },
      { is: "text", text: "Nobody may make you sign this. Read it alone, or with someone who gains nothing from it. You can cancel it while you still have the capacity to: sign a written cancellation, and give it to your agent and to everyone relying on this paper. A bank has five business days to act on it, and needs your address and the last four digits of your Social Security number. If your agent misuses it, that can be a crime. The Florida Abuse Hotline is 1-800-962-2873.", law: [S("709.2110"), S("709.2121"), S("825.103")] },
      { is: "heading", text: "Who acts for me" },
    );
    say(`I, ${full(id)}, of ${address(id)}, appoint ${lead}${agents.length ? `, of ${address(agents[0])},` : ""} as my agent.`, S("709.2105(1)"));
    if (successor) say(`If ${lead} dies, resigns, becomes incapacitated, isn't qualified, declines to serve, is removed by a court, or loses authority for any other reason${spouse ? ", including under paragraph 4" : ""}, I appoint ${successor}, of ${agents[1] ? address(agents[1]) : blank("Their address")}, as successor agent, with the same authority. Anyone may rely on the sworn statement of ${successor} that this has happened, unless they have notice it isn't true.`, S("709.2111(2)"), S("709.2109(1)(g)"), S("709.2119(2)"));
    say("This durable power of attorney is not terminated by subsequent incapacity of the principal except as provided in chapter 709, Florida Statutes.", S("709.2104"));
    if (spouse) say("If either of us files for divorce, annulment or legal separation, my spouse's authority ends that day.", S("709.2109(2)(b)"));
    const RECEIVES = "Naming or changing who receives them at my death needs my initials beside Yes below. In a rollover or replacement, my agent must keep the same people, as far as the new account or policy allows.";
    b.push({ is: "heading", text: "What my agent may do" });
    say("Banking. My agent has authority to conduct banking transactions as provided in section 709.2208(1), Florida Statutes.", S("709.2208(1)"));
    say("Investments. My agent has authority to conduct investment transactions as provided in section 709.2208(2), Florida Statutes.", S("709.2208(2)"));
    say("Safe-deposit box. My agent may open and enter any safe-deposit box of mine, and must list what is inside each time.", S("709.2114(1)(d)"));
    say(`Land and buildings. My agent may buy, sell, convey, mortgage, lease, insure, repair and manage any real property I own now or later, wherever it is, and sign deeds and other papers for it. This includes my homestead. If I am married then, my spouse must join in as Florida law requires.${spouse ? " My agent may also join for me in a deed or mortgage of a homestead my spouse owns." : ""}`, S("709.2201(2)(b)"), S("709.2201(5)"), S("689.111(2)"));
    say("Belongings and vehicles. My agent may buy, sell, trade, pledge, insure, store, move and repair my personal property, and sign title, registration and lien papers for vehicles, boats and mobile homes. Giving things away needs my initials beside Yes below.");
    say("Debts. My agent may borrow for my needs, sign notes, and pay, refinance or settle what I owe.");
    say(`Retirement plans. My agent may manage, invest, roll over and take money from my retirement plans and accounts, including any payment the law requires me to take. ${RECEIVES}`, S("709.2202(1)(e)"), S("709.2202(5)")); // words-ok: the legal term
    say(`Insurance and annuities. My agent may buy, keep, change, borrow against and collect insurance and annuities, and may cancel life insurance only if I can't afford it or no longer need it. ${RECEIVES}`, S("709.2202(1)(e)"));
    say("Benefits. My agent may apply for, receive and appeal decisions on Social Security, Medicare, Medicaid, veterans' and other public or private benefits, and act for me in planning for them. Social Security won't use this paper for managing payments: my agent must ask to be made my representative payee. The VA has its own process.");
    say(`Taxes. My agent may prepare and file my tax returns, sign them when federal or state law allows an agent to, get my tax records, pay what I owe, claim refunds, and represent me before the Internal Revenue Service and any state or local tax office. This covers federal tax matters: income tax (Form 1040 series), gift tax (Form 709), employment tax (Forms 940, 941 and Schedule H) and related penalties, for tax years ${year - 10} through ${year + 3}, and any other tax or year the law allows. My agent may sign IRS Forms 2848 and 8821 for me, including to supply anything missing here, and may appoint a tax professional.`, "26 CFR §601.503");
    say("Claims. My agent may bring, defend, settle or drop claims and court cases, and accept or pay money for them.");
    say("Estates and trusts. My agent may claim and receive what is due to me from an estate, trust or policy, and may ask a court to approve choices I have as a surviving husband or wife.", S("732.401(2)(a)"));
    if (trust) say(`My living trust. My agent may move property I own alone, with no form saying who gets it when I die, into ${trust.name}, dated ____________________, ________, sign what that takes, and deal with its trustee for me, even if my agent is a trustee of it or can be paid from it. What was my part stays my part. My agent may not change or cancel the trust.`, S("736.0602(5)"), S("709.2202(5)"));
    say("Businesses. My agent may run, sell or close a business I own, and use my rights in one I share. This doesn't include work only I can do myself.", S("709.2201(3)(a)"));
    say(`My household. My agent may pay for my care and support, and keep up the way of life I'm used to, for me${s.two ? `, ${spouse ? "my spouse" : full(partner!)}` : ""}, my children under 18, and anyone else I was already supporting when I signed, at about the same level. Anything more is a gift and needs my initials beside Yes below.`, S("709.2202(1)(c)"));
    say("Health bills. My agent may get the health and billing information needed to pay my bills, make claims and apply for benefits.");
    say("Online accounts. I give my agent authority over my digital assets, including the content of electronic communications I sent or received, and I consent to disclosure of all of them to my agent.", S("740.003(2)"), S("740.008"));
    say("Mail and help. My agent may collect and redirect my mail, hire and pay people to help, and sign whatever is needed to do anything this paper allows.", S("709.2201(1)"));
    b.push(
      { is: "heading", text: "Powers that count only with my initials" },
      { is: "text", text: "These can change who gets what you own. Put your initials beside Yes for the ones you mean to give, and beside No for the rest, so nobody can fill in a line later. Only initials beside Yes give a power. Initials beside No, beside both, or nowhere give none.", law: [S("709.2202(1)")] },
      { is: "choice", text: "Create a trust during my lifetime, and put my income or property into it, including a qualified income trust for Medicaid.", law: [S("709.2202(1)(a)")] },
      { is: "choice", text: "Amend, modify, revoke or terminate a trust I created, but only if the trust itself says my agent may.", law: [S("709.2202(1)(b)")] },
      { is: "choice", text: `Make gifts, up to the federal annual gift tax exclusion for each person each year${spouse ? ", and agree to split gifts with my spouse" : ""}.`, law: [S("709.2202(1)(c)"), S("709.2202(4)")] },
      ...(spouse ? [{ is: "choice", text: "Transfer any of my property to my spouse, in any amount, to help me qualify for benefits. This is very powerful.", law: [S("709.2202(1)(c)")] } satisfies Block] : []),
      ...(trust ? [{ is: "choice", text: spouse ? "Move into my living trust property I own with my spouse, or an account with a form on it, even though that ends survivorship or changes who receives it at my death. This line counts by itself, even if I mark No on the next two." : "Move into my living trust an account with a form on it, even though that changes who receives it at my death.", law: [S("709.2202(1)(d)"), S("709.2202(1)(e)")] } satisfies Block] : []),
      { is: "choice", text: "Create or change rights of survivorship.", law: [S("709.2202(1)(d)")] },
      { is: "choice", text: "Create or change a beneficiary designation, including repeating my existing choices on a new account or policy. Marked No, my agent may still move an account, but can't fill in this part.", law: [S("709.2202(1)(e)")] },
      { is: "choice", text: "Waive my right to be a beneficiary of a joint and survivor annuity, including a survivor benefit under a retirement plan.", law: [S("709.2202(1)(f)")] }, // words-ok: the legal term
      { is: "choice", text: "Disclaim property and powers of appointment.", law: [S("709.2202(1)(g)")] },
      { is: "heading", text: "Rules for my agent" },
    );
    say("My agent must act in good faith and in my interest, not act against what they know I'd want, stay within this paper, keep my money apart from their own except for what we already own together, keep records of everything they receive and spend, and try to keep to the plans I've made for who gets what I own, as far as they know them.", S("709.2114(1)"));
    say(`My agent may not buy, borrow or take my property for themselves, or sell it to their family, unless a court approves. ${spouse ? `These are allowed even when my spouse is my agent: shared household spending, being paid back under paragraph ${n + 5}, and, where I put my initials beside Yes, gifts to my spouse within the yearly limit and transfers to my spouse.` : `Being paid back under paragraph ${n + 5} is allowed${partner ? `, and so is ordinary shared household spending with ${full(partner)}` : ""}.`}`, S("709.2114(2)"));
    say(`Once a year, and within 30 days of being asked, my agent must give ${watch} a list of what came in, what went out and what I own.${watchNext ? ` If ${watch} is acting as my agent or can't do this, it goes to ${watchNext}.` : ""}${spouse ? " It never goes to my spouse while a case described in paragraph 4 is open." : ""}`, S("709.2114(6)"));
    say(`Before selling my home, my agent must give at least 14 days' written notice to the person in paragraph ${n}. A buyer doesn't have to check this.`);
    say("My agent may not vote for me in a public election, make or cancel a will or codicil for me, swear to things only I know, or act for me as a trustee or in another job a court gave me.", S("709.2201(3)"));
    say("My agent may be paid back what they spend for me. They may be paid a reasonable amount for their time only if Florida law counts them as a qualified agent.", S("709.2112"));
    say("Health care decisions aren't part of this paper. I've made that choice in my designation of health care surrogate, and that paper decides if the two ever disagree.", S("709.2109(3)(b)"));
    say("Signing this doesn't cancel any other power of attorney.", S("709.2110"));
    say("Anyone given a copy may rely on it as if it were the original, unless they have notice that it has ended. Florida law governs it, wherever it is used.", S("709.2106(5)"), S("709.2107(2)"), S("709.2119(1)"));
    b.push(
      { is: "together", blocks: [
        { is: "sign", lines: signLine(id) },
        { is: "text", text: address(id) },
        { is: "text", text: `We saw ${full(id)} sign this Durable Power of Attorney, and we sign as witnesses.`, law: [S("709.2105(2)")] },
        ...WITNESS_LINES,
      ] },
      { is: "together", blocks: [{ is: "heading", text: "Notary's certificate" }, ...notarized([id], `the Durable Power of Attorney of ${full(id)}`)] },
    );
    return {
      id: `power-${id}`,
      name: `${called(id)}'s power of attorney for money`,
      whose: [id],
      blocks: b,
      signing: [
        { says: "Mark every special power Yes or No with your initials before the witnesses sign. Then photograph every page.", law: [S("709.2202(1)")] },
        { says: `You need two witnesses and a notary. The safe way: ${WITNESSES.charAt(0).toLowerCase()}${WITNESSES.slice(1)} The notary then confirms your signature.`, law: [S("709.2105(2)")] },
        { says: "Your agent, your successor agent and their relatives shouldn't be witnesses, or in the room. The law doesn't ban it, but it protects you.", law: [] },
        { says: "Don't use online witnesses. Banks may refuse the paper, and the special powers wouldn't count.", law: [S("709.2120(4)(d)"), S("709.2202(6)")] },
        { says: "Sign at least two originals: one may have to be recorded if a home is ever sold with it.", law: [S("709.2106(5)")] },
        { says: "You can keep every original and copy yourself until help is needed. Anyone holding a copy can use it.", law: [S("709.2106(5)")] },
        { says: "If someone asks a court to rule on your capacity, your agent's power stops until the court decides. A husband, wife, parent, child or grandchild keeps it, unless the person asking also swears to reasons to stop them.", law: [S("709.2109(3)"), S("744.3203")] },
        ...(s.married ? [{ says: "If either of you files for divorce and the case is later dropped, sign a new one: this doesn't come back by itself.", law: [S("709.2109(2)(b)")] }] : []),
        { says: "For the IRS, your agent attaches Form 2848 and a signed statement that this paper is valid in Florida.", law: ["26 CFR §601.503(b)(3)"] },
        ...(ill === COMPANY ? [{ says: "We left out the company you chose. Ask it whether it serves as an agent, and on what terms.", law: [S("709.2105(1)")] }] : []),
        { says: "If you can't physically sign, the notary may sign or initial for you if you tell them to, in front of two witnesses who gain nothing from it. The notary has set words to write.", law: [S("709.2105(3)"), S("709.2202(2)")] },
      ],
    };
  };

  /* ---- health */
  const speakers = (id: string) => { const partner = s.two ? s.people.find((p) => p.id !== id)!.id : null; const h = chosen("health"); return [...(partner ? [partner] : []), ...(h ? [h] : [])]; };
  const person = (id: string | undefined, missingName: string, role: Role): [string, string][] => [
    ["Name", id ? full(id) : nobody(missingName, role)],
    ["Address", id ? address(id) : blank("Their address")],
    ["Phone", id ? phone(id) : blank("Their phone")],
  ];
  const DIVORCE = "If either of us files for divorce, annulment or legal separation,";
  /** A filing ends one spouse's part in all of these on the same day. */
  const TELL = { says: "If either of you files for divorce, tell your doctors and everyone named here in writing that day. If the case is dropped, sign new papers.", law: [S("765.104(3)")] };
  const HEALTH_SIGNING = [
    { says: WITNESSES, law: [S("765.202(1)"), S("765.302(1)")] },
    { says: "Nobody you name in it may be a witness. At least one witness must not be your husband or wife, or related to you by blood.", law: [S("765.202(2)"), S("765.302(1)")] },
    { says: "It needs no notary.", law: [S("765.202(1)"), S("765.302(1)")] },
    { says: "Give a copy to each person you name, and to your doctor.", law: [S("765.202(1)"), S("765.302(2)")] },
    ...(s.married ? [TELL] : []),
  ];
  const surrogateFor = (id: string): Draft => {
    const [first, second] = speakers(id);
    return {
      id: `health-${id}`,
      name: `${called(id)}'s health care surrogate form`,
      whose: [id],
      blocks: [
        { is: "heading", text: "Designation of Health Care Surrogate" },
        { is: "text", text: `I, ${full(id)}, designate as my health care surrogate under s. 765.202, Florida Statutes:`, law: [S("765.203")] },
        { is: "fields", rows: person(first, "Who speaks for your health", "health") },
        { is: "text", text: "If my health care surrogate is not willing, able, or reasonably available to perform his or her duties, I designate as my alternate health care surrogate:", law: [S("765.202(3)")] },
        { is: "fields", rows: person(second, first ? "Who speaks for your health if your first choice can't" : "Who speaks for your health", "health") },
        ...(s.married && first ? [{ is: "text", text: `If ${full(first)} or I file for divorce, annulment or legal separation, ${full(first)} stops being my surrogate that day and my alternate serves. This counts whether or not I initial any line below.`, law: [S("765.104(2)"), S("765.202(3)")] } satisfies Block] : []),
        { is: "heading", text: "Instructions for health care" },
        { is: "text", text: "I authorize my health care surrogate to:" },
        { is: "initial", text: "Receive any of my health information, whether oral or recorded in any form or medium, that:\n1. Is created or received by a health care provider, health care facility, health plan, public health authority, employer, life insurer, school or university, or health care clearinghouse; and\n2. Relates to my past, present, or future physical or mental health or condition; the provision of health care to me; or the past, present, or future payment for the provision of health care to me." },
        { is: "text", text: "I further authorize my health care surrogate to:" },
        { is: "initial", text: "Make all health care decisions for me, which means he or she has the authority to:\n1. Provide informed consent, refusal of consent, or withdrawal of consent to any and all of my health care, including life-prolonging procedures.\n2. Apply on my behalf for private, public, government, or veterans' benefits to defray the cost of health care.\n3. Access my health information reasonably necessary for the health care surrogate to make decisions involving my health care and to apply for benefits for me.\n4. Decide to make an anatomical gift pursuant to part V of chapter 765, Florida Statutes." },
        { is: "initial", text: "Specific instructions and restrictions: ____________________________________________________________" },
        { is: "text", text: "While I have decisionmaking capacity, my wishes are controlling and my physicians and health care providers must clearly communicate to me the treatment plan or any change to the treatment plan prior to its implementation." },
        { is: "text", text: "To the extent I am capable of understanding, my health care surrogate shall keep me reasonably informed of all decisions that he or she has made on my behalf and matters concerning me." },
        { is: "text", text: "THIS HEALTH CARE SURROGATE DESIGNATION IS NOT AFFECTED BY MY SUBSEQUENT INCAPACITY EXCEPT AS PROVIDED IN CHAPTER 765, FLORIDA STATUTES." },
        { is: "text", text: "PURSUANT TO SECTION 765.104, FLORIDA STATUTES, I UNDERSTAND THAT I MAY, AT ANY TIME WHILE I RETAIN MY CAPACITY, REVOKE OR AMEND THIS DESIGNATION BY:\n(1) SIGNING A WRITTEN AND DATED INSTRUMENT WHICH EXPRESSES MY INTENT TO AMEND OR REVOKE THIS DESIGNATION;\n(2) PHYSICALLY DESTROYING THIS DESIGNATION THROUGH MY OWN ACTION OR BY THAT OF ANOTHER PERSON IN MY PRESENCE AND UNDER MY DIRECTION;\n(3) VERBALLY EXPRESSING MY INTENTION TO AMEND OR REVOKE THIS DESIGNATION; OR\n(4) SIGNING A NEW DESIGNATION THAT IS MATERIALLY DIFFERENT FROM THIS DESIGNATION." },
        { is: "text", text: "MY HEALTH CARE SURROGATE'S AUTHORITY BECOMES EFFECTIVE WHEN MY PRIMARY PHYSICIAN DETERMINES THAT I AM UNABLE TO MAKE MY OWN HEALTH CARE DECISIONS UNLESS I INITIAL EITHER OR BOTH OF THE FOLLOWING BOXES:", law: [S("765.202(6)")] },
        { is: "text", text: "IF I INITIAL THIS BOX [        ], MY HEALTH CARE SURROGATE'S AUTHORITY TO RECEIVE MY HEALTH INFORMATION TAKES EFFECT IMMEDIATELY." },
        { is: "text", text: "IF I INITIAL THIS BOX [        ], MY HEALTH CARE SURROGATE'S AUTHORITY TO MAKE HEALTH CARE DECISIONS FOR ME TAKES EFFECT IMMEDIATELY. PURSUANT TO SECTION 765.204(3), FLORIDA STATUTES, ANY INSTRUCTIONS OR HEALTH CARE DECISIONS I MAKE, EITHER VERBALLY OR IN WRITING, WHILE I POSSESS CAPACITY SHALL SUPERSEDE ANY INSTRUCTIONS OR HEALTH CARE DECISIONS MADE BY MY SURROGATE THAT ARE IN MATERIAL CONFLICT WITH THOSE MADE BY ME." },
        { is: "together", blocks: [
          { is: "sign", lines: signLine(id) },
          { is: "fields", rows: [["Address", address(id)]] },
          { is: "heading", text: "Signatures of witnesses" },
          { is: "text", text: `We saw ${full(id)} sign this Designation of Health Care Surrogate.` },
          ...WITNESS_LINES,
          { is: "sign", lines: ["Date, first witness", "Date, second witness"] },
        ] },
      ],
      signing: [
        { says: "Before you sign, initial the first two lines. Without your initials, a hospital may say your surrogate has no power. Initial the third line only if you write something on it.", law: [S("765.203")] },
        { says: "Near the end, initial the first box if your surrogate may see your records now, and the second if they may also decide for you now. Leave both blank to wait until a doctor finds you can't decide.", law: [S("765.202(6)")] },
        { says: "Some things a surrogate can't agree to unless you write it in: sterilization, abortion, electroshock, psychosurgery, unapproved experimental treatment, admission to a mental health facility, or ending life support during pregnancy before the baby could survive.", law: [S("765.113")] },
        { says: "If you can't physically sign, someone else may write your name for you, in front of the witnesses, because you ask them to.", law: [S("765.202(1)")] },
        ...HEALTH_SIGNING,
      ],
    };
  };
  const livingWillFor = (id: string): Draft => {
    const [first, second] = speakers(id);
    return {
      id: `living-${id}`,
      name: `${called(id)}'s living will`,
      whose: [id],
      blocks: [
        { is: "heading", text: "Living Will" },
        { is: "text", text: `Declaration made this ______ day of ____________________, ________, I, ${full(id)}, willfully and voluntarily make known my desire that my dying not be artificially prolonged under the circumstances set forth below, and I do hereby declare that, if at any time I am incapacitated and`, law: [S("765.303")] },
        { is: "initial", text: "I have a terminal condition", law: [S("765.101(22)")] },
        { is: "initial", text: "or I have an end-stage condition", law: [S("765.101(4)")] },
        { is: "initial", text: "or I am in a persistent vegetative state", law: [S("765.101(15)")] },
        { is: "text", text: "and if my primary physician and another consulting physician have determined that there is no reasonable medical probability of my recovery from such condition, I direct that life-prolonging procedures be withheld or withdrawn when the application of such procedures would serve only to prolong artificially the process of dying, and that I be permitted to die naturally with only the administration of medication or the performance of any medical procedure deemed necessary to provide me with comfort care or to alleviate pain." },
        { is: "text", text: "It is my intention that this declaration be honored by my family and physician as the final expression of my legal right to refuse medical or surgical treatment and to accept the consequences for such refusal." },
        { is: "text", text: "In the event that I have been determined to be unable to provide express and informed consent regarding the withholding, withdrawal, or continuation of life-prolonging procedures, I wish to designate, as my surrogate to carry out the provisions of this declaration:" },
        { is: "fields", rows: person(first, "Who speaks for your health", "health") },
        { is: "text", text: "I understand the full import of this declaration, and I am emotionally and mentally competent to make this declaration." },
        { is: "text", text: `Additional Instructions (optional): ${second ? `If ${full(first)} is not willing, able, or reasonably available${s.married ? ", or if either of us files for divorce, annulment or legal separation" : ""}, I name ${full(second)}, ${address(second)}, ${phone(second)}, instead. ` : ""}This adds to my designation of health care surrogate and doesn't replace it.\n________________________________________________________________________________`, law: [S("765.104(1)(d)")] },
        { is: "together", blocks: [
          { is: "sign", lines: signLine(id) },
          { is: "text", text: `We saw ${full(id)} sign this Living Will.` },
          ...WITNESS_LINES,
          { is: "sign", lines: ["Phone, first witness", "Phone, second witness"] },
        ] },
      ],
      signing: [{ says: "Initial each condition you want it to cover. One left blank isn't covered, but your surrogate may still decide. If you want treatment to go on, write that in. \"Life-prolonging\" includes food and water given by tube.", law: [S("765.303"), S("765.305"), S("765.101(12)")] }, { says: "Paramedics won't follow this paper. If you want them not to restart your heart, ask your doctor about Florida's do-not-resuscitate form.", law: [S("401.45(3)")] }, { says: "If you can't physically sign, one of the witnesses signs your name, in front of you, because you ask them to.", law: [S("765.302(1)")] }, ...HEALTH_SIGNING],
    };
  };
  const releaseFor = (id: string): Draft => ({
    id: `release-${id}`,
    name: `${called(id)}'s release of health records`,
    whose: [id],
    blocks: [
      { is: "heading", text: "Permission to share my health information" },
      { is: "fields", rows: [["Name", full(id)], ["Date of birth", born(id)]] },
      { is: "text", text: "Who may share it: every doctor, hospital, clinic, nursing home, pharmacy, laboratory, health plan, insurer and other health care provider that has my information.", law: [HIPAA] },
      { is: "text", text: `Who may receive it: ${speakers(id).length ? and(speakers(id).map(full)) : nobody("Who speaks for your health", "health")}. Each may act alone.` },
      ...(trust && (chosen("first") ?? chosen("next")) !== null ? [{ is: "text", text: `${and([...new Set([chosen("first"), chosen("next")])].filter((x): x is string => x !== null).map(full))}, named to take over ${trust.name}, may also receive a doctor's written opinion on whether I can manage money, even if I mark No below. The records behind it aren't included.`, law: [HIPAA] } satisfies Block] : []),
      { is: "text", text: "What may be shared: all of my health information, past, present and future, spoken or written, including diagnoses, test results, treatment, medicines, bills and payment. The kinds listed below are shared only if my initials are beside Yes and not beside No." },
      { is: "choice", text: "Mental health records, including records of a mental health facility.", law: [S("394.4615(1)")] },
      { is: "choice", text: "Alcohol or drug (substance use disorder) treatment records.", law: [S("397.501(7)"), "42 CFR §2.31"] },
      { is: "choice", text: "HIV test results, and HIV or AIDS records.", law: [S("381.004(2)(e)")] },
      { is: "choice", text: "Records of other sexually transmitted infections." },
      { is: "choice", text: "Genetic test results.", law: [S("760.40(2)")] },
      { is: "text", text: "Notes a therapist or a drug or alcohol counselor keeps apart from my record aren't covered either way. Marking No doesn't limit what my health care surrogate may see under that paper." },
      { is: "text", text: "Why: I am asking for it myself, so the people above can help me and find out how I am." },
      { is: "text", text: "How long it lasts: until two years after I die, unless I cancel it first." },
      ...(s.married ? [{ is: "text", text: `${DIVORCE} this permission ends for my spouse that day. It goes on for anyone else named.` } satisfies Block] : []),
      { is: "text", text: "I can cancel this at any time by telling my health care provider or plan in writing. That doesn't undo what was shared before they heard from me." },
      { is: "text", text: "I don't have to sign this. My treatment, payment, enrollment in a health plan and eligibility for benefits don't depend on it." },
      { is: "text", text: "Once shared, my information could be passed on by whoever receives it, and federal privacy rules may no longer protect it. A copy is as good as the original." },
      { is: "sign", lines: signLine(id) },
    ],
    signing: [{ says: "You sign and date it. The federal rule asks for no witness or notary. It works while you're well, before a surrogate's authority starts.", law: [HIPAA] }, { says: "Mark each special kind Yes or No with your initials.", law: [] }, ...(s.married ? [{ says: "If either of you files for divorce, tell your doctors in writing. They won't know this has ended for your spouse.", law: [HIPAA] }] : [])],
  });

  /* ---- who raises the children */
  const guardianDraft = (): Draft => {
    const g = chosen("guardian");
    const g2 = chosen("guardianNext");
    const parents = s.people.map((p) => p.id);
    return {
      id: "guardian",
      name: "Who raises your children",
      whose: parents,
      blocks: [
        { is: "heading", text: "Declaration of Preneed Guardian for Minor Children" },
        { is: "text", text: `${parents.length > 1 ? `We, ${and(parents.map(full))}, the parents` : `I, ${full(parents[0])}, the last living parent`} of the children named below, make this declaration under section 744.3046, Florida Statutes.`, law: [S("744.3046(1)")] },
        ...minors.map((m): Block => ({ is: "fields", rows: [["Child's full name, as on the birth certificate", full(m.id)], ["Date of birth", born(m.id)], ["Social Security number (write it on the original before you sign, or \"none\")", "______ - ____ - ________"]] })),
        { is: "text", text: `If the last of ${parents.length > 1 ? "us" : "the parents"} living dies or becomes incapacitated while a child named here is a minor, ${parents.length > 1 ? "we name" : "I name"} as preneed guardian of the person of each child:` },
        { is: "fields", rows: person(g ?? undefined, "Who raises your children", "guardian") },
        { is: "text", text: "If that person refuses to serve, renounces the appointment, dies or becomes incapacitated, the alternate is:" },
        { is: "fields", rows: person(g2 ?? undefined, "Who raises your children if the first can't", "guardianNext") },
        { is: "text", text: `This covers who cares for the children. ${trust ? "What our trust holds for them stays with its trustee. For anything that comes to them directly, such as a share of our home, we name" : `Money left to them goes to any custodian named in a will. ${parents.length > 1 ? "We name" : "I name"}`} ${chosen("first") ? full(chosen("first")!) : nobody("Who looks after money for a child", "first")} as preneed guardian of the property of each child${chosen("next") ? `, and ${full(chosen("next")!)} as alternate` : ""}.`, law: [S("744.3046(1)")] },
        { is: "together", blocks: [
          ...parents.map((p): Block => ({ is: "sign", lines: signLine(p) })),
          { is: "text", text: `We were both present at the same time, and saw ${and(parents.map(full))} sign this Declaration of Preneed Guardian.`, law: [S("744.3046(2)")] },
          ...WITNESS_LINES,
        ] },
      ],
      signing: [
        { says: `${parents.length > 1 ? "You both sign" : "You sign"} in front of two witnesses who are there at the same time.`, law: [S("744.3046(2)")] },
        { says: "Then file it with the clerk of the circuit court in your county. It doesn't do its job until it's filed.", law: [S("744.3046(3)")] },
        { says: "The law asks for each child's Social Security number. Write it on the original by hand, file a \"Notice of Confidential Information within Court Filing\" with it, and keep the number off every copy.", law: [S("744.3046(2)"), "Fla. R. Gen. Prac. & Jud. Admin. 2.420(d)"] },
        { says: "The court has the last word. It gives your choice great weight, and asks a child who is 14 or older what they want.", law: [S("744.3046(4)"), S("744.312(3)(b)")] },
      ],
    };
  };

  /** Only someone they picked, and only while they neither share in the trust nor run it. */
  const fixer = () => {
    const r = facts.fixer === null ? undefined : relative(facts.fixer);
    const fits = r !== undefined && !tooYoung(r.id) && couldFix(r, year, [...heirs.map((h) => h.id), ...backup], [estate.plan.roles.first, estate.plan.roles.next]);
    if (!fits) return { name: need("Who can fix the trust later", undefined, { fact: "fixer" }), address: "____________________" };
    ask({ fact: "fixer", label: "Who can fix the trust later" }, true);
    return { name: full(r.id), address: address(r.id) };
  };

  /* ---- put together */
  const wills = !stops.length;
  if (homeShared && s.married) ask({ fact: "deed", label: "How you own your home" }, facts.survivorDeed !== null);
  if (s.two && children.length) ask({ fact: "blended", label: "Whether either of you has children from another relationship" }, estate.plan.blended !== null);
  if (!s.two) ask({ fact: "single", label: "Whether you're married" }, facts.single !== null);
  // Only an answer away from being written: what the wills need is asked for at the same time.
  if (!wills && stops.every((x) => x.at?.startsWith("papers/"))) for (const { id } of s.people) willFor(id);
  const first3 = estate.plan.heirs;
  // Said at once, whatever the wills still wait for: answering the rest won't get it written.
  const against = estate.plan.design === "long" || estate.plan.design === "stage" ? trustStops({ s, estate, LAWYER }) : [];
  stops.push(...against);
  if (wills && (estate.plan.design === "long" || estate.plan.design === "stage")) {
    if (!against.length) {
      trust = trustPapers({
        s, estate, full, address, county, born, called, chosen, nobody, fixer, charities: [...new Set([...heirs.map((h) => h.id), ...backup])].filter((id) => relative(id)?.relation === "charity").map(full), childrenEqually, LAWYER, WITNESSES, signLine, notarized,
        witnesses: WITNESS_LINES, children: children.map((c) => c.id), people: heirs.filter((h) => !h.charity).map((h) => h.id),
        charity: heirs.some((h) => h.charity) || backup.some((id) => relative(id)?.relation === "charity"),
        sharesOut: childrenEqually ? `to ${s.two ? "our" : "my"} children, in equal shares` : shared(heirs, first3?.firstShares, first3?.first ?? []),
        backupOut: backup.length ? shared(backup.map((id) => ({ id, charity: relative(id)?.relation === "charity" })), first3?.backupShares, backup, "if living then") : null,
        backups: backup.length,
        shares: childrenEqually ? 2 : heirs.length,
      });
      drafts.push(...trust.drafts);
      checks.push(...trust.checks);
    }
  }
  for (const { id } of s.people) {
    if (wills) drafts.push(willFor(id), listFor(id));
    drafts.push(powerFor(id), surrogateFor(id), livingWillFor(id), releaseFor(id));
  }
  const parentsAre = s.two && estate.married === true && estate.plan.blended === false;
  if (minors.length) {
    if (parentsAre) drafts.push(guardianDraft());
    else if (s.two && (estate.married === null || estate.plan.blended === null)) stops.push({ papers: "Who raises your children", why: "Both parents have to sign it, and you haven't said whether either of you has children from another relationship.", instead: "Say so with your details.", at: estate.married === null ? "people" : "papers/blended" });
    else stops.push({ papers: "Who raises your children", why: "Both parents have to sign it, and we can't tell from here who they are.", instead: LAWYER });
  }

  /* ---- what to look at */
  /** Outside Florida, or not known to be in it. */
  const elsewhere = (id: string) => { address(id); return stateIn(of(id).address) !== "FL"; };
  const settles = [...new Set([chosen("first"), chosen("next")])].filter((x): x is string => x !== null && x !== COMPANY);
  // Said once for everyone it is the same for, and after what a will can't reach.
  const settling = new Map<string, string[]>();
  for (const id of wills ? settles : []) {
    const kin = relative(id)?.relation;
    if (kin === "child" || kin === "grandchild" || kin === "parent") continue;
    const one = s.two && (kin === "sibling" || kin === "other") ? " Someone who is a relative of one of you and not the other could serve for one will and not the other." : "";
    const says = `${elsewhere(id) ? "Florida lets someone who lives in another state do this only if they are family" : "They can do this while living in Florida. After moving away, only if they are family"}: a parent, child, brother, sister, uncle, aunt, niece or nephew, someone in direct line from one of those or from your husband or wife, or the husband or wife of any of them.${one}`;
    settling.set(says, [...(settling.get(says) ?? []), called(id)]);
  }
  for (const id of minors.length ? [...new Set([chosen("guardian"), chosen("guardianNext")])].filter((x): x is string => x !== null) : []) if (relative(id)?.relation === "other" && elsewhere(id)) checks.push({ about: `${called(id)}, to raise your children`, says: "Someone who lives outside Florida can be a guardian here only if they are the child's family.", law: [S("744.309(2)")] });
  const keptBy = heirs.some((h) => h.age !== null && h.age < CUSTODY_UNDER) && chosen("first") !== COMPANY ? chosen("first") : null;
  if (wills) {
    if (minors.length && homeShared) checks.push({ about: "The home, if you both die while a child is under 18", says: "Your deed passes the home to whoever lives longer. After that, Florida sends it straight to your children and any grandchildren standing in for them, whatever the will says, while one of your children is under 18. A court would appoint someone to look after a child's share until 18. A trust you can cancel doesn't avoid this rule.", law: [S("732.4015"), S("732.401")] });
    if (s.married) checks.push({ about: "If you die while a divorce is under way", says: "These wills treat your husband or wife as gone while a case to end the marriage is open. Florida law may still give them a share, and your home, joint accounts and accounts with forms still go to them until the final decree. Ask before changing a form then: a court order may forbid it.", law: [S("732.507(2)"), S("732.201"), S("732.703(2)")] });
    if (homeShared) checks.push({ about: "The home, if you divorce", says: "A home you own as a married couple becomes half each on divorce, so these wills should be redone then.", law: [S("689.15")] });
    // What a will reaches, against what goes its own way.
    const passes = s.things.filter((t) => t.route.by !== "form" && t.sort !== "home").reduce((a, t) => a + t.value, 0);
    const byItself = s.things.filter((t) => t.route.by === "form").reduce((a, t) => a + t.value, 0);
    if (!trust) for (const h of heirs.filter((x) => !x.charity && (x.age ?? 99) < HANDED_OVER)) checks.push({
      about: `${h.name}'s share${s.two ? ", if you both died" : ""}`,
      says: `About ${estimate(h.share * passes)} would pass by ${s.two ? "these wills" : "this will"}, ${h.age! < CUSTODY_UNDER ? `to a custodian until ${h.name} is ${HANDED_OVER}` : `all at once: at ${h.age}, ${h.name} is too old for a custodian`}.${home && h.age! < CUSTODY_UNDER ? ` If a child of yours is under 18 when ${s.two ? "the last of you dies" : "you die"}, ${h.name}'s part of the home is ${h.name}'s outright, looked after by a court until 18. If not, it goes to the custodian.` : ""} If that is too young, ask about a trust.`,
      law: [S("710.102(12)"), S("710.123(1)")],
    });
    if (keptBy && !trust) checks.push({ about: "If the custodian dies too", says: `Ask ${called(keptBy)} to sign a paper naming the next custodian on the day they take over, in front of a witness who isn't that person. Otherwise a child of 14 may choose.`, law: [S("710.121")] });
    const unnamed = children.filter((c) => !heirs.some((h) => h.id === c.id));
    if (unnamed.length) checks.push({ on: "tell", about: "A child who gets nothing", says: `${and(unnamed.map((c) => called(c.id)))} ${unnamed.length > 1 ? "aren't" : "isn't"} left anything. Make sure that is what you mean.`, law: [] });
    if (!childrenEqually) checks.push({ about: "A child born later", says: "They would get the share Florida law gives them, which cuts into what you've left to others. Sign new wills if you have or adopt a child.", law: [S("732.302")] });
    const byForm = s.things.filter((t) => t.route.by === "form" && t.value > 0);
    if (byForm.length) checks.push({ about: "Accounts and policies with their own forms", says: `${estimate(byItself)} in all, ${trust ? "which go by their own forms, not by your wills" : "which the will doesn't touch"}: ${and(byForm.map((t: PlanThing) => t.called))}. Each goes to whoever its form names.${trust ? " How to fill the trust says what to write on each." : ""}${trust ? " Never write a child under 18 on a form: name the trust instead." : ` Never write a child under 18 on a form without a custodian: "[adult], as custodian for [child] under the Florida Uniform Transfers to Minors Act". That custodian may have to hand over at 18.`}`, law: [S("710.104"), S("710.123(1)(b)")] });
    for (const [says, names] of settling) checks.push({ on: "settle", about: `${and(names)}, to settle ${s.two ? "your estates" : "your estate"}`, says, law: [S("733.302"), S("733.304")] });
    if (s.elsewhere.length) checks.push({ on: "settle", about: "Property in another state", says: `${and(s.elsewhere.map((t) => t.called))}: the will covers it, but that state usually needs its own court case, and its own signing rules decide whether the power of attorney can be used to sell it.`, law: [S("709.2201(5)")] });
    if (s.things.some((t) => t.sort === "business")) checks.push({ on: "tell", about: "Your business", says: "The will passes on what you own of it. An operating or shareholder agreement may say something different, and that usually wins.", law: [] });
  }
  checks.push({ on: "settle", about: "Which special powers to give your agent", says: "Marked No, your agent can't make gifts, name new beneficiaries or create a trust. They can still spend, sell and withdraw, and that can leave less, or nothing, for the people you've chosen. Only choose someone you trust completely. If you may need Medicaid for nursing care one day, ask legal aid before marking these No.", law: [S("709.2202")] });
  if (!trust && estate.plan.design !== null && estate.plan.design !== "will") checks.push({ about: "Your trust", says: "Your plan is a living trust. These wills don't mention one, because we haven't written it: they leave things to people directly. Once you have a trust, wills that send everything to it replace these.", law: [] });

  return { state: "FL", checked: FLORIDA_CHECKED, drafts, stops, asks, checks };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (day: string) => { const [y, m, d] = day.split("-").map(Number); return `${MONTHS[(m || 1) - 1]} ${d}, ${y}`; };
