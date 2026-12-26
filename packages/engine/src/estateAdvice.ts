import { estateTaxFree, isMinor, type Estate } from "./estate.ts";
import { COMPANY, needGuardian, type Design, type Matter, type Place, type PlanThing, type Role, type Situation, type TermId } from "./estatePlan.ts";
import { estimate } from "./format.ts";

/*
 * What Kumiren suggests for an estate, and why, in the words the household reads. Every rule here is written down, with
 * its source or as a rule of thumb, in docs/estate-playbook.md: change the two together. Screens show this; they add no
 * advice of their own.
 */

/** "a", "a and b", "a, b and c". */
export const and = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
/** The first letter small, unless the text starts with a name. */
export const lower = (text: string, names: string[] = []) => (names.some((n) => text.startsWith(n)) ? text : text.charAt(0).toLowerCase() + text.slice(1));

export const AIMS: Record<"finish" | "start" | "last", { label: string; means: string }> = {
  finish: { label: "Pass it on and be done", means: "They get it, it's theirs, and nothing carries on." },
  start: { label: "Look after them until they're ready", means: "Held for them until the ages you choose. Then it's theirs outright." },
  last: { label: "Support the family for decades", means: "It stays together and protected, and helps them for life, then their children." },
};
export const MATTER: Record<Matter, string> = {
  secure: "Whoever is left is secure",
  keep: "A place or business stays in the family",
  protect: "What they get is protected",
  peace: "Nobody falls out over it",
  simple: "Keep it simple",
  court: "Stay out of court",
  sooner: "Help the family sooner",
  giving: "Give to a cause",
};
export const DESIGN: Record<Design, { name: string; type: string }> = {
  will: { name: "Wills", type: "Wills, and forms on each account" },
  stage: { name: "A living trust that finishes", type: "Revocable living trust, handed over at set ages" },
  long: { name: "A living trust that carries on", type: "Revocable living trust, becoming long-term family trusts" },
};

/** The oldest age by which stages have handed everything over, when nobody has said otherwise. */
const LAST_AGE = 35;
/** Under this for each person, yearly costs eat a trust that carries on. A rule of thumb. */
export const WORTH_CARRYING_ON = 250_000;

/** Ages at which each death is assumed, when nobody has said otherwise. */
export const FIRST_DEATH = 82;
export const SECOND_DEATH = 90;
export const ONLY_DEATH = 88;

/** Years from now to each death, as assumed: the freedom plan's plan-through ages, or the older of two first. */
export function assumedLives({ people, money }: Situation): { first: string; y1: number; y2: number } {
  if (money?.own) {
    // The plan runs through that age, to the birthday after it.
    const ends = people.map((p) => ({ id: p.id, y: Math.max(1, (money.plan.people.find((x) => x.id === p.id)?.lifeExpectancy ?? ONLY_DEATH) + 1 - p.age) })).sort((a, b) => a.y - b.y);
    return { first: ends[0].id, y1: ends[0].y, y2: ends.at(-1)!.y };
  }
  if (people.length < 2) {
    const y = Math.max(2, ONLY_DEATH - people[0].age);
    return { first: people[0].id, y1: y, y2: y };
  }
  const [older, other] = people[0].age >= people[1].age ? people : [people[1], people[0]];
  const y1 = Math.max(2, FIRST_DEATH - older.age);
  return { first: older.id, y1, y2: Math.max(y1 + 1, SECOND_DEATH - other.age) };
}

export interface Factor {
  id: "minor" | "benefits" | "blended" | "keep" | "protect" | "elsewhere" | "court";
  /** Enough on its own to need a trust. */
  alone: boolean;
  title: string;
  why: string;
}

/** Who gets it, by name when few enough. */
export const heirWords = (s: Situation) => (s.heirs.length === 0 ? "whoever you choose" : s.heirs.length <= 3 ? and(s.heirs.map((h) => h.name)) : `the ${s.heirs.length} people you chose`);
const STATE: Record<string, string> = { FL: "Florida", NC: "North Carolina", other: "another state" };
export const stateName = (code: string | null) => STATE[code ?? ""] ?? "your state";

/** What about this household makes a trust worth having. */
export function factorsOf(s: Situation, estate: Estate): Factor[] {
  const out: Factor[] = [];
  const people = s.heirs.filter((h) => !h.charity);
  const young = people.filter((h) => h.age !== null && h.age < 18);
  const helped = people.filter((h) => h.benefits);
  if (young.length) out.push({ id: "minor", alone: true, title: `${and(young.map((h) => h.name))} ${young.length > 1 ? "are" : "is"} under 18`, why: "Left money directly, a child usually needs a court to appoint someone to look after it, and it's all theirs at 18 or soon after." });
  if (helped.length) out.push({ id: "benefits", alone: true, title: `${and(helped.map((h) => h.name))} ${helped.length > 1 ? "get" : "gets"} SSI or Medicaid`, why: "Money left directly could end that. A special needs trust can hold it instead." });
  if (estate.plan.blended && s.two) out.push({ id: "blended", alone: true, title: "There are children from another relationship", why: "If everything goes to whoever is left, nothing makes sure the other's children get anything." });
  if (s.place) out.push({ id: "keep", alone: true, title: `You want ${s.place.called} kept`, why: people.length > 1 ? "Left to several people, any one of them can ask a court to divide or sell it." : "Left outright, it can be sold, or lost in a divorce or a lawsuit." });
  if (s.matters.has("protect")) out.push({ id: "protect", alone: true, title: "You want what they get protected", why: "Once it's in their own hands, a divorce or a lawsuit can reach it. In a trust it is much harder to reach." });
  if (s.elsewhere.length) out.push({ id: "elsewhere", alone: false, title: `You own${s.planned.length ? ", or plan to buy," : ""} property in ${and([...new Set(s.elsewhere.map((t) => stateName(t.state)))])}`, why: "Left in your own names, it could need a second court process there. Held in a trust, it doesn't." });
  if (s.matters.has("court")) out.push({ id: "court", alone: false, title: "You want to stay out of court", why: "A will goes through court. What a trust holds doesn't." });
  return out;
}

export interface Advice {
  design: Design;
  /** `close`: another answer is nearly as good, and `turn` says what would tip it. */
  sure: "clear" | "close";
  headline: string;
  summary: string;
  why: string[];
  /** What would change the advice. */
  turn: string;
}

/** The kind of plan to have, or null while there is nobody for it to go to or no aim. */
export function advise(s: Situation, estate: Estate): Advice | null {
  const { aim } = estate.plan;
  if (aim === null || s.heirs.length === 0) return null;
  const people = s.heirs.filter((h) => !h.charity);
  const factors = factorsOf(s, estate);
  const needs = factors.some((f) => f.alone) || factors.length > 1;
  const each = people.length ? (s.total * people.reduce((a, h) => a + h.share, 0)) / people.length : 0;
  const grown = people.length > 0 && people.every((h) => h.age !== null && h.age >= LAST_AGE);
  const why: string[] = [];
  let design: Design;
  if (people.length === 0) {
    design = "will";
    why.push("Everything goes to charity. Forms and wills do that on their own, and a charity owes no income tax on what it gets.");
  } else if (aim === "last") {
    design = each < WORTH_CARRYING_ON ? "stage" : "long";
    why.push(design === "long" ? "You want it to support the family for decades. A will hands everything over and stops. Only a trust can carry on." : `You want it to last for decades, but it comes to about ${estimate(each)} each today. Yearly costs would eat much of that, so hand it over when they're ready instead.`);
  } else if (aim === "start" && !grown) {
    design = "stage";
    why.push("You want them looked after until they're ready. A trust can wait. A will hands it over at once.");
  } else {
    design = needs ? "stage" : "will";
    if (aim === "start") why.push(`Everyone you've chosen is already ${LAST_AGE} or older, so there is nothing left to wait for.`);
    else why.push(needs ? "You want it passed on, but something here needs rules that a will can't give." : "You want it passed on and finished, and nothing about your family needs a trust.");
  }
  if (s.two && estate.married === false) why.push("You aren't married. State law usually gives a partner nothing, so whichever you choose, it has to be in writing.");
  const { y2 } = assumedLives(s);
  const aged = people.filter((h) => h.age !== null).map((h) => `${h.name} would be about ${h.age! + y2}`);
  if (design === "long" && aged.length && people.some((h) => h.age !== null && h.age + y2 >= LAST_AGE))
    why.push(`If you ${s.two ? "both " : ""}live into your ${Math.floor((Math.min(...s.people.map((p) => p.age)) + y2) / 10) * 10}s, ${and(aged)}. Handing it over at 25, 30 and 35 would protect nothing by then. A trust that carries on still would.`);
  if (design !== "will") for (const f of factors) why.push(`${f.title}. ${f.why}`);
  else for (const f of factors) why.push(`One thing to know: ${lower(f.title)}. ${f.why}`);

  const simple = s.matters.has("simple");
  const helped = people.filter((h) => h.benefits).map((h) => h.name);
  const helpedToo = helped.length ? ` ${and(helped)}'s share goes in a special needs trust, so it doesn't end their benefits.` : "";
  return {
    design,
    sure: (simple && design !== "will") || (design === "will" && factors.length > 0) || (aim === "last" && design === "stage") ? "close" : "clear",
    headline: { long: "Set up a living trust that becomes a long-term trust for your family", stage: "Set up a living trust that hands over when they're ready", will: s.two ? "You don't need a trust. Two good wills will do" : "You don't need a trust. A good will is enough" }[design],
    summary: {
      long: `While you live it's yours to change and use. ${s.two ? "When the first of you dies, part of it locks. After you both" : "After you"}, it becomes a protected trust for each person${s.place ? `, and one for ${s.place.called}` : ""}.${helpedToo}`,
      stage: `While you live it's yours to change and use. ${s.two ? "When the first of you dies, part of it locks. After you both" : "After you"}, each person gets their share at the ages you choose, and it ends.${helpedToo}`,
      will: `${s.two ? "Leave everything to each other, then" : "Leave everything"} to ${heirWords(s)}. Keep the form on every account up to date, and it's done.${helpedToo}`,
    }[design],
    why,
    turn: {
      long: "If you'd rather they simply own it, or a trustee and a tax return every year for decades sounds like too much, choose the one that finishes.",
      stage: aim === "last" ? "If you expect to leave a good deal more, the one that carries on becomes worth its cost." : needs && aim === "finish" ? "If you can live without that, wills would do." : `If you want it protected from a divorce or a lawsuit after they turn ${LAST_AGE}, choose the one that carries on.`,
      will: people.length === 0 ? "If you want someone in the family looked after first, that needs another look." : "If a place has to stay in the family, or you want what they get protected, you need a trust.",
    }[design],
  };
}

/** The other kinds of trust, and why each is or isn't for them. */
export function otherKinds(s: Situation): { name: string; why: string }[] {
  const near = s.total > estateTaxFree(s.year) * (s.two ? 2 : 1) * 0.8;
  const helped = s.heirs.filter((h) => h.benefits).map((h) => h.name);
  return [
    { name: "Life insurance trust", why: near ? "Worth asking about: it keeps a policy out of estate tax, and you're near the limit." : "Keeps a policy out of federal estate tax. You're well below the limit, so it adds cost for nothing." },
    ...(s.two ? [{ name: "Bypass trust", why: near ? "Worth asking about: you're near the federal estate tax limit." : "The older way to lock a share at the first death. A marital trust usually does better for tax: what it holds gets a new tax value at the second death too." }] : []),
    { name: "Special needs trust", why: helped.length ? `Yes, for ${and(helped)}, whichever plan you choose. It holds their share without ending their benefits.` : "Only if someone you leave money to gets SSI or Medicaid. You've said nobody does. If that changes, look at this first." },
    { name: "Asset protection trust", why: "Meant to shield you from your own creditors. Most states, Florida and North Carolina among them, let creditors reach a trust you made for yourself." },
    { name: "Charitable trust", why: s.matters.has("giving") ? "Ask, since giving matters to you. The simplest start is naming the charity on a retirement account: it owes no income tax on it." : "Worth a look only if giving becomes one of your main aims." },
    { name: "A trust you can never change, made today", why: near ? "Ask: near the estate tax limit, giving up control now can save tax." : "Gives up control now, to save a tax you won't owe." },
  ];
}

/* ------------------------------------------------------------------ what goes in */

export interface PlaceOption {
  place: Place;
  label: string;
  why: string;
  /** Said as a warning. */
  warn?: boolean;
}

/** Where a thing could go in a plan with a trust, the suggestion first. */
/**
 * An account a married couple in Florida owns together, which only what they both owe can reach. Courts there disagree
 * about whether that lasts once it is moved into their trust, so moving it is never suggested without saying so.
 */
export const sharedShield = (t: PlanThing, s: Situation) => t.sort === "investments" && t.owners.length > 1 && s.married && s.state === "FL";

export function placesFor(t: PlanThing, s: Situation): PlaceOption[] {
  const joint = t.owners.length > 1;
  if (s.planned.includes(t))
    return [
      { place: "in", label: "Buy it in the trust's name", why: `It isn't yours yet. Buying it in the trust's name saves a second deed later${s.elsewhere.includes(t) ? `, and a court process in ${stateName(t.state)}` : ""}. Ask the lender first, if there is one.` },
      { place: "out", label: "Buy it in your own names", why: "Then it needs a new deed later, or it goes through court.", warn: true },
    ];
  const other = s.people.find((p) => !t.owners.includes(p.id));
  const taxed = t.taxed === "no" ? "Taking it out to move it ends its tax-free growth for good." : `Taking it out to move it makes the whole ${estimate(t.value)} taxable at once.`;
  switch (t.sort) {
    case "retirement":
      return [
        { place: "form", label: other ? `${other.name} first, then the trust` : "The trust, by form", why: other ? `Stays in its owner's name.${s.married ? " Whoever is left can treat it as their own." : ""} The trust is the backup, so your rules cover it after you both.` : "Stays in your name. The form names the trust, so your rules cover it." },
        { place: "in", label: "Move it in now", why: `Don't. ${taxed}`, warn: true },
      ];
    case "policy":
      return [
        { place: "form", label: "Pay it to the trust", why: `The form names the trust. ${s.two && !joint ? "This fills the locked part, so your retirement accounts don't have to." : "Your rules then cover it."}` },
        { place: "out", label: other ? `Pay it to ${other.name}` : "Pay it to people directly", why: other ? `Simple. ${other.name} controls it, and the locked part is smaller.` : "Simple, but none of your rules apply to it.", warn: !other },
      ];
    case "home":
      return s.married && joint && s.state === "FL"
        ? [
            { place: "later", label: "Later, by whoever is left", why: "It passes to the other automatically, and owning it as a married couple protects it from one person's creditors. Whoever is left then moves it in." },
            { place: "in", label: "Put it in now", why: "Possible, but Florida limits who a married person can leave a home to. Only on your attorney's advice.", warn: true },
          ]
        : [
            { place: "in", label: "Put it in now", why: `A new deed. No court process for it later.${s.married && joint ? " Ask first how to keep the protection from creditors that married owners can have." : s.state === "FL" ? " Ask how to keep Florida's homestead protection and tax cap." : ""}` },
            { place: "out", label: "Leave it out", why: s.two && joint ? "Passes to the other, then goes through court when you've both died." : "Goes through court before anyone gets it.", warn: true },
          ];
    case "property":
    case "business":
    case "other":
      return [
        { place: "in", label: "Put it in now", why: t.sort === "property" ? `A new deed.${s.elsewhere.includes(t) ? ` No court process in ${stateName(t.state)}.` : " No court process for it."}${t === s.place ? " Your rules for keeping it apply." : ""}` : t.sort === "business" ? "Assign your share to the trust. Check first that the business's own agreement allows it." : "A one-page assignment covers most things you own." },
        { place: "out", label: "Leave it out", why: t === s.place ? "Whoever inherits owns it outright and can sell it or leave it to anyone. Your rules for keeping it don't apply." : "Goes through court, and none of your rules apply to it.", warn: true },
      ];
    case "investments": {
      if (sharedShield(t, s)) {
        const risk = "Owned by a married couple in Florida, it's protected from what only one of you owes. Moving it into the trust may end that: courts disagree.";
        const form: PlaceOption = { place: "form", label: "Both names, then the trust", why: s.locks ? "Keeps that protection, and skips court. But it all goes to whoever is left, so none of it is locked at the first death." : `${risk} Keep both names, and ask the firm to pay it to the trust once you've both died. It skips court either way.` };
        const move: PlaceOption = { place: "in", label: s.locks ? "Ask, then put it in" : "Put it in now", why: s.locks ? `Part of it can only be locked at the first death if it's in the trust. But ask your attorney before you move it. ${risk}` : `Simpler if you both become ill. ${risk} Only on your attorney's advice.`, ...(!s.locks && { warn: true }) };
        const leave: PlaceOption = { place: "out", label: "Leave it out", why: "Goes to whoever is left, then through court when you've both died.", warn: true };
        return s.locks ? [move, form, leave] : [form, move, leave];
      }
      return [
        { place: "in", label: "Put it in now", why: "Change the owner's name on the account. You use it exactly as you do today." },
        { place: "out", label: "Leave it out", why: joint ? "Goes to whoever is left, then through court when you've both died." : "Goes through court, unless a form on it names someone.", warn: true },
      ];
    }
    case "lump":
      return [{ place: "out", label: "List the accounts first", why: "Your savings are one total. Each account passes in its own way, so list them to plan them.", warn: true }];
    case "cash": {
      const leave: PlaceOption = { place: "out", label: "Leave it out", why: joint ? "Whoever is left needs money the same day. A short will sends anything left over to the trust." : s.two ? `Name ${other?.name ?? "someone"} on it, so there is money the same day.` : "Goes through court, unless a form on it names someone.", warn: !s.two };
      const move: PlaceOption = { place: "in", label: "Put it in now", why: s.two ? "Fine too, but it makes everyday banking fussier." : "Whoever takes over can pay bills the same day, with no court." };
      return s.two ? [leave, move] : [move, leave];
    }
  }
}

export const placeOf = (t: PlanThing, s: Situation, estate: Estate): PlaceOption => {
  const all = placesFor(t, s);
  return all.find((o) => o.place === estate.plan.places[t.key]) ?? all[0];
};

/* ------------------------------------------------------------------ who */

export interface RoleInfo {
  role: Role;
  title: string;
  why: string;
  /** Who could, `company` included where it can. */
  who: string[];
  /** Null where it is theirs alone to say. */
  suggested: string | null;
  because: string;
}

/** Each job to fill, who could do it, and whom Kumiren would pick for the money ones. */
export function rolesFor(s: Situation, estate: Estate, design: Design): RoleInfo[] {
  const trust = design !== "will";
  const gets = new Set(s.heirs.map((h) => h.id));
  // A child whose age isn't known may be too young: they can be named once it is.
  const adults = estate.relatives.filter((r) => r.relation !== "charity" && !isMinor(r, s.year) && !r.benefits && !(r.birthYear === null && (r.relation === "child" || r.relation === "grandchild")));
  const age = (id: string) => { const b = adults.find((r) => r.id === id)?.birthYear; return b ? s.year - b : null; };
  const byAge = (a: { id: string }, b: { id: string }) => (age(b.id) ?? 0) - (age(a.id) ?? 0);
  const neutral = adults.filter((r) => !gets.has(r.id) && r.relation !== "parent" && r.relation !== "grandchild").sort(byAge);
  const theirs = adults.filter((r) => gets.has(r.id) && (age(r.id) ?? 25) >= 25).sort(byAge);
  const best = [...neutral, ...theirs][0]?.id ?? null;
  const ids = adults.map((r) => r.id);
  const first = estate.plan.roles.first ?? best ?? COMPANY;
  const nextBest = design === "long" ? COMPANY : ([...neutral, ...theirs].find((r) => r.id !== first)?.id ?? COMPANY);
  const next = first === COMPANY ? (best ?? COMPANY) : nextBest;
  const reason = (id: string | null) => (id === COMPANY ? "It never dies, moves or takes sides. It costs more, about 1% a year." : id && gets.has(id) ? s.heirs.length === 1 ? "Old enough, and all of it comes to them." : "Old enough, but they'd be deciding on money they share. Tell the others why." : id ? "They don't inherit, so they can say no to anyone." : "");
  const you = s.two ? "neither of you" : "you";
  const minors = needGuardian(estate, s.year);
  return [
    { role: "first", title: s.two ? "When you've both died" : "When you've died", why: trust ? "Runs the trust: pays the bills, invests, and pays people what the terms allow." : "Settles what you leave: pays the bills and hands everything over. Usually a year or so.", who: [...ids, COMPANY], suggested: best ?? COMPANY, because: reason(best ?? COMPANY) },
    { role: "next", title: "If they can't, or can't go on", why: design === "long" ? "This trust could run for longer than anyone you know will live." : "Everyone needs a backup.", who: [...ids, COMPANY].filter((id) => id !== first), suggested: next === first ? null : next, because: next === first ? "Nobody else you've listed could. Add someone, so there's a second name." : reason(next) },
    { role: "ill", title: `Money, if ${s.two ? "neither of you can manage" : "you can't manage"}`, why: `Pays the bills and looks after what you own while ${you} can${s.two ? "" : "'t"}. Without papers, the family may have to ask a court.`, who: ids, suggested: best, because: reason(best) },
    { role: "health", title: `Health, if ${s.two ? "the other can't speak for you" : "you can't speak for yourself"}`, why: "Speaks to the doctors and says what you'd want.", who: ids, suggested: null, because: "Yours to choose: someone who can speak up, on a bad day." },
    ...(minors.length
      ? [
          { role: "guardian" as const, title: `Who raises ${and(minors.map((r) => r.name.trim() || "your child"))}`, why: "If neither parent can. A court has the last word, and gives your choice great weight.", who: ids, suggested: null, because: "Yours alone to choose. It doesn't have to be the person who looks after the money." },
          { role: "guardianNext" as const, title: "And if they can't", why: "Name someone, not a couple: couples can part.", who: ids.filter((id) => id !== estate.plan.roles.guardian), suggested: null, because: "Yours alone to choose." },
        ]
      : []),
  ];
}

export const roleOf = (info: RoleInfo, estate: Estate): string | null => {
  const chosen = estate.plan.roles[info.role];
  return chosen && info.who.includes(chosen) ? chosen : info.suggested;
};

/** What running it costs a year, as a share: a rule of thumb. */
export const costOf = (id: string | null) => (id === COMPANY ? 0.01 : 0.005);

/* ------------------------------------------------------------------ the terms */

export interface TermOption {
  value: string;
  label: string;
  why: string;
  warn?: boolean;
  /** What the trust would say. */
  says: string;
}
/** What a term is about; they are shown together. */
export type TermGroup = "first" | "shares" | "place" | "later";
export interface Term {
  id: TermId;
  group: TermGroup;
  title: string;
  question: string;
  options: TermOption[];
  suggested: string;
}

/** The years the money to keep a place lasts, and what that takes today. */
export const upkeepFund = (yearly: number, years: number, growth: number) => (years <= 0 ? 0 : growth === 0 ? yearly * years : (yearly * (1 - (1 + growth) ** -years)) / growth);

/** A value they set themselves on What if, said like the others. */
const own = (options: TermOption[], value: string | undefined, make: (n: number) => Omit<TermOption, "value" | "why">): TermOption[] => {
  const n = Number(value);
  return value === undefined || options.some((o) => o.value === value) || !Number.isFinite(n) || n < 0 ? options : [...options, { value, why: "What you tried on What if.", ...make(n) }];
};

/** The terms a plan of this kind has to settle, with a suggestion for each. */
export function termsFor(s: Situation, estate: Estate, design: Design): Term[] {
  if (design === "will") return [];
  const long = design === "long";
  const set = estate.plan.terms;
  const names = heirWords(s);
  const many = s.heirs.length > 1;
  const helped = s.heirs.filter((h) => h.benefits).map((h) => h.name);
  /** Whoever the ordinary terms are for: someone on SSI or Medicaid has their own, unless they've said otherwise. */
  const apart = helped.length > 0 && set.special !== "same";
  const others = s.heirs.filter((h) => !h.charity && !(apart && h.benefits));
  const each = apart && others.length ? `each person except ${and(helped)}` : "each person";
  // Deciding your own payments is only protected within set purposes, so what it is for isn't a question then.
  const extra = set.extra === "own" || set.extra === "alone" ? set.extra : "ask";
  const kept = s.place !== null && placeOf(s.place, s, estate).place === "in" ? s.place : null;
  const cost = estimate(s.upkeep);
  const all: (Term | null)[] = [
    s.two
      ? {
          id: "first", group: "first", title: "What whoever is left gets", question: "What does whoever is left get from the locked part?", suggested: "income",
          options: [
            { value: "income", label: "All the income, and more if they need it", why: `All the income from the locked part, and more for health and living costs. What's left must go to ${names}.${s.married ? " Usually called a marital trust, or QTIP." : ""}`, says: "Hold the share of the first of us to die for whoever is left. Pay them all its income, and more for health and living costs." },
            { value: "all", label: "Everything, with no strings", why: "Then nothing is locked. A new husband or wife, or a new will, could change where it goes.", warn: true, says: "Give whoever is left everything, free of the trust." },
          ],
        }
      : null,
    s.two
      ? {
          id: "gift", group: "first", title: "Something for the family at the first death", question: `${s.heirs.length > 1 ? "Do" : "Does"} ${names} get anything while one of you is still living?`, suggested: "0",
          options: own(
            [
              { value: "0", label: s.two ? "Nothing until you've both died" : "Nothing", why: "The most security for whoever is left.", says: "Give nothing to anyone else until we have both died." },
              { value: "10", label: "10% of the savings", why: "A start, while they can use it.", says: "At the first death, set 10% of our savings aside for the family." },
              { value: "30", label: "30% of the savings", why: "A real share early, and less for whoever is left.", says: "At the first death, set 30% of our savings aside for the family." },
            ],
            set.gift,
            (n) => ({ label: `${n}% of the savings`, says: `At the first death, set ${n}% of our savings aside for the family.` }),
          ),
        }
      : null,
    helped.length
      ? {
          id: "special", group: "shares", title: `How ${and(helped)}'s share is held`, question: `${and(helped)} ${helped.length > 1 ? "get" : "gets"} SSI or Medicaid. Money paid to them can end it. How should their share be held?`, suggested: "special",
          options: [
            { value: "special", label: "In a special needs trust", why: "An independent trustee pays for things that make life better, without ending their benefits. No regular payments.", says: `Hold ${and(helped)}'s share in a special needs trust. Pay for things for them, never money to them.` },
            { value: "same", label: "The same as everyone else", why: "Regular payments, or a share handed over, can end their benefits.", warn: true, says: `Treat ${and(helped)}'s share like everyone else's.` },
          ],
        }
      : null,
    long
      ? {
          id: "pay", group: "shares", title: apart ? `What ${and(others.map((h) => h.name))} ${others.length > 1 ? "are" : "is"} paid every year` : many ? "What each person is paid every year" : `What ${names} is paid every year`, question: "A regular payment from their trust, theirs to spend on anything. How much?", suggested: "4",
          options: own(
            [
              { value: "4", label: "About 4% of it", why: "A real help each year, and still there for decades.", says: `Pay ${each} about 4% of their share every year.` },
              { value: "3", label: "About 3% of it", why: "Likely to outlast them, for their children.", says: `Pay ${each} about 3% of their share every year.` },
              { value: "6", label: "About 6% of it", why: "More now. It shrinks steadily.", warn: true, says: `Pay ${each} about 6% of their share every year.` },
              { value: "none", label: "Nothing regular", why: "They're only paid when they want something. Most flexible, and it can keep growing.", says: `Make no regular payment. Pay ${each} when they ask.` },
            ],
            set.pay,
            (n) => ({ label: `About ${n}% of it`, says: `Pay ${each} about ${n}% of their share every year.` }),
          ),
        }
      : {
          id: "ages", group: "shares", title: "When they own it outright", question: "At what ages is it handed over?", suggested: "25,30,35",
          options: [
            { value: "25,30,35", label: "A third at 25, 30 and 35", why: "A mistake costs a part, not all of it.", says: "Hand over a third at 25, half of the rest at 30, and what is left at 35." },
            { value: "30,35,40", label: "A third at 30, 35 and 40", why: "More time, and more years of cost.", says: "Hand over a third at 30, half of the rest at 35, and what is left at 40." },
            { value: "30", label: "All of it at 30", why: "Simple. One date.", says: "Hand it all over at 30." },
          ],
        },
    long
      ? {
          id: "extra", group: "shares", title: "When they want more than that", question: "A car, a business, a hard year. Who says yes to money beyond the regular payment?", suggested: "ask",
          options: [
            { value: "ask", label: "They ask, and someone independent agrees", why: "They don't have to justify it, and you can say the answer should usually be yes. The strongest protection, because nobody can force a payment.", says: "Pay more when they ask and an independent trustee agrees. We'd like the answer to be yes unless it would harm them." },
            { value: "own", label: "They decide, for health, school, a home and living costs", why: "Nobody to ask. The law protects it only while they keep to those four, so anything else needs someone independent.", says: `Let ${each} pay themselves more for health, education, a home and support. Anything else needs an independent trustee.` },
            { value: "alone", label: "They decide, for any reason", why: "Then it is theirs in all but name, and a divorce or a lawsuit can probably reach it. If this is what you want, the trust that finishes does it with less cost.", warn: true, says: `Let ${each} take as much as they want, at any time.` },
          ],
        }
      : null,
    !long || extra === "ask"
      ? {
          id: "purpose", group: "shares", title: "Whether you say what it's for", question: long ? "Do you want to say what extra money may be used for?" : "Until they own it, do you want to say what it may be used for?", suggested: long ? "open" : "hems",
          options: [
            { value: "open", label: "No. It's their money", why: long ? "They don't have to give a reason. It's just as protected, because someone independent still agrees each payment." : "Whoever runs it decides, with nothing from you to go on.", says: "Nobody has to say what the money is for." },
            { value: "hems", label: "Health, school, a home and living costs", why: long ? "Gives whoever agrees it something to go on, but it can also be a reason to say no." : "Gives whoever runs it something to go on while they're young.", says: "Use it for health, education, a home and support." },
            { value: "list", label: "Only a list you write", why: "Life never matches the list.", warn: true, says: "Pay only for what is on our list." },
          ],
        }
      : null,
    long
      ? {
          id: "invest", group: "shares", title: "Who decides how it's invested", question: "This is only about investing. It doesn't change what they're paid, or how protected it is.", suggested: "them",
          options: [
            { value: "them", label: "They do, from 30", why: "It's their future, and they can hire help. Whoever runs the trust does it until then.", says: `From 30, let ${each} decide how their own share is invested.` },
            { value: "adviser", label: "A professional adviser they can change", why: "No skill needed. Usually costs up to 1% a year more, which isn't in our figures.", says: "Have a professional adviser invest each share. Each person can change who that is." },
            { value: "trustee", label: "Whoever runs the trust", why: "Simple while they're young. They have no say later.", says: "Whoever runs the trust decides how it is invested." },
          ],
        }
      : null,
    long
      ? {
          id: "replace", group: "shares", title: "Who can replace whoever runs it", question: "If the person or company in charge is slow, costly or unfair, who can change them?", suggested: "them",
          options: [
            { value: "them", label: "They can, for someone else independent", why: "They're never stuck with someone. The new one can't be family or someone who works for them, which is what keeps it protected.", says: "Let each person replace whoever runs their share, with someone who isn't related to them and doesn't work for them." },
            { value: "protector", label: "Only the person you name to fix it", why: "Someone else judges whether the complaint is fair. See “Who can fix it later”.", says: "Only our protector can replace whoever runs a share." },
            { value: "court", label: "Only a court", why: "Slow and costly, and it needs a reason.", warn: true, says: "Only a court can replace whoever runs a share." },
          ],
        }
      : null,
    kept
      ? {
          id: "keepFor", group: "place", title: `Money to keep ${kept.called} going`, question: `It costs about ${cost} a year. How long should the money set aside last?`, suggested: "30",
          options: own(
            [
              { value: "30", label: "About 30 years", why: "Long enough for one generation to settle into it.", says: `Set aside enough to run ${kept.called} for about 30 years.` },
              { value: "10", label: "About 10 years", why: "A start. After that they share the cost.", says: `Set aside enough to run ${kept.called} for about 10 years.` },
              { value: "0", label: "Nothing", why: `They find ${cost} a year between them. That's usually where the arguments start.`, warn: true, says: `Whoever uses ${kept.called} pays for it.` },
            ],
            set.keepFor,
            (n) => ({ label: `About ${n} years`, says: `Set aside enough to run ${kept.called} for about ${n} years.` }),
          ),
        }
      : null,
    kept
      ? {
          id: "sell", group: "place", title: `When ${kept.called} can be sold`, question: "What would end it?", suggested: "unused",
          options: [
            { value: "unused", label: many ? "If all agree, or nobody uses it for three years" : "If they choose, or nobody uses it for three years", why: "It's kept for as long as it's loved, and not a day longer.", says: `Sell ${kept.called} if ${many ? "all of them agree" : "they choose to"}, or if nobody has used it for three years.` },
            { value: "all", label: many ? "Only if all agree" : "Only if they choose", why: many ? "One person can block it for good." : "Nothing prompts the question if it's going to ruin.", warn: true, says: `Sell ${kept.called} only if ${many ? "all of them agree" : "they choose to"}.` },
            { value: "any", label: "If anyone wants to", why: "The others get first chance to buy, at a fair price.", says: `Anyone may ask to sell ${kept.label}. The others may buy first, at a fair price.` },
          ],
        }
      : null,
    kept
      ? {
          id: "proceeds", group: "place", title: "Where that money goes", question: `If ${kept.called} is sold, who gets the money?`, suggested: "family",
          options: [
            { value: "family", label: "The family, in the same shares", why: "It follows the rest.", says: "If it is sold, share the money the same way as the rest." },
            { value: "charity", label: "A cause you choose", why: "It ends as a gift in your name, and nobody gains by selling.", says: "If it is sold, give the money to the charity we name." },
            { value: "half", label: "Half and half", why: "A bit of both.", says: "If it is sold, give half to the family and half to the charity we name." },
          ],
        }
      : null,
    {
      id: "child", group: "later", title: "If one of them has died", question: "Who gets the share of someone who died before you?", suggested: "branch",
      options: [
        { value: "branch", label: "Their own children", why: "A grandchild is never left out by accident. With no children, it goes to the others.", says: "If someone has died, give their share to their children, or to the others if they had none." },
        { value: "others", label: "The others", why: "Their children get nothing.", warn: true, says: "If someone has died, share their part among the others, even if they had children." },
      ],
    },
    long
      ? {
          id: "end", group: "later", title: "How it ends", question: "What happens when one of them dies?", suggested: "on",
          options: [
            { value: "on", label: "It carries on for their children", why: "It can close once it's too small to be worth running.", says: "When someone dies, carry on for their children. Close any trust too small to be worth running." },
            { value: "choose", label: "They choose, in their own will", why: "They can leave it to family or a charity, in whatever shares they think right by then. The most say you can give them without losing the protection.", says: "Let each person say in their will which of our family, or which charity, gets what is left. If they don't, carry on for their children." },
            { value: "stop", label: "It's shared out and closed", why: "Their children get it outright.", says: "When someone dies, share what is left among their children and close it." },
          ],
        }
      : null,
    {
      id: "fix", group: "later", title: "Who can fix it later", question: "Laws and families change. Who may adjust it when you can't?", suggested: "protector",
      options: [
        { value: "protector", label: "Someone you name, within limits", why: "Often called a trust protector. They can replace the trustee and update the wording, but never change who benefits.", says: "Name a protector who can replace the trustee and update the wording, but not change who benefits." },
        { value: "court", label: "Only a court", why: "Slow and costly, and it may be 40 years from now.", warn: true, says: "Only a court can change it." },
      ],
    },
  ];
  // With nobody else to pay, the terms about paying are only the special needs trust's own.
  return all.filter((t): t is Term => t !== null && (others.length > 0 || !["ages", "pay", "extra", "purpose", "invest", "replace"].includes(t.id)));
}

export const termOf = (t: Term, estate: Estate): TermOption => t.options.find((o) => o.value === estate.plan.terms[t.id]) ?? t.options.find((o) => o.value === t.suggested)!;
