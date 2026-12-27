import { termOf, termsFor } from "./estateAdvice.ts";
import { cites } from "./rules/facts.ts";
import { placeOf, ruleOf, type PaperSays, type PaperWords } from "./rules/placing.ts";
import type { Estate } from "./estate.ts";
import { DECIDES_AT, FIRST_AT, fixer, keptPlace, LONG_AT, lockedKeeper, lineage, lockedPart, longShares, replacing, type Pen } from "./estateLongTrustFlorida.ts";
import { type Block, type Check, type Draft, type Stop } from "./estateDrafts.ts";
import { and as plain } from "./format.ts";
import type { PlanThing, Role, Situation } from "./estatePlan.ts";

/*
 * The living trust: theirs to use, change and cancel while either is living. Whoever is left keeps all of it, or one part
 * locks for them; after them each share is handed over at the ages they chose, or is held for each person's whole life
 * (those clauses are in estateLongTrustFlorida.ts). With it come wills that send what was left out to the trust, a page that proves the trust to a bank, and
 * what to do with each thing they own. Read against the 2026 Florida Statutes. No attorney has reviewed it.
 */

const S = (section: string) => `Fla. Stat. §${section}`;
/** Everything has been handed over by then at the latest, whatever happens (Florida would allow far longer). */
const LAST_YEARS = 90;

/** What the drafting of the other papers already worked out. */
export interface TrustNeeds {
  s: Situation;
  estate: Estate;
  full: (id: string) => string;
  address: (id: string) => string;
  county: () => string;
  born: (id: string) => string;
  called: (id: string) => string;
  chosen: (role: Role) => string | null;
  nobody: (label: string, role: Role) => string;
  /** Whoever can fix it later, by full name, or a blank. */
  fixer: () => { name: string; address: string };
  /** Charities that share in it or stand in as a backup, by full name. */
  charities: string[];
  children: string[];
  childrenEqually: boolean;
  /** Those it goes to who aren't charities. */
  people: string[];
  charity: boolean;
  /** "in equal shares to Sky and Kit". */
  sharesOut: string;
  backupOut: string | null;
  backups: number;
  /** How many shares there are, or could be. */
  shares: number;
  witnesses: Block[];
  signLine: (id: string) => string[];
  notarized: (ids: string[], paper: string) => Block[];
  WITNESSES: string;
  LAWYER: string;
}
const and = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : words.length === 2 ? words.join(" and ") : `${words.slice(0, -1).join(", ")}, and ${words.at(-1)}`);
const COUNT = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const ORDINAL = ["a half", "a third", "a quarter"];

/** What to do with each thing to check. */
const SETTLE = "settle" as const;
const TELL = "tell" as const;
const CHOSE = "chose" as const;

/** What the stops about it are filed under. */
export const TRUST = "Your living trust";

/** Why this trust would be the wrong one for them, or [] when it fits. */
export function trustStops({ s, estate, LAWYER }: Pick<TrustNeeds, "s" | "estate" | "LAWYER">): Stop[] {
  const out: Stop[] = [];
  const no = (why: string, instead = LAWYER, chose?: Stop["chose"]) => out.push({ papers: TRUST, why, instead, ...(chose && { chose }) });
  const terms = termsFor(s, estate, estate.plan.design ?? "stage");
  const said = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, estate).value : undefined; };
  if (s.two && (said("gift") ?? "0") !== "0") no("Your plan gives something to the family at the first death, which this trust can't do yet.", "An attorney can write one that does, from your brief.", { at: "terms/gift", label: "Look at that choice again" });
  if (s.place && placeOf(s.place, s, estate).place === "in") {
    if (s.place.sort === "business") no(`Your plan keeps ${s.place.called} going. A business needs rules of its own for who runs it, which this trust can't hold yet.`);
    else if (!s.heirs.some((h) => !h.charity)) no(`Your plan keeps ${s.place.called} in the family, and leaves everything to charity.`);
    else if (said("proceeds") !== "family" && ![...s.heirs.map((h) => h.id), ...(estate.plan.heirs?.backup ?? [])].some((id) => estate.relatives.find((r) => r.id === id)?.relation === "charity"))
      out.push({ papers: TRUST, why: `If ${s.place.called} is sold, your plan gives money to a charity, and you haven't named one.`, instead: "Name one on What matters, as someone who shares or as a backup, or change who gets the money.", at: "terms/proceeds" });
  }
  if (said("purpose") === "list") no("Your plan limits what the money may be spent on to a list you write yourselves.", "An attorney can write one that does, from your brief.", { at: "terms/purpose", label: "Look at that choice again" });
  return out;
}

export interface TrustPapers {
  name: string;
  /** What to call it on a deed, an account or a form. */
  title: string;
  drafts: Draft[];
  checks: Check[];
}

export function trustPapers(n: TrustNeeds): TrustPapers {
  const { s, estate, full, chosen, children } = n;
  const ids = s.people.map((p) => p.id);
  const two = s.two;
  const names = and(ids.map(full));
  const name = `The ${names} Living Trust`;
  const title = `${names}, as ${two ? "trustees" : "trustee"} of ${name}, dated ____________________, ________`;
  const long = estate.plan.design === "long";
  const terms = termsFor(s, estate, long ? "long" : "stage");
  const said = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, estate).value : ""; };
  /** Part of it locks when the first of them dies. */
  const locks = two && said("first") !== "all";
  const first = locks ? FIRST_AT.locked : FIRST_AT.all;
  const kept = s.place && n.people.length && placeOf(s.place, s, estate).place === "in" ? s.place : null;
  const protector = long && n.people.length > 0 && said("fix") === "protector" ? n.fixer() : null;
  const ages = said("ages").split(",").map(Number).filter((x) => x > 0);
  const last = ages.at(-1) ?? 30;
  const free = said("purpose") === "open";
  const branch = said("child") !== "others";
  const we = two ? "we" : "I";
  const We = two ? "We" : "I";
  const us = two ? "us" : "me";
  const our = two ? "our" : "my";
  const Our = two ? "Our" : "My";
  const after = two ? "after the last of us dies" : "after I die";
  const line = [chosen("first"), chosen("next")].filter((x): x is string => x !== null);

  // Where each article falls: some are left out for one person, or when it all goes to charity.
  const order = ["trust", "while", ...(two ? ["first"] : []), "after", ...(kept ? ["place"] : []), ...(n.people.length ? ["shares"] : []), "runs", ...(protector ? ["fixer"] : []), "debts", "powers", "words"];
  const at = (id: string) => order.indexOf(id) + 1;
  /** Watches whoever runs it, when they are the only one who could: the backup, who isn't in charge. */
  const watcher = line[1] ? full(line[1]) : null;

  const b: Block[] = [];
  let part = 0;
  let clause = 0;
  const article = (t: string) => { part++; clause = 0; b.push({ is: "heading", text: `Article ${part}. ${t}` }); };
  const say = (text: string, ...law: string[]) => { clause++; b.push({ is: "item", mark: `${part}.${clause}`, text, law }); };
  const item = (mark: string, text: string, ...law: string[]) => b.push({ is: "item", mark: `(${mark})`, text, law });

  const start = two ? "the first of us dies" : "I die";
  // 1,000 years is the longest Florida allows (§689.225(2)(g)). One limit for all of it, from the day the first part can't be changed.
  const pen: Pen = { say, at, two, limit: `${long ? "1,000" : LAST_YEARS} years after ${start}` };

  b.push({ is: "heading", text: name });

  /** A child whoever is left has or adopts later never cuts into the part of the one who died. */
  const onlyTheirs = two ? ` For ${locks ? "the Locked Part, and for " : ""}any part that passes under 3.${first.together} or 3.${first.divorce}, it means only the children of the one whose part it was. That goes on for what came from such a part, wherever this trust holds it later. The trustee keeps a record of how much that is.` : "";
  article("The trust");
  say(`${We}, ${names}, of ${n.county()} County, Florida, ${two ? "married to each other, " : ""}make this trust on ____________________, ________. ${We} ${two ? "are" : "am"} the ${two ? "people" : "person"} who ${two ? "make" : "makes"} it (its settlor${two ? "s" : ""}) and its first trustee${two ? "s" : ""}.`, S("736.0401"), S("736.0402"));
  say(`Its name is "${name}". Accounts and land belong to it when they are in this name: "${two ? `${names}, as trustees` : `${names}, as trustee`} of ${name}, dated" and the date above. Other things belong to it when ${we} assign them to it in writing. Any trustee who follows ${us} holds that property without a new deed or form.`);
  say(`${We} give the trustee the property listed at the end, and anything ${we} or anyone else add later, by deed, by form or by will. The trustee holds it on the terms that follow.`, S("736.0401"), S("733.808(1)"));
  say(
    children.length
      ? `${Our} children are ${and(children.map((c) => `${full(c)}, born ${n.born(c)}`))}. "${Our} children" also means any child born to ${two ? "either of us" : "me"}, or legally adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this.${onlyTheirs}`
      : `${We} have no living children. "${Our} children" means any child born to ${two ? "either of us" : "me"}, or legally adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this.${onlyTheirs}`,
    S("736.1102"),
  );

  article(two ? "While we are both living" : "While I am living");
  say(two ? "The trust is ours. The trustee must give each of us, or use for that one, whatever that one asks for from that one's own part, and whatever we both ask for from the rest. The ordinary bills of the home we share may be paid from either part. Asking for money this way needs no form or notice." : "The trust is mine. The trustee must give me, or use for me, whatever I ask for, of what it earns or what it holds.", S("736.0603(1)"), S("736.0505(2)(a)"));
  say(`If ${two ? "one of us" : "I"} can't manage money, the trustee uses it for ${two ? "that one's" : "my"} care, health, support and usual way of life${two ? ", and for the other's" : ""}, and for the care, support and schooling of ${our} children who are under 18 or still studying, without being asked.${two ? " It uses that one's own part first, then the rest." : ""} While someone can't manage money, the trustee doesn't have to pay what they ask for under 2.1.`);
  if (two) say("What each of us puts in stays that person's part. What we owned together counts as half each, and so does anything we can't trace. What comes in because one of us died, by will, form or policy, is that person's part. Money from a policy the other of us owned is the owner's part.", S("736.0602(2)(b)"));
  say(
    two
      ? "Together we may change or cancel this trust at any time. Either of us alone may take back our own part, or change what happens to it after our own death, and it counts once signed as 2.5 says. The trustee must then tell the other promptly. A trustee other than us can't be given more to do without agreeing."
      : "I may change or cancel this trust at any time. A trustee other than me can't be given more to do without agreeing.",
    S("736.0602"),
    S("736.0602(2)(c)"),
  );
  say(`The only way to change it is a paper that names this trust and is signed like a will: at the end, in front of two witnesses who sign too. Cancelling it, or taking property back, needs only a signed paper. A will doesn't change it.`, S("736.0602(3)"), S("736.0403(2)(b)"));
  say(`Someone acting for ${us} under a power of attorney may add property to this trust, but may not change or cancel it.`, S("736.0602(5)"), S("709.2202(1)(b)"));
  say(`${two ? "Each of us has" : "I have"} the right to live, for as long as ${two ? "we" : "I"} live and the trust holds it, and without paying rent, in any home of the trust that is ${our} permanent home. That right is ${two ? "each of ours" : "mine"} as an owner, so that Florida's homestead protection and tax exemption go on.`, S("196.031(1)"), S("196.041(2)"));

  if (two) {
    article("When the first of us dies");
    if (locks) lockedPart(pen, kept?.label ?? null);
    else {
    say(`Everything in the trust stays there for whoever is left. The part of the one who died, after what Article ${at("debts")} takes, becomes the survivor's own, as if it had been given outright and put back in by them.`);
    say("From then on whoever is left may use, change or cancel all of the trust alone. Nothing in it is locked for anyone else, and they owe nobody an explanation. Article 2 goes on for them, read as if they had made the whole trust alone.", S("736.0603(1)"), S("736.0602(3)"));
    }
    say(`If we die within 30 days of each other, or nobody can tell who died first, each of us is treated as the last to die for that one's own part, and it passes under Article ${at("after")}. Until those 30 days have passed, ${locks ? `the other's part may be used only to pay whoever is left what they need for health, maintenance and support, and to pay the funeral and what Article ${at("debts")} allows for the one who died. Nobody may take it out for anything else, give it away or change who gets it. This doesn't hold back the income in 3.2.` : "whoever is left may use the other's part for care, bills and the funeral, but may not take it out for anything else, give it away or change who gets it."}`, S("732.601"));
    say(`If our marriage has ended in divorce or annulment, or a case to end it is still open when one of us dies, that person's part is read as if the other had died before them, and passes under Article ${at("after")}. For that part the other is read that way in every Article, so they aren't its trustee, and the next person in ${at("runs")}.2 is. The other's part stays theirs. From the day such a case is filed until it is dropped or each of us has our own part back, only ordinary bills may be paid without both our signatures or a court order. An agent or guardian who isn't the other of us may sign for one who can't manage. Each of us may still change alone who gets our own part after our death. A case that was dismissed or closed without ending the marriage doesn't count. This doesn't apply if we have married each other again.`, S("736.1105(2)")); // words-ok: the legal term
  }

  article(two ? "After us both" : "After me");
  say(`${After(after)}, ${n.people.length ? `the trust is divided at once: what is left goes ${n.sharesOut}, each share held${long ? "" : " or handed over"} under Article ${at("shares")}.${kept ? ` Before that, ${kept.called} and any money to keep it are set apart under Article ${at("place")}.` : ""}` : `the trustee gives what is left ${n.sharesOut}, outright.`}`.replace("goes divided into", "is divided into").replace("what is left divided into", "what is left, divided into").replace(/\.{2,}/g, "."));
  if (n.people.length) say(`If ${n.childrenEqually ? "a child of ours" : n.people.length > 1 ? "one of these people" : full(n.people[0])} isn't living then, that share goes ${branch ? "to their descendants then living, per stirpes. If there are none, it is" : "to nobody in their place, and their own children take nothing in their place. It is"}${n.shares > 1 ? " added to the other shares in proportion" : " given under the rest of this Article"}.`.replace("a child of ours", two ? "a child of ours" : "a child of mine"), S("736.1106"), S("736.1103"));
  if (n.backupOut) say(`If nobody above can take it, ${n.backupOut.startsWith("divided") ? "it is" : "it goes"} ${n.backupOut.replace(/\.$/, "")}.${n.backups > 1 ? " The share of anyone who isn't living is added to the others in proportion." : ""}`);
  if (n.charity) say("If a gift to charity can't be made to the one we named, the trustee gives it to a charity whose work is as close to it as possible.".replace("we named", two ? "we named" : "I named"));
  say(`If a home can't be left as this trust says, it goes as the law requires, and the rest of the trust still stands.`, S("736.1109(1)"));
  say(two ? `Anything still not given to anyone goes half to the people who would inherit under Florida law from each of us, if each of us had died right then without a will and without a spouse. ${locks ? `The Locked Part, and any part that passes under 3.${first.together} or 3.${first.divorce},` : `A part that passes under 3.${first.together} or 3.${first.divorce}`} goes only to the relatives of the one whose part it was.` : "Anything still not given to anyone goes to the people who would inherit from me under Florida law, if I had died right then without a will.", S("736.1106(4)"), S("732.103"));
  if (!n.childrenEqually) say(`If a child is born to ${two ? "either of us" : "me"}, or adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this, ${we} haven't left that child out on purpose. They take, once, here and not by a will as well, the share Florida law gives a child of someone who dies with no will and no spouse, counting all ${our} children. The other shares are cut in proportion.${two ? ` For ${locks ? "the Locked Part, and " : ""}any part that passes under 3.${first.together} or 3.${first.divorce}, this covers only a child of the one whose part it was.` : ""}${n.people.length ? "" : " If they are under 25, the trustee keeps it, pays what they need for health, education, maintenance and support, and hands over the rest at 25, or to their estate if they die first."}`, S("732.302"), S("732.103"));

  if (kept) {
    article(`Keeping ${kept.called}`);
    keptPlace(pen, { thing: kept, years: Number(said("keepFor")) || 0, sell: said("sell"), proceeds: said("proceeds"), charities: said("proceeds") === "family" ? [] : n.charities, many: n.shares > 1, handed: !long ? "ages" : said("end") === "stop" ? "closed" : "held" });
  }

  if (n.people.length) {
    if (long) {
      article("Each person's trust");
      const pay = said("pay");
      longShares(pen, { pay: pay === "none" ? null : Number(pay) || null, extra: said("extra"), purpose: said("purpose"), invest: said("invest"), end: said("end"), charity: n.charity });
    } else {
    article("Shares, and when they are handed over");
    say(`${n.charity ? `A charity's share, and the share of anyone who has reached ${last},` : `The share of anyone who has reached ${last}`} is handed over at once. Any other share is held as a trust of its own, for that one person, until it has all been handed over.`);
    say(
      free
        ? "Until then the trustee may pay them, or pay for them, as much as the trustee thinks best, from what it earns or what it holds. They don't have to say why."
        : "Until then the trustee pays them, or pays for them, what they need for health, education, maintenance and support, from what it earns or what it holds. What isn't paid out is added to the share.",
      S("736.0504"), S("736.0814"),
    );
    say(
      ages.length === 1
        ? `From ${ages[0]} they may take all of it.`
        : `From ${ages[0]} they may take up to ${ORDINAL[ages.length - 2] ?? "a part"} of the share${ages.slice(1, -1).map((a, i) => `, from ${a} up to ${ORDINAL[ages.length - 3 - i] ?? "a part"} of the rest`).join("")}, and from ${last} everything. Each part is measured on the first day they may take it, and the same goes for someone already past that age when the share begins. What they leave in stays theirs to take.`,
      S("736.0505(2)(a)"),
    );
    say(`If they die before it has all been handed over, what is left, including what they could have taken, goes to ${lineage(pen)}. Each share is held or handed over under this Article.`, S("736.1103"), S("736.1106"));
    say("Every share is held subject to a spendthrift trust. The person it is for can't sell it, promise it or give it away before they have it, and nobody they owe can take it before then, as far as the law allows.", S("736.0502"), S("736.0503"));
    say(`For someone under 18, or who can't manage money, the trustee may pay for things directly, or pay a parent, a guardian, or whoever looks after them. If a share is worth less than $50,000, the trustee may close it: by handing it to them if they are 21 or older and can manage money, or for anyone under 21 by handing it to a custodian the trustee chooses, under the Florida Uniform Transfers to Minors Act, until they are 25. If the law doesn't allow that, it is the latest age it does allow.`, S("736.0816"), S("736.0414(1)"), S("710.106"), S("710.123(1)"));
    say(`If this paragraph and the rest of this Article disagree, this one counts, except for ${at("shares")}.8. It applies while someone can't manage money, or gets, has applied for, or in the trustee's judgment will soon need Supplemental Security Income, Medicaid for a disability or long-term care, or another public disability benefit limited by what they own. Student aid and help paying for ordinary health insurance don't count. The trustee keeps their share and they can't take it. If they get, have applied for or will soon need such a benefit, ${at("shares")}.2 doesn't apply, whether or not they can manage money: the trustee may, but never has to, pay for things that add to the benefit and don't replace it. If they are the trustee, the next person named to run the trust decides.`, "SSA POMS SI 01120.200", S("736.0504"));
    say(`Whatever has happened, anything still held ${pen.limit} is handed over then to the person it is held for. ${After(after)}, the trustee and all the qualified beneficiaries may together change this trust under section 736.0412, Florida Statutes, without a court.`, S("689.225(2)"), S("736.0412(4)(b)"));
    }
  }

  article("Who runs it");
  if (two) say(`Except as 3.${first.divorce} says, while we both serve either of us may act alone, except that selling, mortgaging or giving away a home or land takes us both. If one of us dies, resigns or can't manage, the other goes on alone${locks ? ", for the Locked Part too" : ""}.`, S("736.0703"));
  say(`When ${two ? "neither of us serves" : "I no longer serve"}, ${line.length ? full(line[0]) : n.nobody("Who settles your estate", "first")} is the trustee.${line.slice(1).map((x, i) => ` If ${full(line[i])} can't, won't or stops, it is ${full(x)}.`).join("")} If nobody named can serve, most of the adults the trust is then for choose a bank or trust company, or a lawyer or accountant who isn't related to them and doesn't work for them. Each share chooses for itself.${long ? " Whoever they choose must be independent." : ""} A parent or guardian chooses for someone under 18, and an agent or guardian for someone who can't manage. A trustee may also name the next one, in a signed paper, if nobody named here can serve.`, S("736.0704(3)"));
  say(`Someone can't manage money when two doctors who have examined them say so in writing, or a court does. That ends when two doctors who have examined them say so in writing or, if a court decided it, when a court does. ${two ? "Each of us signs" : "I sign"} a separate release, so that ${our} doctors can give that opinion to whoever would take over.`, "45 CFR §164.508(c)");
  say("A trustee may resign with 30 days' written notice to those the trust is then for and to any other trustee.", S("736.0705"));
  if (long && n.people.length) replacing(pen, said("replace"), locks, protector !== null);
  else say(`${After(after)}, most of the adults the trust is then for may replace a trustee with a bank or trust company, or with a lawyer or accountant who isn't related to them and doesn't work for them. ${locks ? lockedKeeper(false) : `Until then only ${two ? "we" : "I"} may.`}`, S("736.0704"), S("736.0706"));
  say("No trustee has to post a bond. A trustee is paid back what they spend, and one who isn't also one of us may be paid a reasonable amount for their time.".replace("one of us", two ? "one of us" : "me"), S("736.0702"), S("736.0708(1)"));
  say(`While ${two ? "either of us" : "I"} can manage and may change the trust, the trustee answers only to ${us}${locks ? ", except about the Locked Part. Once the first of us dies, the trustee tells those who would take the Locked Part next that it exists, within 60 days, and gives them an account of it every year" : ""}. ${After(after)}, the trustee tells everyone it is for that it exists, who runs it and what they may ask for, within 60 days, and gives each of them an account every year.${watcher ? ` While ${two ? "neither of us can" : "I can't"} manage, the trustee gives ${watcher} an account every year. ${watcher} also receives the accounts and notices of anyone under 18 or who can't manage, and represents and binds them under section 736.0306, Florida Statutes. If ${watcher} is the trustee, an adult child of ${two ? "ours" : "mine"} who isn't a trustee does.` : ""}`, S("736.0603(1)"), S("736.0813(1)"), S("736.0306"));
  say(`A trustee who is also someone it is for may pay themselves only what they need for health, education, maintenance and support, and may not use it to meet a duty of their own to support someone. This doesn't limit ${two ? "either of us" : "me"}${locks ? " over our own part" : ""}${n.people.length && (!long || said("extra") === "alone") ? `, or what someone may take under ${at("shares")}.3` : ""}.${locks ? " It does limit whoever is left over the Locked Part, which can pay them only what Article 3 says." : ""}`, S("736.0814"));
  say("A new trustee isn't answerable for what an earlier one did, unless they know of a breach and do nothing about it.", S("736.0812"));

  if (protector) {
    article("Someone who can put it right");
    fixer(pen, { ...protector, locks, replaces: said("replace") !== "court" });
  }

  article("Debts and taxes");
  say(`${two ? "When either of us dies" : "When I die"}, the trustee files a notice of trust with the court, and pays what the personal representative says in writing is needed for ${two ? "that person's" : "my"} debts, taxes and costs, if ${two ? "their" : "my"} estate can't.${two ? " It comes from that person's own part." : ""} A home protected by Florida's constitution isn't used for this. The trustee may hold back what these may need before handing over a share.`, S("736.05055"), S("736.05053"), S("736.1109(2)"));
  say("Money from life insurance and retirement accounts isn't used for those debts either.", S("733.808(4)"));

  article("What the trustee may do");
  say("The trustee has every power Florida law gives, and these as well, without asking a court:", S("736.0815"), S("736.0816"));
  item("a", "to buy, sell, mortgage, lease, repair or keep any property, including land and a home, wherever it is;", S("736.0816(2)"));
  item("b", "to keep a home or a business for as long as it makes sense, even if that means not spreading the money around;", S("736.0816"));
  item("c", "to open, move and close accounts, borrow, invest, and hire and pay people to help;", S("736.0816"));
  item("d", `to divide or hand over the trust in money, in things, or in both, at their value that day, and to manage shares together;${long || locks ? " to keep trusts apart, or divide one, when they are taxed differently, on the same terms;" : ""}`, S("736.0816"), ...(long || locks ? [S("736.0417")] : []));
  item("e", "to claim life insurance and retirement accounts, and choose how they are paid;", S("733.808(1)"));
  item("f", "to see and manage online accounts that belong to the trust, including the content of electronic communications;", S("740.003"));
  item("g", "to name someone to act where the trust owns property and the trustee can't.");
  say("Anyone who deals with a trustee may rely on a signed certification of trust, and doesn't have to see this paper.", S("736.1017"));

  article("What the words mean");
  say("Descendants are children, grandchildren and so on, by birth or by legal adoption before 18. A child conceived before a death and born afterwards counts as living then if they live 30 days. Per stirpes means each branch of a family shares equally, starting with the children, and the children of someone who has died divide that person's share.", S("736.1102"), S("736.1103"), S("732.106"));
  say("To take something because someone died, a person must still be living 30 days after that death.", S("732.601"));
  if (long && n.people.length) say(`An independent trustee is one who isn't the person the trust is for, wouldn't get something if that person got less, and has no duty of their own to support that person. Someone who could take only what Article ${at("after")} calls "anything still not given to anyone" can still be independent. A company that the person the trust is for owns a large part of or helps run, and anyone who works for it or for that person, can't be.`, "26 U.S.C. §672(c)");
  const directs = [...(protector ? ["the protector"] : []), ...(long && n.people.length > 0 && said("invest") !== "trustee" ? [`whoever decides investments under ${at("shares")}.${LONG_AT.invest}`] : [])];
  if (directs.length) say(`Sections 736.1401 to 736.1416, Florida Statutes, apply to ${and(directs)}, except where this trust says otherwise. They don't apply to anyone else this trust lets decide something, such as replacing a trustee, telling the trustee to sell or collect something, or saying in a will who gets what is left.`, S("736.1403"), S("736.1405(2)"));
  say(`Florida law governs this trust, and it is run from Florida until a trustee${protector ? " or the protector" : ""} moves it. If part of it can't be carried out, the rest still stands.`, S("736.0107"), S("736.0108"));

  /** What goes to whoever is left without passing through the trust, and so is never locked. */
  const skips = s.things.filter((t) => t.value > 0 && ((t.owners.length > 1 && placeOf(t, s, estate).place !== "in") || t.sort === "retirement"));
  /** Everyone who gets a trust or a share: "Sky and Kit". */
  const who = plain(s.heirs.filter((h) => !h.charity).map((h) => h.name));
  const trust: Draft = {
    id: "trust",
    name: "Your living trust",
    whose: ids,
    foot: name,
    says: [
      ...(locks
        ? [
          { text: `When the first of you dies, that one's part of the trust is locked: it supports whoever is left, who can't change who gets it next.${skips.length ? ` ${After(plain(skips.map((t) => t.called)))} ${skips.length > 1 ? "aren't" : "isn't"} locked, and ${skips.length > 1 ? "go" : "goes"} straight to whoever is left.` : ""}`, mark: "3.1" },
          { text: "It pays them all it earns, and more for health and living costs once their own money runs short.", mark: "3.2" },
          { text: "Whoever is left runs the locked part, with limits on what they can pay themselves.", mark: `${at("runs")}.1` },
        ]
        : [{ text: two ? "Whoever is left has all of it, and can change it." : "It's yours to use, change or cancel.", mark: two ? "3.2" : "2.1" }]),
      { text: `${two ? "After you have both died" : "After you die"}, it goes ${n.people.length || n.charity ? `to ${plain(s.heirs.map((h) => h.name))}` : "to whoever you chose"}.`, mark: `${at("after")}.1` },
      ...(kept ? [{ text: `${After(kept.called)} is kept for the family.`, mark: `${at("place")}.1` }, { text: `It ${said("sell") === "any" && n.shares > 1 ? "can be sold if anyone wants to" : said("sell") !== "unused" ? "is sold only if they all agree" : "is sold if they all agree, or nobody uses it for three years"}.`.replace("they all agree", n.shares > 1 ? "they all agree" : "they choose to"), mark: `${at("place")}.4` }] : []),
      ...(n.people.length && long ? [
        { text: `${who} ${n.people.length > 1 ? "each get their own trust" : "gets a trust"}, for life.`, mark: `${at("shares")}.1` },
        { text: said("pay") === "none" ? "Their trusts pay nothing regular." : `From 18, each trust pays them ${said("pay")}% of what it's worth each year.`, mark: `${at("shares")}.${LONG_AT.pay}` },
        { text: said("extra") === "alone" ? `From ${DECIDES_AT} they can take more whenever they like.` : said("extra") === "own" ? `From ${DECIDES_AT} they decide on more, for health, school, a home and living costs.` : "For more, they ask, and someone independent decides.", mark: `${at("shares")}.${LONG_AT.extra}` },
        { text: said("invest") === "them" ? "From 30 they decide how it's invested." : said("invest") === "adviser" ? "An adviser they can change invests it." : "Whoever runs it invests it.", mark: `${at("shares")}.${LONG_AT.invest}` },
        { text: said("end") === "choose" ? "They say in their will who gets what is left." : said("end") === "stop" ? "When they die, it's shared out and closed." : "When they die, it carries on for their children.", mark: `${at("shares")}.${LONG_AT.end}` },
        { text: said("replace") === "them" ? `${who} can replace whoever runs their trust.` : said("replace") === "protector" ? "Only whoever can fix it can replace whoever runs it." : "Only a court can replace whoever runs it.", mark: `${at("runs")}.${two ? 5 : 4}` },
      ] : []),
      ...(protector && estate.plan.facts.fixer ? [{ text: `${n.called(estate.plan.facts.fixer)} can correct the wording${said("replace") === "court" ? "" : ", replace whoever runs the trust"} and move it to another state, but not change who gets what.`, mark: `${at("fixer")}.2` }] : []),
      ...(n.people.length && !long ? [{ text: ages.length === 1 ? `Theirs to take at ${ages[0]}.` : `Theirs to take in parts, at ${plain(ages.map(String))}.`, mark: `${at("shares")}.3` }, { text: free ? "Before that, the trustee may pay them for anything." : "Before that, it pays for health, school and living costs.", mark: `${at("shares")}.2` }] : []),
      ...(line[0] ? [{ text: `${n.called(line[0])} runs the trust ${two ? "when neither of you can" : "when you can't"}${line[1] ? `, then ${n.called(line[1])}` : ""}.`, mark: `${at("runs")}.${two ? 2 : 1}` }] : []),
      ...(line[1] ? [{ text: `${n.called(line[1])} is shown the accounts every year while ${n.called(line[0])} runs it for you.`, mark: `${at("runs")}.${two ? 7 : 6}` }] : []),
    ].sort((x, y) => Number(x.mark.split(".")[0]) - Number(y.mark.split(".")[0]) || Number(x.mark.split(".")[1]) - Number(y.mark.split(".")[1])),
    gist: [locks && "When the first of you dies, one part is locked.", n.people.length > 0 && `${two ? "After you have both died" : "After you die"}, ${who} ${n.people.length > 1 ? "each get" : "gets"} ${long ? "a trust for life" : `${n.people.length > 1 ? "their" : "a"} share at the ages you chose`}.`].filter(Boolean).join(" "),
    blocks: [
      ...b,
      { is: "together", blocks: [
        { is: "text", text: `${We} sign this trust as the ${two ? "people" : "person"} who ${two ? "make" : "makes"} it and as its trustee${two ? "s" : ""}. It has ______ pages, counting this one, the notary's page and the list of property.` },
        ...ids.map((id): Block => ({ is: "sign", lines: n.signLine(id) })),
        { is: "text", text: `${names} signed this trust at the end, in front of us both. In front of ${two ? "both of them" : "them"} and of each other, we now sign as witnesses. We are both at least 18.`, law: [S("736.0403(2)(b)"), S("732.502")] },
        ...n.witnesses,
      ] },
      { is: "break" },
      { is: "heading", text: "Notary's certificate" },
      ...n.notarized(ids, name),
      { is: "break" },
      { is: "heading", text: "What we put in on the day we sign".replace("we put", two ? "we put" : "I put").replace("we sign", two ? "we sign" : "I sign") },
      { is: "text", text: `Ten dollars, and what is written below. An account, a home or land isn't in the trust until its own form or deed says so, whether or not it is listed here.`, law: [S("736.0401")] },
      ...Array.from({ length: 8 }, (): Block => ({ is: "sign", lines: ["What it is", "Whose it was"] })),
      ...ids.map((id): Block => ({ is: "sign", lines: n.signLine(id) })),
    ],
    signing: [
      { says: `${two ? "You both sign" : "You sign"} at the end, before the wills. ${n.WITNESSES} Florida asks for the same care as a will, or what it says about after a death doesn't count.`, law: [S("736.0403(2)(b)"), S("732.502")] },
      { says: "The notary's page isn't needed for the trust to count. It is needed if the paper is ever recorded for a home or land, and banks like to see it.", law: [S("695.03")] },
      { says: "Choose witnesses who get nothing from it and aren't named in it.", law: [S("732.504")] },
      { says: `The trust's date is the day ${two ? "the second of you signs" : "you sign"}. Write it in every blank, here, in ${two ? "both wills" : "your will"} and on every form, before you sign the ${two ? "wills" : "will"}.`, law: [S("732.513(1)")] },
      { says: "Then move things in. Until you do, the trust controls almost nothing.", law: [] },
    ],
  };

  /* ---- the page a bank asks for */
  const certificate: Draft = {
    id: "certificate",
    name: "Certification of trust",
    foot: `Certification of trust, ${name}`,
    whose: ids,
    blocks: [
      { is: "heading", text: "Certification of Trust" },
      { is: "text", text: `${two ? "We are the trustees" : "I am the trustee"} of ${name}. Under section 736.1017, Florida Statutes, ${we} certify:`, law: [S("736.1017(1)")] },
      { is: "item", mark: "1.", text: `The trust exists. It was signed on ____________________, ________.`, law: [S("736.1017(1)(a)")] },
      { is: "item", mark: "2.", text: `It was made by ${names}.`, law: [S("736.1017(1)(b)")] },
      { is: "item", mark: "3.", text: `The trustee${two ? "s now serving are" : " now serving is"} ${and(ids.map((id) => `${full(id)}, of ${n.address(id)}`))}.`, law: [S("736.1017(1)(c)")] },
      { is: "item", mark: "4.", text: "The trustee may open, move and close accounts, buy, sell, mortgage and lease property, borrow, invest, and do everything else Florida law allows a trustee to do.", law: [S("736.1017(1)(d)"), S("736.0815")] },
      { is: "item", mark: "5.", text: long && n.people.length && (protector || said("invest") !== "trustee") ? `No power of direction is in force while ${!two ? "I am" : locks ? "both of us are" : "either of us is"} living. The trust gives some for later${protector ? `, to ${protector.name} as protector` : ""}${said("invest") === "them" ? `${protector ? " and" : ","} to each person over how their own trust is invested` : said("invest") === "adviser" ? `${protector ? " and" : ","} to an adviser over how each trust is invested` : ""}. None of them has been used for anything this certification is for.` : "The trust contains no powers of direction.", law: [S("736.1017(1)(e)")] },
      { is: "item", mark: "6.", text: two ? "The trust can be cancelled. We may do it together, and each of us may do it alone for our own part." : "The trust can be cancelled. I may do it.", law: [S("736.1017(1)(f)")] },
      { is: "item", mark: "7.", text: two ? "Either trustee may sign alone, except that selling, mortgaging or giving away a home or land takes both." : "The trustee signs alone.", law: [S("736.1017(1)(g)")] },
      { is: "item", mark: "8.", text: `Title is taken as: "${title}".`, law: [S("736.1017(1)(h)")] },
      { is: "item", mark: "9.", text: "The trust has not been revoked, modified, or amended in any manner that would cause what is certified here to be incorrect.", law: [S("736.1017(3)")] },
      { is: "together", blocks: [...ids.map((id): Block => ({ is: "sign", lines: n.signLine(id) })), { is: "heading", text: "Notary's certificate" }, ...n.notarized(ids, `Certification of Trust of ${name}`)] },
    ],
    signing: [
      { says: "Sign a few originals. Give one to a bank instead of the trust itself, so it never sees who gets what.", law: [S("736.1017(4)"), S("736.1017(6)")] },
      { says: "It is only true on the day you sign it. If the trust or its trustees change, sign a new one.", law: [S("736.1017(3)")] },
    ],
  };

  /* ---- what to do with each thing */
  const joint = (t: PlanThing) => t.owners.length > 1;
  const TO = `${two ? "The trustees" : "The trustee"} then serving of ${name}, dated ____________________, ________`;
  const LOWER = TO.replace(/^The/, "the");
  const words: PaperWords = { to: TO, lower: LOWER, title, couple: `${names}, a married couple, as tenants by the entirety`, full, people: n.people.length > 0, charity: n.charity };
  const moves = s.things.filter((t) => t.value > 0 && t.sort !== "lump").map((t) => {
    const o = placeOf(t, s, estate);
    return { t, at: o.place, ...(o.paper?.(words) ?? { do: o.why }), law: cites(ruleOf(t, s).rests) } satisfies PaperSays & Record<string, unknown>;
  });
  const now = moves.filter((m) => m.at === "in").length;
  const byForm = moves.filter((m) => m.at === "form").length;
  const stays = moves.length - now - byForm;
  const things = (k: number) => (k === 1 ? "One thing" : `${COUNT[k] ?? k} things`);
  /** The whole of it first: a guide to filling a trust that moves little in looks wrong until it says so. */
  const sum = [now === 0 ? "Nothing you own moves in now." : `${things(now)} ${now === 1 ? "moves" : "move"} in${moves.some((m) => m.at === "in" && m.do.startsWith("Ask")) ? ", if the attorney agrees" : " now"}.`, ...(byForm ? [`${things(byForm)} ${byForm === 1 ? "needs" : "need"} a new form, or a word with the bank.`] : []), ...(stays ? [`${things(stays)} ${stays === 1 ? "stays" : "stay"} as ${stays === 1 ? "it is" : "they are"}.`] : [])].join(" ");
  const told = new Map<string, string>();
  const guide: Draft = {
    id: "fill",
    name: "How to fill the trust",
    foot: `How to fill ${name}`,
    whose: ids,
    blocks: [
      { is: "heading", text: "How to fill the trust" },
      { is: "text", text: `${sum} A trust controls only what is in it, or what is sent to it. Every blank below is the same: the day the trust was signed.` },
      ...moves.flatMap((m): Block[] => {
        // The same reasons twice are read once: the second time it says whose they are.
        const before = m.note && told.get(m.note);
        if (m.note && !before) told.set(m.note, m.t.called);
        return [{ is: "heading", text: m.t.label }, ...(m.first ? [{ is: "act", text: m.first }, { is: "text", text: `If it's the trust: ${m.do.charAt(0).toLowerCase()}${m.do.slice(1)}` }] satisfies Block[] : [{ is: "act", text: m.do } satisfies Block]), ...(m.words ? [{ is: "words", text: m.words, as: m.as ?? "The new owner, written exactly" } satisfies Block] : []), ...(m.note ? [{ is: "text", text: before ? `For the same reasons as ${before}.` : m.note, law: m.law } satisfies Block] : [])];
      }),
      { is: "heading", text: "What needs no form" },
      { is: "text", text: "Your belongings go by your will, so that your signed list of who gets what still counts. Cars you drive are usually simpler left out too. If you leave out the account you pay bills from, put a pay-on-death form on it, or it goes through court.", law: [S("732.515")] },
      { is: "heading", text: "When you buy something new" },
      { is: "text", text: "Ask whether it needs a form that names the trust. Anything left in one name with no form on it goes through court, then to the trust." },
    ],
    signing: [{ says: "There's nothing to sign here. Mark each one done on Make it real once you've seen the proof.", law: [] }],
  };

  const marriedJoint = s.things.filter((t) => joint(t) && s.married && (t.sort === "investments" || t.sort === "cash") && t.value > 0 && placeOf(t, s, estate).place !== "in");
  const movedIn = s.things.filter((t) => joint(t) && s.married && (t.sort === "investments" || t.sort === "cash") && t.value > 0 && placeOf(t, s, estate).place === "in");
  /** What the paper settles and nobody was asked. */
  const decides = long && (said("extra") === "own" || said("extra") === "alone");
  const chose: Omit<Check, "law">[] = [
    ...(locks ? [{ about: "Their own money first", says: "Whoever is left is expected to use their own money before the locked part pays more than what it earns." }] : []),
    ...(two ? [{ about: "A child who comes later", says: "A child either of you has or adopts later, without the other, shares only in that one's part." }] : []),
    ...(long && n.people.length ? [
      { about: said("pay") === "none" ? "Before they are old enough" : "The regular payment, before 18 and with a home", says: `${said("pay") === "none" ? "" : "The regular payment leaves out the value of a home they live in, and before 18 it is used for a child or kept. "}${decides ? `Before ${DECIDES_AT} nobody decides their own payments.` : ""}`.trim() },
      { about: "A trust that gets small", says: "Whoever runs it may close a trust worth less than $50,000 and hand it over, from 21." },
      { about: "Someone who dies with no children", says: "What is left in their trust goes to the nearest branch of the family." },
    ].filter((x) => x.says) : []),
    ...(kept ? [{ about: `How ${kept.called} is kept`, says: `It may be rented out, and may be sold if its bills go unpaid for a year.${Number(said("keepFor")) ? " At most half of what there is to divide is set aside for it." : ""}` }] : []),
  ];
  const checks: Check[] = [
    ...(long && n.people.length ? [
      { on: SETTLE, about: "This is the hardest of these papers to get right", says: "It could run for generations, and a mistake may not show for decades. Have an attorney who writes long trusts read every line of it, and ask them to compare it with their own.", law: [S("689.225(2)(g)")] },
      { on: SETTLE, about: "Changing it later without a court", says: "Florida lets whoever runs a trust and everyone who shares in it agree to change or end it, whatever the paper says. Ask the attorney whether that could undo what you've chosen, and what would prevent it.", law: [S("736.0412")] },
    ] : []),
    ...chose.map((c) => ({ on: CHOSE, ...c, law: [] })),
    ...(locks ? [
      { on: SETTLE, about: "What the locked part is, and what misses it", says: `When the first of you dies, that one's part of the trust is locked: it supports whoever is left, who can't give it away or change who gets it next. ${skips.length ? `${After(and(skips.map((t) => t.called)))} ${skips.length > 1 ? "go" : "goes"} straight to whoever is left, with nothing locked. ` : ""}${s.things.some((t) => t.sort === "policy") ? "If one of you owns a policy on the other's life, what it pays isn't locked: check who the owner is. " : ""}Ask the attorney whether that is enough to do what you want.`, law: [S("736.0602(2)(b)")] },
      { about: "What the law gives a husband or wife anyway", says: "Whoever is left can claim enough to bring what they get up to 30% of nearly everything. The locked part is written so that 80% of it counts toward that. Signing the claim away takes an agreement of its own.", law: [S("732.2075"), S("732.2065"), S("732.2095(2)(d)"), S("732.702")] },
      { about: "A tax return after the first death", says: "Whoever settles the estate can choose, on a federal estate tax return, to have the locked part treated as going to whoever is left. It can matter for tax values and for what the second of you can leave free of tax. It is usually optional for an estate your size and has a deadline, so ask a tax advisor within a few months.", law: ["26 U.S.C. §2056(b)(7)(B)(v)", "26 U.S.C. §2010(c)(5)"] },
      { on: SETTLE, about: "Whoever is left runs the locked part", says: "They must keep it apart from their own money, give the people who get it next an account of it every year, and usually file a tax return for it. If that is too much for either of you, ask the attorney about a second trustee.", law: [S("736.0810"), S("736.0813(1)"), S("736.0814")] },
    ] : []),
    ...(long && n.people.length ? [
      { on: SETTLE, about: "Tax when it passes to grandchildren", says: "A separate federal tax can fall on what passes to grandchildren or anyone younger. There is a large amount free of it, but using that amount can take a tax return. Ask the attorney how it should be used for each trust.", law: ["26 U.S.C. §2601", "26 U.S.C. §2631"] },
      ...(said("pay") === "none" ? [] : [{ about: "The regular payment", says: `The trust pays ${said("pay")}% a year whether or not it earns that much. The payment is safe from people they owe only until it reaches them, and some claims, such as child support, can reach it sooner.`, law: [S("736.0503")] }]),
      ...(said("extra") === "alone" ? [{ about: "Taking as much as they like", says: `From ${DECIDES_AT} each person can empty their trust, so a divorce or a lawsuit can probably reach it, and it counts as theirs for estate tax. The trust that finishes does the same with less cost.`, law: [S("736.0505(2)(a)"), "26 U.S.C. §2041"] }] : said("extra") === "own" ? [{ about: "Deciding their own payments", says: `It stays protected only while they keep to health, school, a home and living costs.`, law: [S("736.0504(3)"), S("736.0814(2)(a)")] }] : []),
      ...(protector ? [{ on: SETTLE, about: "Whoever can fix the trust", says: `Ask them first. They can never be someone who shares in the trust or runs it. They can correct the wording${said("replace") === "court" ? "" : ", replace whoever runs it"} and move it to another state. Ask the attorney whether that is enough, or too much.`, law: [S("736.1406"), S("736.1408")] }] : []),
    ] : []),
    ...(kept ? [{ on: SETTLE, about: After(kept.called), says: `The trust can keep it only once it owns it, by a deed written in the state it stands in.${locks ? " Our draft puts it in the locked part first. Ask what that does to its tax value, and to any protection you have there as a married couple." : ""}`, law: [S("736.0816")] }] : []),
    ...(two && !locks ? [{ about: "Whoever is left can change everything", says: "Nothing is locked at the first death. They could spend it all, marry again, or leave it to someone else. If that worries either of you, choose the plan that locks a part. If they marry again, the new husband or wife can claim 30% of nearly everything, and rights in the home, whatever this trust says, unless they signed that away. A will signed before that wedding can also give them half of what goes through court.", law: [S("736.0603(1)"), S("732.2065"), S("732.301"), S("732.702")] }] : []),
    ...(marriedJoint.length || movedIn.length ? [{ on: SETTLE, about: "Accounts you own together", says: [
      movedIn.length && `Your plan moves your ${and(movedIn.map((t) => t.called))} into the trust.`,
      marriedJoint.length && `We suggest leaving your ${and(marriedJoint.map((t) => t.called))} in both names, with the trust to be paid when you have both died.`,
      "Moving an account in could give up protection from what only one of you owes: Florida's courts disagree.",
      locks && "Left in both names, none of it would be locked.",
      "The attorney should decide.",
    ].filter(Boolean).join(" "), law: [S("736.0505(1)(a)"), ...cites(["flCouple", "flShield", "flShieldInTrust"])] }] : []),
    ...(!s.things.some((t) => t.sort === "home") ? [] : [{ about: "The home isn't in the trust", says: s.married ? "It passes to whoever is left, who then has an attorney deed it in. If they don't, it goes through court after them. While a child is under 18, Florida sends a home straight to the children whatever a trust says." : "It needs a deed written by an attorney, and Florida limits who you can leave it to while you have a child under 18.", law: [S("732.4015"), S("736.1109(1)")] }]),
    ...(s.married ? [{ on: TELL, about: "If either of you isn't a U.S. citizen, or you ever lived together in a community property state", says: "Tell the attorney this first: you may need a different trust. Gifts between you are taxed differently, or the property is owned differently. The states are Arizona, California, Idaho, Louisiana, Nevada, New Mexico, Texas, Washington and Wisconsin.", law: ["26 U.S.C. §2523(i)", S("736.0602(2)(a)")] }] : []),
    { about: "Your trust gives no protection while you live", says: "What you can take back, people you owe can reach. It saves court and lets someone step in. It doesn't hide or shield anything of yours.", law: [S("736.0505(1)(a)")] },
    ...(!n.people.length || long ? [] : [{ about: "Someone who takes a share at the ages you chose", says: "Once they may take it, people they owe may reach it, whether or not they have. Before that it is much harder to reach, though child support and some other claims still can.", law: [S("736.0505(2)(a)"), S("736.0503")] }]),
    ...(n.people.length && !long && said("fix") === "protector" ? [{ about: "Someone to fix it later", says: "Your plan names someone who could update the wording. This trust doesn't, because it ends once the last share is handed over. After you, a change takes the agreement of the trustee and everyone it is for, which the trust allows, or a court.", law: [S("736.0412")] }] : []),
    ...(!two ? [] : [{ on: SETTLE, about: "One trust for two of you, or one each", says: "This is one trust for you both, which is simpler to live with. Two separate trusts can suit a couple with separate property, children from before, or a large estate. Ask the attorney which fits.", law: [S("736.0602(2)")] }]),
  ];
  return { name, title, drafts: [trust, certificate, guide], checks };
}
const After = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
