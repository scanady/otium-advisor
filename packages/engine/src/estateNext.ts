import { DRAFT_STATES } from "./estateDrafts.ts";
import { estateTaxFree, toSettle, type Estate } from "./estate.ts";
import { and, heirWords, lower, placeOf, roleOf, rolesFor, sharedShield, stateName, termOf, termsFor, type Term } from "./estateAdvice.ts";
import type { Household } from "./household.ts";
import { live, livesTo, usualLife, type Outcome } from "./estateLife.ts";
import { COMPANY, needGuardian, type Design, type Role, type Situation } from "./estatePlan.ts";
import { estimate } from "./format.ts";

/*
 * What follows from a plan: how it compares with the others, what has to be done for it to work, and what only an
 * attorney can answer. The rules are in docs/estate-playbook.md.
 */

export const DESIGNS: readonly Design[] = ["long", "stage", "will"];

/** `good`; `check`: look at this; `costs`: what it asks of you, or fails to do. */
export type Mark = "good" | "check" | "costs";
export interface CompareRow {
  about: string;
  says: Record<Design, { mark: Mark; text: string }>;
}

/** Things a will, or no form, would send through court once nobody is left to keep them. */
const throughCourt = (s: Situation) => s.things.filter((t) => t.sort !== "retirement" && t.sort !== "policy" && !(t.route.by === "form" && t.route.first.length > 0));

/** The same long life on each kind of plan, fact by fact. */
export function compare(s: Situation, estate: Estate, advised?: Design): CompareRow[] {
  const life = { ...usualLife(s), split: true };
  const run = Object.fromEntries(DESIGNS.map((d) => [d, live(s, estate, d, life)])) as Record<Design, Outcome>;
  const again = s.two ? (Object.fromEntries(DESIGNS.map((d) => [d, live(s, estate, d, { ...life, again: true })])) as Record<Design, Outcome>) : null;
  const people = s.heirs.filter((h) => !h.charity);
  const many = people.length > 1;
  const court = throughCourt(s).reduce((a, t) => a + t.value, 0);
  const states = new Set([s.state, ...s.elsewhere.map((t) => t.state)]).size;
  const left = s.people.find((p) => p.id !== life.first)?.name;
  // Someone on SSI or Medicaid can't be paid like the others, whichever plan it is, so what they get is said apart.
  const helped = people.filter((h) => h.benefits);
  const paid = people.filter((h) => !h.benefits);
  const share = (d: Design, of: typeof people) => (of.length ? run[d].gets.filter((g) => of.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0) / of.length : 0);
  const typical = (d: Design) => share(d, paid);
  // The same shares if it all happened now: a plan has to be right for that too, and it is often the larger amount.
  const soon = Object.fromEntries(DESIGNS.map((d) => [d, live(s, estate, d, { ...usualLife(s), y1: 0, y2: 0 })])) as Record<Design, Outcome>;
  const now = (d: Design) => `About ${estimate(soon[d].gets.filter((g) => paid.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0) / Math.max(1, paid.length))}${paid.length > 1 ? " each" : ""}`;
  const whoGets = paid.length > 1 ? (helped.length ? "What everyone else gets" : "What each person gets") : `What ${paid[0]?.name} gets`;
  const eachOf = paid.length > 1 ? " each" : "";
  const amount = (d: Design) => `About ${estimate(typical(d))}${eachOf}`;
  /** Nothing left whichever they choose: no reason to choose, so no row. `asides` says it. */
  const nothing = DESIGNS.every((d) => typical(d) < 1);
  /** Advised to have a will, they want it passed on and finished: outright is what they asked for, and a trust holding it isn't. */
  const outrightIsWanted = advised === "will";
  /** What a kept place takes out of each share, so the figures can be compared. */
  const besides = (d: Design) => (run[d].kept && s.place ? `, plus ${s.place.called}, worth about ${estimate(run[d].place)}${run[d].fund > 1 ? `, and ${estimate(run[d].fund)} to run it` : ""}` : "");
  const youngest = people.filter((h) => !h.benefits && h.age !== null).sort((a, b) => a.age! - b.age!)[0];
  const outright = run.stage.inTrust < run.stage.passed * 0.5;
  /** Protected only while a trust holds it: never by a will, nor once it has been handed over. */
  const held = (d: Design) => d !== "will" && (d === "long" ? estate.plan.terms.extra !== "alone" : !outright);
  const at = (d: Design) =>
    run[d].lostSplit > 1
      ? { mark: "costs" as const, text: `Up to ${estimate(run[d].lostSplit)} at risk, ${d === "long" ? "because they can take it at any time" : "if it's mixed with shared money"}` }
      : held(d)
        ? { mark: "good" as const, text: "Much harder to reach, while it stays in the trust" }
        : { mark: "costs" as const, text: d === "long" ? "Not protected: they can take it at any time" : "Not protected: it's theirs outright" };
  const kept = (d: Design) =>
    run[d].kept ? { mark: "good" as const, text: run[d].fundYears > 0 ? `Kept, with money to run it for ${run[d].fundYears} years` : "Kept, with rules for sharing it" } : { mark: "costs" as const, text: many ? "Any one of them can ask a court to sell it" : "Theirs to sell, or to lose in a divorce" };
  const rows: (CompareRow | false)[] = [
    { about: s.two ? "If one of you is ill" : "If you're ill", says: { will: { mark: "check", text: "Rests on powers of attorney, bank by bank" }, stage: { mark: "good", text: s.two ? "The other carries on the same day" : "Whoever you named takes over the same day" }, long: { mark: "good", text: s.two ? "The other carries on the same day" : "Whoever you named takes over the same day" } } },
    court > 0 && { about: s.two ? "Court, once you've both died" : "Court, once you've died", says: { will: { mark: "costs", text: `${estimate(court)}, at today's values, goes through court${states > 1 ? ", in more than one state" : ""}` }, stage: { mark: "good", text: "Little or none, for what you move in" }, long: { mark: "good", text: "Little or none, for what you move in" } } },
    again !== null && {
      about: `If ${left} marries again, after ${s.people.find((p) => p.id === life.first)!.name} dies at ${s.people.find((p) => p.id === life.first)!.age + life.y1}`,
      says: { will: { mark: "costs", text: "Everything could go elsewhere" }, stage: { mark: again.stage.locked > 0 ? "good" : "costs", text: again.stage.locked > 0 ? `About ${estimate(again.stage.locked)} is locked for ${heirWords(s)}` : "Nothing is locked, as you've set it" }, long: { mark: again.long.locked > 0 ? "good" : "costs", text: again.long.locked > 0 ? `About ${estimate(again.long.locked)} is locked for ${heirWords(s)}` : "Nothing is locked, as you've set it" } },
    },
    s.place !== null && { about: s.place.label, says: { will: kept("will"), stage: kept("stage"), long: kept("long") } },
    helped.length > 0 && {
      about: `What ${and(helped.map((h) => h.name))} get${helped.length > 1 ? "" : "s"}, ${livesTo(s, life)}`,
      says: Object.fromEntries(DESIGNS.map((d) => [d, { mark: "good", text: `About ${estimate(share(d, helped))}${helped.length > 1 ? " each" : ""}, held in a special needs trust so it doesn't end their benefits. No regular payments` }])) as CompareRow["says"],
    },
    paid.length > 0 && {
      about: `${whoGets}, if ${s.two ? "you both" : "you"} died today`,
      says: {
        will: { mark: outrightIsWanted ? "good" : "check", text: `${now("will")}, theirs outright` },
        stage: { mark: soon.stage.inTrust > 1 ? "good" : "check", text: `${now("stage")}, ${soon.stage.inTrust > 1 ? "handed over at the ages you set" : "theirs outright: they're past the ages you set"}` },
        long: { mark: outrightIsWanted ? "check" : "good", text: `${now("long")}, in ${paid.length > 1 ? "their own trust" : "a trust"}` },
      },
    },
    paid.length > 0 && !nothing && {
      about: `${whoGets}, ${livesTo(s, life)}`,
      says: {
        will: { mark: outrightIsWanted ? "good" : "check", text: `${amount("will")}, theirs outright${youngest ? `, ${youngest.name} at about ${youngest.age! + life.y2}` : ""}${s.place ? `. That counts ${s.place.called}` : ""}` },
        stage: { mark: "check", text: `${amount("stage")}, ${outright ? "theirs outright: the ages you set are long past" : "handed over at the ages you set"}${besides("stage")}` },
        long: { mark: outrightIsWanted ? "check" : "good", text: `${amount("long")}, in ${paid.length > 1 ? "their own trust" : "a trust"}${estate.plan.terms.pay === "none" ? ", paid when they ask" : `, paying about ${estimate((typical("long") * (Number(estate.plan.terms.pay) || 4)) / 100)} a year${eachOf}`}${besides("long")}` },
      },
    },
    youngest !== undefined && !nothing && { about: `If ${youngest.name} divorces after that`, says: { will: at("will"), stage: at("stage"), long: at("long") } },
    { about: "What it takes", says: { will: { mark: "good", text: "Least to set up. Most work for the family later" }, stage: { mark: "check", text: "Moving things in now. Then it ends" }, long: { mark: "costs", text: "Moving things in now, then a trustee, costs and tax returns for decades" } } },
  ];
  return rows.filter((r): r is CompareRow => r !== false);
}

/* ------------------------------------------------------------------ to do */

export interface Todo {
  id: string;
  text: string;
  why: string;
  /** Where in the app it is settled, when it is settled here. */
  at?: string;
}
export interface TodoGroup {
  title: string;
  note?: string;
  todos: Todo[];
}

const NO_AGES: Term = { id: "ages", group: "shares", title: "", question: "", suggested: "0", options: [{ value: "0", label: "", why: "", says: "" }] };
const nameIn = (estate: Estate, id: string) => estate.relatives.find((r) => r.id === id)?.name.trim() || "someone with no name yet";

/** Everyone given a job, with the jobs, trust companies left out. */
export function jobs(s: Situation, estate: Estate, design: Design): { id: string; name: string; roles: Role[] }[] {
  const out = new Map<string, Role[]>();
  for (const info of rolesFor(s, estate, design)) {
    const who = roleOf(info, estate);
    if (who && who !== COMPANY) out.set(who, [...(out.get(who) ?? []), info.role]);
  }
  return [...out].map(([id, roles]) => ({ id, name: nameIn(estate, id), roles }));
}

/** What the usual life says about the advice: whether anything is left, and federal estate tax now and by then. */
export function asides(s: Situation, estate: Estate, design: Design): string[] {
  const r = live(s, estate, design, usualLife(s));
  const free = estateTaxFree(s.year);
  const limit = free * (s.two ? 2 : 1) * 0.8;
  const later = r.passed + r.tax + r.fund + (r.kept ? r.place : 0);
  const insured = s.things.some((t) => t.sort === "policy" && t.value > 0) ? ", life insurance included" : "";
  const old = Math.min(...s.people.map((p) => p.age)) + r.life.y2;
  return [
    ...(r.ranOut !== null ? [`${s.two ? "If you both live long lives" : `If you live to ${old}`}, your savings run out first, so this matters most if you die sooner.`] : []),
    s.total > limit
      ? `Ask about federal estate tax first: you'd leave about ${estimate(s.total)} today${insured}, and one person can leave ${estimate(free)} free of it. That could change this advice.`
      : later > limit
        ? `Federal estate tax isn't a reason today, but it could become one: you'd leave about ${estimate(later)} ${livesTo(s, usualLife(s))}, and today's limit is ${estimate(free)} a person. Ask your attorney.`
        : `Not a reason: federal estate tax. You'd leave about ${estimate(s.total)} today${insured}, and one person can leave ${estimate(free)} free of it.`,
  ];
}

/** One life in a sentence: whether the money lasts, for whom, and until when. */
export function answerOf(s: Situation, r: Outcome): { holds: boolean; text: string } {
  const first = s.people.find((p) => p.id === r.life.first)!;
  const left = s.people.find((p) => p.id !== r.life.first);
  const years = (n: number) => `${n} ${n === 1 ? "year" : "years"}`;
  // Beside a freedom plan nothing is cut here, while Kumiren cuts goals as money runs short: said, so the two don't seem to argue.
  const money = (who: string) => (s.money?.own ? `If you spend everything you planned, ${who}` : who.charAt(0).toUpperCase() + who.slice(1));
  if (r.ranOut !== null) {
    if (!left) return { holds: false, text: `${money("the money")} would run out in ${years(r.ranOut)}, at ${first.age + r.ranOut}.` };
    // Running out in the year of the first death is still while both were living.
    if (r.ranOut <= r.life.y1) return { holds: false, text: `${money("the money")} would run out in ${years(r.ranOut)}, while you're both living.` };
    return { holds: false, text: `${money(`${left.name}'s money`)} would run out at ${left.age + r.ranOut}, ${years(r.ranOut - r.life.y1)} after ${first.name} dies.` };
  }
  if (!left) return { holds: true, text: `Your savings would last, with ${estimate(r.savings)} left at ${first.age + r.life.y2}.` };
  // What they control can go long before what is locked for them does.
  const own = r.years.findIndex((y, i) => i > r.life.y1 && i < r.life.y2 && y.own < 1);
  if (own > 0 && r.savings > 1) return { holds: true, text: `${left.name}'s own savings would last to ${left.age + own}. After that the locked part supports them, with ${estimate(r.savings)} left in it at ${left.age + r.life.y2}.` };
  if (r.life.y1 === r.life.y2) return { holds: true, text: `You'd leave ${estimate(r.savings)} in savings.` };
  return { holds: true, text: `${left.name}'s savings would last, with ${estimate(r.savings)} left at ${left.age + r.life.y2}.` };
}

/** What someone should ask themselves before taking a job on: how long it could last comes from the kind of plan. */
export function beforeYes(s: Situation, estate: Estate, design: Design, roles: Role[]): string[] {
  const runs = roles.some((r) => r === "first" || r === "next");
  const last = Math.max(...(termOf(termsFor(s, estate, design).find((t) => t.id === "ages") ?? NO_AGES, estate).value.split(",").map(Number)));
  const youngest = Math.min(...s.heirs.filter((h) => !h.charity && h.age !== null).map((h) => h.age!));
  const wait = Math.max(0, last - youngest);
  return [
    ...(runs && design === "long" ? ["Could you do this for many years? It could last for decades: a few hours in most months, and more at the start. You can hand over to a trust company whenever you need to."] : []),
    ...(runs && design === "stage" ? [`Could you do this until the last share is handed over? ${Number.isFinite(wait) && wait > 0 ? `If it began now, that would be about ${wait} years` : "It may be a year or two"}: a few hours in most months, and more at the start.`] : []),
    ...(runs && design === "will" ? ["Could you find the time? Usually a few hours a week at first, and about a year in all."] : []),
    ...(roles.includes("ill") ? ["Could you look after bills and paperwork for as long as they're ill? It can be months, or years."] : []),
    ...(roles.includes("health") ? ["Could you speak up for what they'd want, even if you'd choose differently? You'd need to be easy to reach."] : []),
    ...(roles.some((r) => r === "guardian" || r === "guardianNext") ? ["Could you give a child a home until they're grown, and would everyone you live with agree?"] : []),
    ...(runs || roles.includes("ill") ? ["Would you keep careful records, and keep their money apart from yours?"] : []),
    ...(runs && s.heirs.some((h) => h.benefits) ? [`${and(s.heirs.filter((h) => h.benefits).map((h) => h.name))}'s share has strict rules, because of SSI or Medicaid. You'd pay for things for them, and never give them money. Would you use a specialist for it?`] : []),
    "Could you work with the others they've named?",
  ];
}

/** Everything to do for the plan to work, in order. What has nothing to do in it is left out. */
export function todosFor(s: Situation, household: Household, estate: Estate, design: Design): TodoGroup[] {
  const trust = design !== "will";
  const settle = toSettle(s.things, household, estate, s.year);
  const forms = settle.find((x) => x.kind === "form")?.about ?? [];
  const label = (key: string) => s.things.find((t) => t.key === key)?.label ?? "";
  const open = rolesFor(s, estate, design).filter((r) => (r.role === "health" || r.role === "guardian") && roleOf(r, estate) === null);
  const helpers = jobs(s, estate, design);
  const minors = needGuardian(estate, s.year);
  const helped = s.heirs.filter((h) => h.benefits).map((h) => h.name);
  const where = (key: string) => { const t = s.things.find((x) => x.key === key)!; return placeOf(t, s, estate); };
  const put = trust ? s.things.filter((t) => t.sort !== "lump" && t.value > 0) : [];
  const wills = s.two ? "Two" : "A";
  const groups: TodoGroup[] = [
    {
      title: "This week",
      todos: [
        ...(forms.length ? [{ id: "forms", text: forms.length === 1 ? `Look up who ${label(forms[0])} names` : `Look up who ${forms.length} accounts and policies name`, why: `The form decides, whatever a will says. ${forms.length === 1 ? "" : `${and(forms.slice(0, 3).map(label))}${forms.length > 3 ? ` and ${forms.length - 3} more` : ""}.`}`.trim(), at: `#/things/${forms[0]}` }] : []),
        ...open.map((r) => ({ id: `choose-${r.role}`, text: r.role === "guardian" ? `Choose who would raise ${and(minors.map((m) => m.name.trim() || "your child"))}` : "Choose who speaks for your health", why: r.because, at: "#/who" })),
        ...helpers.map((h) => ({ id: `ask-${h.id}`, text: `Talk to ${h.name} before you name them`, why: "Give them their page first. They can say no." })),
      ],
    },
    {
      title: "Sign, with an attorney",
      todos: [
        ...(DRAFT_STATES.some((x) => x === s.state) && !estate.plan.done.includes("wills") ? [{ id: "papers", text: "Read your draft papers", why: "They're written from your answers. Fill in what's blank, and print them for the attorney to check.", at: "#/papers" }] : []),
        { id: "attorney", text: `Meet an estate attorney ${s.state === "FL" || s.state === "NC" ? `in ${stateName(s.state)}` : "where you live"}`, why: `Bring your brief${DRAFT_STATES.some((x) => x === s.state) ? " and your draft papers" : ""}. Ask for a fixed price${s.elsewhere.length ? `, and who handles the deed in ${and([...new Set(s.elsewhere.map((t) => stateName(t.state)))])}` : ""}.` },
        ...(trust ? [{ id: "trust", text: "The trust", why: design === "long" ? "A living trust that becomes long-term family trusts." : "A living trust that hands over at the ages you chose." }] : []),
        { id: "wills", text: trust ? `${wills} short will${s.two ? "s" : ""}` : `${wills} will${s.two ? "s" : ""}`, why: `${trust ? "Anything you forgot goes to the trust." : `${s.two ? "Everything to each other, then" : "Everything"} to ${heirWords(s)}.`}${minors.length ? " This is also where you name who raises the children." : ""}` },
        ...(minors.length && s.state === "FL" ? [{ id: "raise", text: "The paper on who raises the children, then file it", why: "It counts only once the clerk of the court in your county has it." }] : []),
        ...(helped.length ? [{ id: "special", text: `A special needs trust for ${and(helped)}`, why: "It holds their share without ending their benefits. It can be part of the same documents." }] : []),
        { id: "powers", text: `Powers of attorney and health papers${s.two ? ", for each of you" : ""}`, why: "For money and for health. No trust covers retirement accounts or doctors." },
      ],
    },
    {
      title: trust ? "Fill the trust" : "Bring the forms up to date",
      note: trust ? "The step people most often miss. Until it's done, the trust controls nothing." : undefined,
      todos: trust
        ? put.flatMap((t) => {
            const o = where(t.key);
            if (o.place === "in" && !o.warn) return [{ id: `move-${t.key}`, text: t.label, why: t.sort === "property" || t.sort === "home" ? `A new deed, recorded where it stands. Tell the lender and the insurer.` : t.sort === "business" ? "Assign your share, once its own agreement allows it." : t.sort === "other" ? "A signed list that assigns it to the trust." : sharedShield(t, s) ? "Ask the attorney first: moving it may end its protection from what only one of you owes. Then ask the firm to change the owner to the trust." : "Ask the bank or firm to change the owner to the trust." }];
            if (o.place === "form") return [{ id: `move-${t.key}`, text: t.label, why: `${o.label}. A new form, not a transfer.` }];
            return o.place === "later" ? [{ id: `move-${t.key}`, text: t.label, why: "Nothing now. Leave a note: whoever is left moves it in." }] : [];
          })
        : s.things.filter((t) => t.route.by === "form").map((t) => ({ id: `move-${t.key}`, text: t.label, why: `${s.two && t.owners.length === 1 ? `Name ${s.people.find((p) => !t.owners.includes(p.id))?.name}, then ` : "Name "}${heirWords(s)}. Add a backup.` })),
    },
    {
      title: "Then",
      todos: [
        ...(trust ? s.planned.filter((t) => placeOf(t, s, estate).place === "in").map((t) => ({ id: `move-${t.key}`, text: `When you buy ${t.called}, buy it in the trust's name`, why: "It saves a second deed. Ask the lender first, if there is one." })) : []),
        { id: "tell", text: "Say who to call and where things are, then print the guide", why: "Whoever takes over needs to find them without you, and to know what to do first.", at: "#/details" },
        { id: "letter", text: "Write to your family", why: "Why you did it this way, in your own words. It's the part they'll keep.", at: "#/letter" },
      ],
    },
  ];
  return groups.filter((g) => g.todos.length > 0);
}

/* ------------------------------------------------------------------ the attorney */

/** What only an attorney can answer about this plan. */
export function questionsFor(s: Situation, estate: Estate, design: Design): string[] {
  const trust = design !== "will";
  const home = s.things.find((t) => t.sort === "home");
  const has = (sort: string) => s.things.some((t) => t.sort === sort);
  const keptIn = s.place !== null && trust && placeOf(s.place, s, estate).place === "in";
  return [
    ...(home && s.state === "FL" ? [s.married ? "Our home is in Florida. When and how can it go into the trust, and does either of us have to sign away a right first?" : "My home is in Florida. How do I keep its homestead protection and tax cap?"] : home && s.married ? ["Do we lose any protection from creditors by moving our home into a trust?"] : []),
    ...(trust && s.two && s.married && (estate.plan.terms.first ?? "income") === "income" ? ["When the first of us dies, does a marital trust fit? Which election or tax return does it need?"] : []),
    ...(trust && s.two && keptIn ? [`Can the trust be divided by value at the first death, so that ${s.place!.called} is in the locked part?`] : []),
    ...(trust && s.two && !s.married ? ["We aren't married. What does each of us lose by law, and what must be in writing?"] : []),
    ...(estate.plan.blended ? ["There are children from another relationship. How do we make sure each side is treated as we intend?"] : []),
    ...(trust && s.things.some((t) => sharedShield(t, s)) ? [`We own ${and(s.things.filter((t) => sharedShield(t, s)).map((t) => t.called))} together as a married couple. Would moving ${s.things.filter((t) => sharedShield(t, s)).length > 1 ? "them" : "it"} into the trust lose the protection from what only one of us owes, and is there a better way?`] : []),
    ...(trust && has("retirement") ? ["How should the trust be named on retirement accounts, when most of it must come out within 10 years?"] : []),
    ...(s.elsewhere.length ? [trust ? `Who prepares and records the deed in ${and([...new Set(s.elsewhere.map((t) => stateName(t.state)))])}?` : `Is there a simple way to keep ${and(s.elsewhere.map((t) => t.label))} out of a second court?`] : []),
    ...(has("business") ? ["What does the business's own agreement say about a trust owning a share, and about my death?"] : []),
    ...(s.heirs.some((h) => h.benefits) ? [`How should the special needs trust for ${and(s.heirs.filter((h) => h.benefits).map((h) => h.name))} be written?`] : []),
    ...(design === "long" ? ["How much can each person decide about their own share (payments, investing, replacing the trustee) before it stops being protected?", "How long may it run, and which state's law should govern it?"] : []),
    ...(asides(s, estate, design).some((a) => /could become one|tax first/.test(a)) ? ["Could federal estate tax reach us if this grows for decades, and what would you change now?"] : []),
    "What have we missed?",
  ];
}

/* ------------------------------------------------------------------ the letter */

/** Something worth saying to the family, and a first sentence to make their own. */
export interface LetterTopic {
  id: string;
  title: string;
  /** What to think about. */
  think: string;
  start: string;
}

/** What to write about, from what this plan would leave people wondering. `design` is null while there is no plan to explain. */
export function letterTopics(s: Situation, estate: Estate, design: Design | null): LetterTopic[] {
  const [we, We, our] = s.two ? ["we", "We", "Our"] : ["I", "I", "My"];
  const people = s.heirs.filter((h) => !h.charity);
  const terms = design ? termsFor(s, estate, design) : [];
  const ages = terms.find((t) => t.id === "ages");
  const first = design ? roleOf(rolesFor(s, estate, design)[0], estate) : null;
  const helped = people.filter((h) => h.benefits).map((h) => h.name);
  const uneven = people.some((h) => Math.abs(h.share - people[0].share) > 0.001);
  const why =
    design === "long"
      ? `${We} put this in a trust for you. That isn't about whether ${we} trust you. It's so that a divorce, a lawsuit or one bad year can't undo it.`
      : design === "stage" && ages
        ? `Your share will be yours in time: ${lower(termOf(ages, estate).label)}. That isn't about whether ${we} trust you. It's so that one bad year can't undo it all.`
        : design === "will"
          ? `${We} kept this simple on purpose, so that you could get on with your lives.`
          : null;
  return [
    { id: "love", title: "What you want them to know", think: "Start here. If they only read one paragraph, which should it be?", start: `What ${we} most want you to know is ` },
    ...(why ? [{ id: "why", title: "Why you did it this way", think: "People often mind a surprise more than the decision. A reason leaves less to argue about.", start: why }] : []),
    ...(uneven ? [{ id: "uneven", title: "Why the shares are different", think: "They will notice. Tell them why yourself, so nobody has to guess, or blame each other.", start: `You'll see that ${we} didn't divide things equally. ${We} did that because ` }] : []),
    ...(helped.length ? [{ id: "helped", title: `Why ${and(helped)}'s share is held`, think: "The others may think it's unfair, or that they have to look after it.", start: `${and(helped)}'s share is held in a separate trust so that it doesn't end the help they already get. ` }] : []),
    ...(first && first !== COMPANY ? [{ id: "charge", title: `Why you chose ${nameIn(estate, first)}`, think: "Whoever is in charge will have to say no to someone. Your backing makes that easier.", start: `${We} asked ${nameIn(estate, first)} to take charge because ` }] : []),
    ...(s.place ? [{ id: "place", title: `What ${s.place.called} means to you`, think: "And whether it's all right to let it go one day. Without that, they may keep it out of guilt.", start: `${We} hope you'll enjoy ${s.place.called} for as long as it brings you together. If the day comes when it doesn't, it's all right to let it go. ` }] : []),
    { id: "hope", title: "What you hope they'll do with it", think: "Hopes, not rules. A home, time with their children, something brave.", start: `If ${we} could choose what this makes possible for you, it would be ` },
    { id: "learned", title: "What you'd pass on besides money", think: "A story, something you got wrong, what got you through a hard time.", start: `Something ${we} learned the hard way is ` },
    { id: "each", title: people.length > 1 ? "Something for each of them" : "Something only they would know", think: people.length > 1 ? "A line or two each. About the same length: they will compare." : "A memory of the two of you says more than advice.", start: people.length > 0 ? people.map((h) => `${h.name}, `).join("\n\n") : "I remember " },
    { id: "days", title: "The first few days", think: "Who to call first, and where the papers are. Say that nothing has to be decided quickly.", start: `Nothing has to be decided this week. ${first && first !== COMPANY ? `Start by calling ${nameIn(estate, first)}. ` : ""}${our} papers are in ` },
    { id: "thanks", title: "Anything left unsaid", think: `Thanks, an apology, or something they've never asked about.`, start: `One thing ${we} never said often enough is ` },
  ];
}

/** How to write it, and what to leave out of it. */
export const LETTER_ADVICE = {
  why: "Your documents say what happens. They can't say why, or how you felt about anyone. When people are grieving, they fill that silence with guesses, and guesses are where families fall out. This is also the one page they're likely to read again.",
  how: ["Write the way you talk. A plain page beats a perfect one you never finish.", "Do one part now and come back. It saves as you type.", "Think about giving it to them now. You'd get to hear what they say."],
  avoid: ["Passwords and account numbers. It will be copied and passed around.", "Anything that disagrees with your documents. The letter isn't binding, but it can start an argument. Show it to your attorney.", "Blame, or a last word in an old argument. They can't answer you."],
};

/* ------------------------------------------------------------------ later */

/** What a change in life touches, and where to look. */
export const CHANGES: { id: string; label: string; does: string[]; at: string }[] = [
  { id: "birth", label: "A child or grandchild is born", does: ["Add them to People.", "Check who raises them, and who looks after their money."], at: "#/people" },
  { id: "marriage", label: "Someone marries or divorces", does: ["If it's one of you, every document and form needs another look, at once.", "If it's someone it goes to, check how their share is held."], at: "#/terms" },
  { id: "move", label: "We're moving to another state", does: ["Have an attorney there read everything. Rules on homes, wills and health papers differ."], at: "#/advice" },
  { id: "role", label: "Someone we named can't do it", does: ["Move the backup up, and name a new one.", "Give them their page and ask them."], at: "#/who" },
  { id: "account", label: "We opened, moved or bought something", does: ["A new account starts with a blank form. Name someone on the first day, or put it in the trust."], at: "#/in" },
  { id: "death", label: "Someone has died", does: ["Take a few days. Almost nothing here is due today.", "If it's one of you, call the attorney before moving any money.", "If it's someone you named, choose again."], at: "#/after" },
];
