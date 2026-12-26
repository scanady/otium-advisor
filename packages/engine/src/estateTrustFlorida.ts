import { termOf, termsFor, placeOf } from "./estateAdvice.ts";
import type { Estate } from "./estate.ts";
import { type Block, type Check, type Draft, type Stop } from "./estateDrafts.ts";
import type { PlanThing, Role, Situation } from "./estatePlan.ts";

/*
 * The simple living trust: theirs to use, change and cancel while either is living, whoever is left keeps all of it, and
 * after them each share is handed over at the ages they chose. Nothing is locked at the first death: that is for the trust
 * that carries on. With it come wills that send what was left out to the trust, a page that proves the trust to a bank, and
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
const ORDINAL = ["a half", "a third", "a quarter"];

/** Why this trust would be the wrong one for them, or [] when it fits. */
export function trustStops({ s, estate, LAWYER }: Pick<TrustNeeds, "s" | "estate" | "LAWYER">): Stop[] {
  const out: Stop[] = [];
  const no = (why: string, instead = LAWYER, at?: string) => out.push({ papers: "Your living trust", why, instead, ...(at && { at }) });
  const terms = termsFor(s, estate, "stage");
  const said = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, estate).value : undefined; };
  if (s.two && said("first") !== "all") no("Your plan locks part of it when the first of you dies. This simple trust leaves whoever is left in charge of all of it.", "The trust that can do that isn't written yet.", "terms/first");
  if (s.two && (said("gift") ?? "0") !== "0") no("Your plan gives something to the family at the first death, which this trust can't do yet.", "Change it on The terms, or ask an attorney.", "terms/gift");
  if (s.place && placeOf(s.place, s, estate).place === "in") no(`Your plan has its own rules for keeping ${s.place.called}, which this trust can't hold yet.`);
  if (said("purpose") === "list") no("Your plan limits what the money may be spent on to a list you write yourselves.", "Change it on The terms, or ask an attorney.", "terms/purpose");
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
  const terms = termsFor(s, estate, "stage");
  const said = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, estate).value : ""; };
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
  const order = ["trust", "while", ...(two ? ["first"] : []), "after", ...(n.people.length ? ["shares"] : []), "runs", "debts", "powers", "words"];
  const at = (id: string) => order.indexOf(id) + 1;
  /** Watches whoever runs it, when they are the only one who could: the backup, who isn't in charge. */
  const watcher = line[1] ? full(line[1]) : null;

  const b: Block[] = [];
  let part = 0;
  let clause = 0;
  const article = (t: string) => { part++; clause = 0; b.push({ is: "heading", text: `Article ${part}. ${t}` }); };
  const say = (text: string, ...law: string[]) => { clause++; b.push({ is: "item", mark: `${part}.${clause}`, text, law }); };
  const item = (mark: string, text: string, ...law: string[]) => b.push({ is: "item", mark: `(${mark})`, text, law });

  b.push({ is: "heading", text: name });

  article("The trust");
  say(`${We}, ${names}, of ${n.county()} County, Florida, ${two ? "married to each other, " : ""}make this trust on ____________________, ________. ${We} ${two ? "are" : "am"} the ${two ? "people" : "person"} who ${two ? "make" : "makes"} it (its settlor${two ? "s" : ""}) and its first trustee${two ? "s" : ""}.`, S("736.0401"), S("736.0402"));
  say(`Its name is "${name}". Accounts and land belong to it when they are in this name: "${two ? `${names}, as trustees` : `${names}, as trustee`} of ${name}, dated" and the date above. Other things belong to it when ${we} assign them to it in writing. Any trustee who follows ${us} holds that property without a new deed or form.`);
  say(`${We} give the trustee the property listed at the end, and anything ${we} or anyone else add later, by deed, by form or by will. The trustee holds it on the terms that follow.`, S("736.0401"), S("733.808(1)"));
  say(
    children.length
      ? `${Our} children are ${and(children.map((c) => `${full(c)}, born ${n.born(c)}`))}. "${Our} children" also means any child born to ${two ? "either of us" : "me"}, or legally adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this.`
      : `${We} have no living children. "${Our} children" means any child born to ${two ? "either of us" : "me"}, or legally adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this.`,
    S("736.1102"),
  );

  article(two ? "While we are both living" : "While I am living");
  say(two ? "The trust is ours. The trustee must give each of us, or use for that one, whatever that one asks for from that one's own part, and whatever we both ask for from the rest. The ordinary bills of the home we share may be paid from either part. Asking for money this way needs no form or notice." : "The trust is mine. The trustee must give me, or use for me, whatever I ask for, of what it earns or what it holds.", S("736.0603(1)"), S("736.0505(2)(a)"));
  say(`If ${two ? "one of us" : "I"} can't manage money, the trustee uses it for ${two ? "that one's" : "my"} care, health, support and usual way of life${two ? ", and for the other's" : ""}, and for the care, support and schooling of ${our} children who are under 18 or still studying, without being asked.${two ? " It uses that one's own part first, then the rest." : ""} While someone can't manage money, the trustee doesn't have to pay what they ask for under 2.1.`);
  if (two) say("What each of us puts in stays that person's part. What we owned together counts as half each, and so does anything we can't trace. What comes in because one of us died, by will, form or policy, is that person's part.", S("736.0602(2)(b)"));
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
    say(`Everything in the trust stays there for whoever is left. The part of the one who died, after what Article ${at("debts")} takes, becomes the survivor's own, as if it had been given outright and put back in by them.`);
    say("From then on whoever is left may use, change or cancel all of the trust alone. Nothing in it is locked for anyone else, and they owe nobody an explanation. Article 2 goes on for them, read as if they had made the whole trust alone.", S("736.0603(1)"), S("736.0602(3)"));
    say(`If we die within 30 days of each other, or nobody can tell who died first, each of us is treated as the last to die for that one's own part, and it passes under Article ${at("after")}. Until those 30 days have passed, whoever is left may use the other's part for care, bills and the funeral, but may not take it out for anything else, give it away or change who gets it.`, S("732.601"));
    say(`If our marriage has ended in divorce or annulment, or a case to end it is still open when one of us dies, that person's part is read as if the other had died before them, and passes under Article ${at("after")}. For that part the other is read that way in every Article, so they aren't its trustee, and the next person in ${at("runs")}.2 is. The other's part stays theirs. From the day such a case is filed until it is dropped or each of us has our own part back, only ordinary bills may be paid without both our signatures or a court order. An agent or guardian who isn't the other of us may sign for one who can't manage. Each of us may still change alone who gets our own part after our death. A case that was dismissed or closed without ending the marriage doesn't count. This doesn't apply if we have married each other again.`, S("736.1105(2)")); // words-ok: the legal term
  }

  article(two ? "After us both" : "After me");
  say(`${After(after)}, ${n.people.length ? `the trust is divided at once: what is left goes ${n.sharesOut}, each share held or handed over under Article ${at("shares")}.` : `the trustee gives what is left ${n.sharesOut}, outright.`}`.replace("goes divided into", "is divided into").replace("what is left divided into", "what is left, divided into").replace(/\.{2,}/g, "."));
  if (n.people.length) say(`If ${n.childrenEqually ? "a child of ours" : n.people.length > 1 ? "one of these people" : full(n.people[0])} isn't living then, that share goes ${branch ? "to their descendants then living, per stirpes. If there are none, it is" : "to nobody in their place, and their own children take nothing in their place. It is"}${n.shares > 1 ? " added to the other shares in proportion" : " given under the rest of this Article"}.`.replace("a child of ours", two ? "a child of ours" : "a child of mine"), S("736.1106"), S("736.1103"));
  if (n.backupOut) say(`If nobody above can take it, ${n.backupOut.startsWith("divided") ? "it is" : "it goes"} ${n.backupOut.replace(/\.$/, "")}.${n.backups > 1 ? " The share of anyone who isn't living is added to the others in proportion." : ""}`);
  if (n.charity) say("If a gift to charity can't be made to the one we named, the trustee gives it to a charity whose work is as close to it as possible.".replace("we named", two ? "we named" : "I named"));
  say(`If a home can't be left as this trust says, it goes as the law requires, and the rest of the trust still stands.`, S("736.1109(1)"));
  say(two ? "Anything still not given to anyone goes half to the people who would inherit under Florida law from each of us, if each of us had died right then without a will and without a spouse. A part that passes under 3.3 or 3.4 goes only to the relatives of the one whose part it was." : "Anything still not given to anyone goes to the people who would inherit from me under Florida law, if I had died right then without a will.", S("736.1106(4)"), S("732.103"));
  if (!n.childrenEqually) say(`If a child is born to ${two ? "either of us" : "me"}, or adopted by ${two ? "either of us" : "me"} before turning 18, after ${we} sign this, ${we} haven't left that child out on purpose. They take, once, here and not by a will as well, the share Florida law gives a child of someone who dies with no will and no spouse, counting all ${our} children. The other shares are cut in proportion.${n.people.length ? "" : " If they are under 25, the trustee keeps it, pays what they need for health, education, maintenance and support, and hands over the rest at 25, or to their estate if they die first."}`, S("732.302"), S("732.103"));

  if (n.people.length) {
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
    say(`If they die before it has all been handed over, what is left, including what they could have taken, goes to their descendants then living, per stirpes. If there are none, it goes to those who would take under Article ${at("after")} if ${two ? "the last of us" : "I"} had died right then. Each share is held or handed over under this Article.`, S("736.1103"), S("736.1106"));
    say("Every share is held subject to a spendthrift trust. The person it is for can't sell it, promise it or give it away before they have it, and nobody they owe can take it before then, as far as the law allows.", S("736.0502"), S("736.0503"));
    say(`For someone under 18, or who can't manage money, the trustee may pay for things directly, or pay a parent, a guardian, or whoever looks after them. If a share is worth less than $50,000, the trustee may close it: by handing it to them if they are 21 or older and can manage money, or for anyone under 21 by handing it to a custodian the trustee chooses, under the Florida Uniform Transfers to Minors Act, until they are 25 or the latest earlier age the law allows.`, S("736.0816"), S("736.0414(1)"), S("710.106"), S("710.123(1)"));
    say(`This paragraph comes before the rest of this Article, except ${at("shares")}.8. It applies while someone can't manage money, or gets, has applied for, or in the trustee's judgment will soon need Supplemental Security Income, Medicaid for a disability or long-term care, or another public disability benefit limited by what they own. Student aid and help paying for ordinary health insurance don't count. The trustee keeps their share and they can't take it. If the reason is a benefit, ${at("shares")}.2 doesn't apply: the trustee may, but never has to, pay for things that add to the benefit and don't replace it. If they are the trustee, the next person named to run the trust decides.`, "SSA POMS SI 01120.200", S("736.0504"));
    say(`Whatever has happened, anything still held ${LAST_YEARS} years ${after} is handed over then to the person it is held for. ${After(after)}, the trustee and all the qualified beneficiaries may together change this trust under section 736.0412, Florida Statutes, without a court.`, S("689.225(2)"), S("736.0412(4)(b)"));
  }

  article("Who runs it");
  if (two) say("Except as 3.4 says, while we both serve either of us may act alone, except that selling, mortgaging or giving away a home or land takes us both. If one of us dies, resigns or can't manage, the other goes on alone.", S("736.0703"));
  say(`When ${two ? "neither of us serves" : "I no longer serve"}, ${line.length ? full(line[0]) : n.nobody("Who settles your estate", "first")} is the trustee.${line.slice(1).map((x, i) => ` If ${full(line[i])} can't, won't or stops, it is ${full(x)}.`).join("")} If nobody named can serve, most of the adults the trust is then for choose a bank or trust company, or a lawyer or accountant who isn't related to them and doesn't work for them. Each share chooses for itself. A parent or guardian chooses for someone under 18, and an agent or guardian for someone who can't manage. A trustee may also name the next one, in a signed paper, if nobody named here can serve.`, S("736.0704(3)"));
  say(`Someone can't manage money when two doctors who have examined them say so in writing, or a court does. That ends when two doctors who have examined them say so in writing or, if a court decided it, when a court does. ${two ? "Each of us signs" : "I sign"} a separate release, so that ${our} doctors can give that opinion to whoever would take over.`, "45 CFR §164.508(c)");
  say("A trustee may resign with 30 days' written notice to those the trust is then for and to any other trustee.", S("736.0705"));
  say(`${After(after)}, most of the adults the trust is then for may replace a trustee with a bank or trust company, or with a lawyer or accountant who isn't related to them and doesn't work for them. Until then only ${two ? "we" : "I"} may.`, S("736.0704"), S("736.0706"));
  say("No trustee has to post a bond. A trustee is paid back what they spend, and one who isn't also one of us may be paid a reasonable amount for their time.".replace("one of us", two ? "one of us" : "me"), S("736.0702"), S("736.0708(1)"));
  say(`While ${two ? "either of us" : "I"} can manage and may change the trust, the trustee answers only to ${us}. ${After(after)}, the trustee tells everyone it is for that it exists, who runs it and what they may ask for, within 60 days, and gives each of them an account every year.${watcher ? ` While ${two ? "neither of us can" : "I can't"} manage, the trustee gives ${watcher} an account every year. ${watcher} also receives the accounts and notices of anyone under 18 or who can't manage, and represents and binds them under section 736.0306, Florida Statutes. If ${watcher} is the trustee, an adult child of ${two ? "ours" : "mine"} who isn't a trustee does.` : ""}`, S("736.0603(1)"), S("736.0813(1)"), S("736.0306"));
  say(`A trustee who is also someone it is for may pay themselves only what they need for health, education, maintenance and support, and may not use it to meet a duty of their own to support someone. This doesn't limit ${two ? "either of us" : "me"}${n.people.length ? `, or what someone may take under ${at("shares")}.3` : ""}.`, S("736.0814"));
  say("A new trustee isn't answerable for what an earlier one did, unless they know of a breach and do nothing about it.", S("736.0812"));

  article("Debts and taxes");
  say(`${two ? "When either of us dies" : "When I die"}, the trustee files a notice of trust with the court, and pays what the personal representative says in writing is needed for ${two ? "that person's" : "my"} debts, taxes and costs, if ${two ? "their" : "my"} estate can't.${two ? " It comes from that person's own part." : ""} A home protected by Florida's constitution isn't used for this. The trustee may hold back what these may need before handing over a share.`, S("736.05055"), S("736.05053"), S("736.1109(2)"));
  say("Money from life insurance and retirement accounts isn't used for those debts either.", S("733.808(4)"));

  article("What the trustee may do");
  say("The trustee has every power Florida law gives, and these as well, without asking a court:", S("736.0815"), S("736.0816"));
  item("a", "to buy, sell, mortgage, lease, repair or keep any property, including land and a home, wherever it is;", S("736.0816(2)"));
  item("b", "to keep a home or a business for as long as it makes sense, even if that means not spreading the money around;", S("736.0816"));
  item("c", "to open, move and close accounts, borrow, invest, and hire and pay people to help;", S("736.0816"));
  item("d", "to divide or hand over the trust in money, in things, or in both, at their value that day, and to manage shares together;", S("736.0816"));
  item("e", "to claim life insurance and retirement accounts, and choose how they are paid;", S("733.808(1)"));
  item("f", "to see and manage online accounts that belong to the trust, including the content of electronic communications;", S("740.003"));
  item("g", "to name someone to act where the trust owns property and the trustee can't.");
  say("Anyone who deals with a trustee may rely on a signed certification of trust, and doesn't have to see this paper.", S("736.1017"));

  article("What the words mean");
  say("Descendants are children, grandchildren and so on, by birth or by legal adoption before 18. A child conceived before a death and born afterwards counts as living then if they live 30 days. Per stirpes means each branch of a family shares equally, starting with the children, and the children of someone who has died divide that person's share.", S("736.1102"), S("736.1103"), S("732.106"));
  say("To take something because someone died, a person must still be living 30 days after that death.", S("732.601"));
  say("Florida law governs this trust, and it is run from Florida until a trustee moves it. If part of it can't be carried out, the rest still stands.", S("736.0107"), S("736.0108"));

  const trust: Draft = {
    id: "trust",
    name: "Your living trust",
    whose: ids,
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
    whose: ids,
    blocks: [
      { is: "heading", text: "Certification of Trust" },
      { is: "text", text: `${two ? "We are the trustees" : "I am the trustee"} of ${name}. Under section 736.1017, Florida Statutes, ${we} certify:`, law: [S("736.1017(1)")] },
      { is: "item", mark: "1.", text: `The trust exists. It was signed on ____________________, ________.`, law: [S("736.1017(1)(a)")] },
      { is: "item", mark: "2.", text: `It was made by ${names}.`, law: [S("736.1017(1)(b)")] },
      { is: "item", mark: "3.", text: `The trustee${two ? "s now serving are" : " now serving is"} ${and(ids.map((id) => `${full(id)}, of ${n.address(id)}`))}.`, law: [S("736.1017(1)(c)")] },
      { is: "item", mark: "4.", text: "The trustee may open, move and close accounts, buy, sell, mortgage and lease property, borrow, invest, and do everything else Florida law allows a trustee to do.", law: [S("736.1017(1)(d)"), S("736.0815")] },
      { is: "item", mark: "5.", text: "The trust contains no powers of direction.", law: [S("736.1017(1)(e)")] },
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
  const other = (t: PlanThing) => s.people.find((p) => !t.owners.includes(p.id));
  const joint = (t: PlanThing) => t.owners.length > 1;
  const TO = `"${two ? "The trustees" : "The trustee"} then serving of ${name}, dated ____________________, ________"`;
  const LOWER = TO.slice(1).replace(/^The/, "the");
  const hsa = (t: PlanThing) => t.taxed === "hsa";
  const partner = (t: PlanThing) => { const o = other(t); return o ? full(o.id) : null; };
  const couple = `${names}, a married couple, as tenants by the entirety`;
  const moves = s.things.filter((t) => t.value > 0 && t.sort !== "lump").map((t): { t: PlanThing; do: string; law: string[] } => {
    const place = placeOf(t, s, estate).place;
    if (hsa(t)) return { t, do: partner(t) && s.married ? `On its own form, name ${partner(t)} first: it stays a health savings account. Anyone else owes income tax on all of it that year, so name a person or a charity second, not the trust.` : "On its own form, name a person or a charity, not the trust: whoever gets it owes income tax on all of it that year, and a charity owes none.", law: ["26 U.S.C. §223(f)(8)"] };
    if (t.sort === "retirement") return { t, do: `Leave it in ${full(t.owners[0])}'s name: ${t.taxed === "no" ? "moving it would end its tax-free growth, and could bring tax and a penalty" : "moving it would tax all of it at once"}. On its own form, name ${n.people.length ? `${partner(t) ? `${partner(t)} first, and the trust second` : "the trust"}: ${TO}` : `${partner(t) ? `${partner(t)} first, then ` : ""}each charity itself, not the trust`}.${s.married ? ` When one of you dies, whoever is left moves it to their own account and fills in a new form.${/401|403|457|TSP/i.test(t.label) ? " A plan at work needs your husband or wife's written consent to name anyone else first." : ""}` : ""}${!n.people.length ? "" : ` Most of it must come out within ten years, with longer for a child under 21, and what the trustee keeps instead of paying out is taxed at high rates. Ask the attorney whether to name each person's share instead.`}${n.charity && n.people.length ? " Name a charity itself on this form for its part, not through the trust." : ""}`, law: [S("733.808(1)"), "26 CFR §1.401(a)(9)-4", "29 U.S.C. §1055(c)(2)"] };
    if (t.sort === "policy") return { t, do: `On its own form, name ${place === "out" && other(t) ? `${full(other(t)!.id)} first, and the trust second` : "the trust"}: ${TO}.`, law: [S("733.808(1)")] };
    if (t.sort === "home") return { t, do: joint(t) && s.married ? "Leave it as it is. It passes to whoever is left, and owning it as a married couple protects it from what only one of you owes. Whoever is left then has a lawyer deed it to the trust. Do that soon: left to a will, it goes through court, and people you owe may be able to reach it." : "It takes a new deed from a lawyer, worded to keep Florida's homestead protection and tax cap. Tell the lender and the insurer first.", law: [S("689.15"), S("196.031(1)")] };
    if (t.sort === "property") return { t, do: `It takes a new deed, from a lawyer in the state it stands in, to "${title}". Tell the lender and the insurer first.${joint(t) && s.married ? " Ask whether the deed gives up protection you have as a married couple." : ""}`, law: [S("695.01")] };
    if (t.sort === "business") return { t, do: `Read its own agreement first: it may ask the other owners to agree. Then assign your share to "${title}".`, law: [] };
    if (t.sort === "other") return { t, do: `Assign it in writing to "${title}", and change its title or registration if it has one.`, law: [] };
    if (joint(t) && s.married) return { t, do: `Keep it in both your names, and have the trust paid once you have both died. Ask for exactly this: "${couple}${t.sort === "cash" ? `, with right of survivorship, payable on death to ${LOWER}` : `, TOD ${LOWER}`}. Owned that way it is protected from what only one of you owes, and Florida's courts disagree about whether that lasts once it is moved into a trust. If the firm won't do it, ask the attorney before you move the account.`, law: [...(t.sort === "cash" ? [S("655.79(1)"), S("655.82(3)")] : [S("711.502"), S("711.505")]), "In re Romagnoli, 631 B.R. 807; Fla. Bar J., “Turning Straw Into Gold”"] };
    return { t, do: `Ask the bank or firm to change its owner to "${title}". You use it just as before, under the same Social Security number.`, law: ["26 CFR §1.671-4(b)"] };
  });
  const guide: Draft = {
    id: "fill",
    name: "How to fill the trust",
    whose: ids,
    blocks: [
      { is: "heading", text: "How to fill the trust" },
      { is: "text", text: "This isn't a paper to sign. Once the trust is signed, go through what you own, one thing at a time. A trust controls only what is in it, or what is sent to it." },
      ...moves.flatMap((m): Block[] => [{ is: "heading", text: m.t.label }, { is: "text", text: m.do, law: m.law }]),
      { is: "heading", text: "What to leave out" },
      { is: "text", text: "Your belongings go by your will, so that your signed list of who gets what still counts. Cars you drive are usually simpler left out too. If you leave out the account you pay bills from, put a pay-on-death form on it, or it goes through court.", law: [S("732.515")] },
      { is: "heading", text: "When you buy something new" },
      { is: "text", text: "Ask the same question of it. Anything left in one name with no form on it goes through court, then to the trust." },
    ],
    signing: [{ says: "There's nothing to sign here. Tick each thing off on Make it real as it is done.", law: [] }],
  };

  const marriedJoint = s.things.filter((t) => joint(t) && s.married && (t.sort === "investments" || t.sort === "cash") && t.value > 0);
  const checks: Check[] = [
    ...(two ? [{ about: "Whoever is left can change everything", says: "Nothing is locked at the first death. They could spend it all, marry again, or leave it to someone else. If that worries either of you, choose the plan that locks a part. If they marry again, the new husband or wife can claim 30% of nearly everything, and rights in the home, whatever this trust says, unless they signed that away. A will signed before that wedding can also give them half of what goes through court.", law: [S("736.0603(1)"), S("732.2065"), S("732.301"), S("732.702")] }] : []),
    ...(marriedJoint.length ? [{ about: "Accounts you own together", says: `We suggest leaving ${and(marriedJoint.map((t) => t.called))} in both names, with the trust to be paid when you have both died. Moving ${marriedJoint.length > 1 ? "them" : "it"} in could give up protection from what only one of you owes: Florida's courts disagree. The attorney should decide.`, law: [S("736.0505(1)(a)"), "In re Romagnoli, 631 B.R. 807", "Fla. Bar J., “Turning Straw Into Gold”"] }] : []),
    ...(!s.things.some((t) => t.sort === "home") ? [] : [{ about: "The home isn't in the trust", says: s.married ? "It passes to whoever is left, who then has a lawyer deed it in. If they don't, it goes through court after them. While a child is under 18, Florida sends a home straight to the children whatever a trust says." : "It needs a deed written by a lawyer, and Florida limits who you can leave it to while you have a child under 18.", law: [S("732.4015"), S("736.1109(1)")] }]),
    ...(s.married ? [{ about: "If either of you isn't a U.S. citizen, or you ever lived together in a community property state", says: "Don't use this trust before a lawyer has looked at it: gifts between you are taxed differently, or the property is owned differently. The states are Arizona, California, Idaho, Louisiana, Nevada, New Mexico, Texas, Washington and Wisconsin.", law: ["26 U.S.C. §2523(i)", S("736.0602(2)(a)")] }] : []),
    { about: "Your trust gives no protection while you live", says: "What you can take back, people you owe can reach. It saves court and lets someone step in. It doesn't hide or shield anything of yours.", law: [S("736.0505(1)(a)")] },
    ...(!n.people.length ? [] : [{ about: "Someone who takes a share at the ages you chose", says: "Once they may take it, people they owe may reach it, whether or not they have. Before that it is much harder to reach, though child support and some other claims still can.", law: [S("736.0505(2)(a)"), S("736.0503")] }]),
    ...(n.people.length && said("fix") === "protector" ? [{ about: "Someone to fix it later", says: "Your plan names someone who could update the wording. This simple trust doesn't, because it ends once the last share is handed over. After you, a change takes the agreement of the trustee and everyone it is for, which the trust allows, or a court.", law: [S("736.0412")] }] : []),
    { about: "One trust for two of you, or one each", says: "This is one trust for you both, which is simpler to live with. Two separate trusts can suit a couple with separate property, children from before, or a large estate. Ask the attorney which fits.", law: [S("736.0602(2)")] },
  ].filter((c) => two || !c.about.startsWith("One trust"));
  return { name, title, drafts: [trust, certificate, guide], checks };
}
const After = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
