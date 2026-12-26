import { DRAFT_STATES } from "./estateDrafts.ts";
import { emptyRule, toSettle, trustOf, type Estate, type Route, type Rule, type Will } from "./estate.ts";
import { heirWords, roleOf, rolesFor, termOf, termsFor } from "./estateAdvice.ts";
import { jobs } from "./estateNext.ts";
import { heirsRule, needGuardian, type Design, type PlanThing, type Situation } from "./estatePlan.ts";
import { and, percent, stateName } from "./format.ts";
import type { Household } from "./household.ts";
import { placeOf } from "./rules/placing.ts";

/*
 * Carrying a plan out. A step is done when what is on record agrees with what the plan wants, never because a box was
 * ticked: confirming one writes what they saw into the records (`record`), and it opens again by itself when the records
 * or the plan change. Steps that leave no fact behind (a talk, a meeting) rest on the day they said it happened.
 */

/** What a household has said about a step. */
export interface Progress {
  /** Who does it: a person's id, or "both". */
  who?: string;
  /** The day it should be done by, YYYY-MM-DD. */
  by?: string;
  /** The day it was sent in, and is waiting on someone else. */
  asked?: string;
  /** The day they saw the proof; "" when it was ticked before days were kept. */
  seen?: string;
  /** The plan as it was signed (see planned). */
  as?: string;
}

/** `wait`: something has to come first. `asked`: sent in, not confirmed. `check`: confirmed once, but the records and the plan no longer agree. */
export type StepState = "open" | "wait" | "asked" | "check" | "done";

export interface Step {
  id: string;
  text: string;
  why: string;
  /** Exactly what to do, in order. */
  how: string[];
  /** What shows it is done. */
  proof: string;
  /** The words for having seen it, and for having sent it in when there is a wait. */
  did: string;
  sent?: string;
  /** Where it is settled, when it is settled somewhere else in the app. */
  at?: string;
  /** Settled only there: nothing to confirm here. */
  there?: true;
  /** What confirming it writes down. */
  record?: { routes?: Record<string, Route>; wills?: Record<string, Will> };
  /** Where to say what it really says, when that isn't what the plan wants. */
  facts?: string;
  state: StepState;
  /** What it waits for, or why it is open again. */
  note?: string;
  who: string;
  by: string | null;
  /** The day we suggest, while they have set none. */
  suggested: string;
  asked: string | null;
  seen: string | null;
}
export interface StepGroup {
  title: string;
  note?: string;
  /** Days from starting that its steps are due by, until they say otherwise. */
  days: number;
  steps: Step[];
}

/** The first things whoever is left needs, on Important details (startAsks marks the same ones). */
const STARTING = ["call", "attorney", "originals"];

const anyTrust = (id: string) => (id.startsWith("trust:") ? "trust" : id);
const even = (who: string[], shares?: number[]) => who.map((id, i) => `${anyTrust(id)}:${Math.round(((shares?.[i] ?? 100 / who.length) / (shares?.reduce((a, x) => a + x, 0) ?? 100)) * 1000)}`).sort().join();
/** Two rules that name the same people for the same shares, whichever of their trusts is written. */
export const sameRule = (a: Rule, b: Rule) => even(a.first, a.firstShares) === even(b.first, b.firstShares) && even(a.backup, a.backupShares) === even(b.backup, b.backupShares);
const sameRoute = (a: Route, b: Route) => a.by === b.by && (a.inTrust ?? false) === (b.inTrust ?? false) && (a.by !== "form" || sameRule(a, b));

/** The plan they signed, to tell when it has changed since. */
export function planned(s: Situation, estate: Estate, design: Design): string {
  const runs = rolesFor(s, estate, design).filter((r) => r.role === "first" || r.role === "next").map((r) => roleOf(r, estate));
  return JSON.stringify([design, heirsRule(estate), runs, termsFor(s, estate, design).map((t) => `${t.id}=${termOf(t, estate).value}`)]);
}

/** What each of them will have signed once this plan is. */
function willsFor(s: Situation, estate: Estate, design: Design): Record<string, Will> {
  const heirs = heirsRule(estate);
  const held = design !== "will" || s.heirs.some((h) => h.benefits || (h.age !== null && h.age < 18));
  return Object.fromEntries(s.people.map((p) => {
    const other = s.people.find((x) => x.id !== p.id);
    const rule: Rule = other ? { first: [other.id], backup: heirs.first, ...(heirs.firstShares && { backupShares: heirs.firstShares }) } : heirs;
    return [p.id, { ...emptyRule(), ...rule, document: design === "will" ? "will" : "trust", held }];
  }));
}

const signing = (design: Design) => (design === "will" ? "wills" : "trust");
/** Whether the plan as it stands is signed: they said so, the records say so, and it hasn't changed since. */
export function isSigned(s: Situation, estate: Estate, design: Design): boolean {
  const p = estate.plan.steps[signing(design)];
  if (estate.plan.design === null || p?.seen === undefined) return false;
  const wants = willsFor(s, estate, design);
  return Object.entries(wants).every(([id, w]) => estate.wills[id]?.document === w.document) && (p.as === undefined || p.as === planned(s, estate, design));
}

/** What the plan wants a thing's papers to say, or null when only someone who has seen the attorney's advice can. */
export function wanted(t: PlanThing, s: Situation, estate: Estate, design: Design): Route | null {
  const partner = s.people.find((p) => !t.owners.includes(p.id));
  const heirs = heirsRule(estate);
  // A child, someone on benefits, or someone whose age isn't known shouldn't be named on a form without advice.
  const plain = s.heirs.length > 0 && s.heirs.every((h) => h.charity || (!h.benefits && h.age !== null && h.age >= 18));
  const form = (rule: Rule): Route => ({ ...emptyRule(), ...rule, by: "form" });
  const toHeirs = !plain ? null : partner ? form({ first: [partner.id], backup: heirs.first, ...(heirs.firstShares && { backupShares: heirs.firstShares }) }) : form(heirs);
  if (design === "will") return toHeirs;
  const trust = trustOf(t.owners[0]);
  const place = placeOf(t, s, estate).place;
  if (place === "in") return t.ways.includes("will") ? { by: "will", ...emptyRule(), inTrust: true } : null;
  if (place === "later") return t.ways.includes("owner") ? { by: "owner", ...emptyRule() } : null;
  if (place !== "form" || t.taxed === "hsa") return toHeirs;
  if (t.sort !== "retirement") return form({ first: [trust], backup: [] });
  // A charity is named itself, not through the trust, so a mix takes the attorney's wording.
  if (s.heirs.some((h) => h.charity)) return s.heirs.every((h) => h.charity) ? toHeirs : null;
  return form(partner ? { first: [partner.id], backup: [trust] } : { first: [trust], backup: [] });
}

/** Where a thing is held, to say whom to ask. */
function holder(t: PlanThing, household: Household): string {
  const provider = household.savings.accounts.find((a) => `account:${a.id}` === t.key)?.provider.trim();
  return provider || (t.sort === "policy" ? "the insurer" : t.sort === "retirement" ? "the plan or firm" : t.sort === "cash" ? "the bank" : "the firm");
}

/** What to ask for, what to check, and what proves it, for one thing they own. */
function handle(t: PlanThing, want: Route | null, s: Situation, household: Household, estate: Estate, design: Design): Pick<Step, "how" | "proof" | "did" | "sent"> {
  const at = holder(t, household);
  const name = (id: string) => (id.startsWith("trust:") ? "the trust" : s.people.find((p) => p.id === id)?.name ?? estate.relatives.find((r) => r.id === id)?.name.trim() ?? "someone");
  const share = (who: string[], shares?: number[]) => and(who.map((id, i) => (who.length > 1 ? `${name(id)} ${percent((shares?.[i] ?? 100 / who.length) / (shares?.reduce((a, x) => a + x, 0) ?? 100))}` : `${name(id)}, 100%`)));
  const land = t.sort === "home" || t.sort === "property";
  const place = design === "will" ? "form" : placeOf(t, s, estate).place;
  const caution = design === "will" ? [] : placeOf(t, s, estate).label.startsWith("Ask") ? ["If the attorney says no, stop here, and choose something else on What goes in."] : [];
  const where = stateName(t.state || null);
  if (place === "later")
    return {
      how: ["Find the deed. If you can't, the county's official records office can give you a copy.", "Check that it names you both, as a married couple.", "If it doesn't, ask the attorney before you change anything."],
      proof: "The deed names you both as a married couple.", did: "The deed names us both",
    };
  if (place === "in" && land)
    return {
      how: [...caution, `Ask the attorney who prepares a deed in ${t.state ? where : "the state it stands in"}.`, "Tell the lender and the home insurer before you sign.", "Sign the deed the way the attorney says, then have it recorded with the county.", "Ask the insurer to add the trust to the policy."],
      proof: "A recorded deed, with the county's stamp, names the trustee of your trust as the owner.", did: "The recorded deed names the trust", sent: "The deed is signed, not recorded yet",
    };
  if (place === "in" && (t.sort === "business" || t.sort === "other"))
    return {
      how: t.sort === "business" ? ["Read the business's own agreement: the other owners may have to agree.", "Ask the attorney for an assignment of your share to the trust.", "Sign it, and have the business update its own records."] : [`Sign an assignment that lists ${t.called} and gives it to the trust.`, "If it has a title or registration, have that changed too."],
      proof: t.sort === "business" ? "The business's own records show the trust as the owner of your share." : "A signed assignment lists it, and any title shows the trust.", did: "The papers show the trust as owner",
    };
  if (place === "in")
    return {
      how: [...caution, `Ask ${at} to change the owner of ${t.label} to your trust. This is called retitling: it isn't a sale or a withdrawal.`, "Take the trust's certification, a short page the attorney gives you, and use the trust's full name and date.", "Check that automatic payments and deposits still work."],
      proof: `A statement from ${at} shows the trust as the owner.`, did: "A statement shows the trust as owner", sent: `We've asked ${at}`,
    };
  const joint = t.owners.length > 1 && t.sort !== "policy";
  const names = want
    ? joint
      ? ["Keep both your names on it as owners.", "Name the trust to be paid once you have both died. The attorney gives you its exact name and date."]
      : [`First, called primary: ${share(want.first, want.firstShares)}.`, ...(want.backup.length ? [`Second, called contingent: ${share(want.backup, want.backupShares)}.`] : []), ...([...want.first, ...want.backup].some((id) => id.startsWith("trust:")) ? ["Copy the trust's full name and date from the attorney's papers."] : [])]
    : ["Ask the attorney exactly how to name them: a child, someone on benefits, or a charity beside a person needs its own wording.", "Fill in the form the way they say."];
  const all = want ? and([...want.first, ...want.backup].map(name)) : "whom the attorney said";
  return {
    how: [`Ask ${at} for ${joint ? (t.sort === "cash" ? "its payable-on-death form" : "its transfer-on-death form") : "the beneficiary form"} for ${t.label}. Many can be done online.`, ...names, "Send it in, and ask for written confirmation. A copy of what you sent isn't proof."],
    proof: want ? `${at.charAt(0).toUpperCase()}${at.slice(1)}'s own confirmation names ${all}${want.backup.length ? ", in that order" : ""}.` : `Its own confirmation names ${all}.`,
    did: want ? (joint ? "It names the trust, after us both" : `It names ${[...want.first.length > 2 ? ["everyone it should"] : [and(want.first.map(name))], ...(want.backup.length > 2 ? ["the rest"] : want.backup.length ? [and(want.backup.map(name))] : [])].join(", then ")}`) : "It names whom it should", sent: "We've sent it in",
  };
}

type Draft = Omit<Step, "state" | "who" | "by" | "suggested" | "asked" | "seen" | "note"> & { who?: string; done?: boolean; after?: string };

/** Everything to do for the plan to work, in order. What has nothing to do in it is left out. */
export function stepsFor(s: Situation, household: Household, estate: Estate, design: Design, today = new Date(s.year, 0, 1)): StepGroup[] {
  const trust = design !== "will";
  const label = (key: string) => s.things.find((t) => t.key === key)?.label ?? "";
  const forms = toSettle(s.things, household, estate, s.year).find((x) => x.kind === "form")?.about ?? [];
  const open = rolesFor(s, estate, design).filter((r) => (r.role === "health" || r.role === "guardian") && roleOf(r, estate) === null);
  const minors = needGuardian(estate, s.year);
  const helped = s.heirs.filter((h) => h.benefits).map((h) => h.name);
  const drafts = DRAFT_STATES.some((x) => x === s.state);
  const said = (id: string) => estate.plan.steps[id]?.seen !== undefined;
  const signed = isSigned(s, estate, design);
  const hasTrust = s.people.some((p) => estate.wills[p.id]?.document === "trust");
  const elsewhere = [...new Set(s.elsewhere.map((t) => stateName(t.state)))];

  const signs = (): Draft => ({
    id: signing(design), done: signed, record: { wills: willsFor(s, estate, design) }, facts: "#/things/wills",
    text: trust ? "Sign the trust" : s.two ? "Sign two wills" : "Sign a will",
    why: trust ? (design === "long" ? "A living trust that becomes long-term family trusts." : "A living trust that hands over at the ages you chose.") : `${s.two ? "Everything to each other, then" : "Everything"} to ${heirWords(s)}.${minors.length ? " This is also where you name who raises the children." : ""}`,
    how: [
      "Before you go, read the final papers beside your plan in plain words. Ask about anything that differs.",
      `Check who is in charge, who gets it, ${trust ? "and when" : "and who if they have died"}.`,
      s.state === "FL" ? "Sign with the attorney, two witnesses and a notary, all together." : "Sign the way the attorney says: your state has its own rules on witnesses and a notary.",
      "Say where the originals are, on Important details.",
    ],
    proof: `The signed ${trust ? "trust" : s.two ? "wills say" : "will says"}${trust ? " says" : ""} what your plan does, and you know where the ${trust || !s.two ? "original is" : "originals are"}.`,
    did: s.two ? "We've both signed, and it matches" : "I've signed, and it matches",
  });

  const moving = (things: PlanThing[]) => things.flatMap((t): Draft[] => {
    const option = trust ? placeOf(t, s, estate) : null;
    if (option && !option.todo) return [];
    const want = wanted(t, s, estate, design);
    const id = `move-${t.key}`;
    const naming = want !== null && (want.inTrust === true || [...want.first, ...want.backup].some((x) => x.startsWith("trust:")));
    return [{
      id, text: option?.place === "later" ? `Check the deed to ${t.called}` : option?.place === "in" ? `Move ${t.called} into the trust` : `Send in a new form for ${t.called}`,
      why: option ? (option.place === "later" ? "It stays in both your names for now. Whoever is left moves it into the trust." : option.todo!.why) : `${s.two && t.owners.length === 1 ? `${s.people.find((p) => !t.owners.includes(p.id))?.name} first, then ` : ""}${heirWords(s)}. A new form.`,
      ...handle(t, want, s, household, estate, design),
      who: t.owners.length > 1 ? "both" : t.owners[0],
      ...(want && { record: { routes: { [t.key]: want } } }),
      facts: `#/things/${t.key}`,
      done: want ? t.said && sameRoute(t.route, want) : said(id) && t.route.first.length > 0,
      ...(trust && !hasTrust && (naming || want === null) && { after: "Once the trust is signed" }),
    }];
  });

  const groups: { title: string; note?: string; days: number; steps: Draft[] }[] = [
    {
      title: "Before you sign", days: 7,
      steps: [
        // Once the plan is signed, each of them gets a new form instead.
        ...(forms.length && !signed ? [{ id: "forms", there: true as const, at: `#/things/${forms[0]}`, text: forms.length === 1 ? `Look up who ${label(forms[0])} names` : `Look up who ${forms.length} accounts and policies name`, why: `The form decides, whatever a will says. ${forms.length === 1 ? "" : `${and(forms.slice(0, 3).map(label))}${forms.length > 3 ? ` and ${forms.length - 3} more` : ""}.`}`.trim(), how: ["Sign in to each one, or call, and ask who is named: first, and second.", "Enter each on What you own just as it reads, even if it's wrong. This is done when all of them are in."], proof: "Each is entered from its own page or letter, not from memory.", did: "" }] : []),
        ...open.map((r): Draft => ({ id: `choose-${r.role}`, there: true, at: "#/who", text: r.role === "guardian" ? `Choose who would raise ${and(minors.map((m) => m.name.trim() || "your child"))}` : "Choose who speaks for your health", why: r.because, how: ["Talk it through, and choose one person and a backup."], proof: "They're named on Who runs it.", did: "" })),
        ...jobs(s, estate, design).map((h): Draft => ({ id: `ask-${h.id}`, done: said(`ask-${h.id}`), text: `Talk to ${h.name} before you name them`, why: "They can say no, and it's better to know now.", how: [`Print ${h.name}'s page from Make it real, For the people you name.`, "Go through it together. Ask what would make it hard.", "If they say no, choose someone else on Who runs it."], proof: `${h.name} has read it and said yes.`, did: `${h.name} said yes` })),
      ],
    },
    {
      title: "Sign, with an attorney", days: 60,
      steps: [
        ...(drafts && !signed ? [{ id: "papers", done: said("papers"), at: "#/papers", text: "Read your draft papers", why: "They're written from your answers, for the attorney to check.", how: ["Fill in what's blank.", "Mark anything you don't understand, then print them."], proof: "Nothing is blank, and you know what to ask.", did: s.two ? "We've read them" : "I've read them" }] : []),
        { id: "attorney", done: said("attorney"), text: `Meet an estate attorney ${s.state === "FL" || s.state === "NC" ? `in ${stateName(s.state)}` : "where you live"}`, why: "Nothing here should be signed without one.", how: ["Call two or three, and ask what a plan like yours costs. Ask for a fixed price.", `Send your brief${drafts ? " and draft papers" : ""} before you meet.`, "Go through the questions on the brief, and write down the answers.", ...(elsewhere.length ? [`Ask who handles the deed in ${and(elsewhere)}.`] : [])], proof: "You have a price, answers to your questions, and a day to sign.", did: s.two ? "We've met" : "I've met them", sent: "It's booked" },
        signs(),
        ...(trust ? [{ id: "wills", done: said("wills"), text: s.two ? "Sign two short wills" : "Sign a short will", why: `Anything left out goes to the trust.${minors.length ? " This is also where you name who raises the children." : ""}`, how: ["Sign them on the same day as the trust.", "Check that they leave everything to the trust, by its full name and date."], proof: "They're signed, and you know where the originals are.", did: s.two ? "We've both signed" : "I've signed" }] : []),
        ...(minors.length && s.state === "FL" ? [{ id: "raise", done: said("raise"), text: "Sign the paper on who raises the children, and file it", why: "It counts only once the clerk of the court in your county has it.", how: ["Sign it with two witnesses, both there at the same time.", "Take or send it to the clerk of the court in your county.", "Ask for a stamped copy."], proof: "A copy with the clerk's stamp.", did: "We have the stamped copy", sent: "We've sent it to the clerk" }] : []),
        ...(helped.length ? [{ id: "special", done: said("special"), text: `Set up a special needs trust for ${and(helped)}`, why: "It holds their share without ending their benefits.", how: ["Ask the attorney whether it is part of your papers or separate.", "Tell anyone else who may leave them money to use it too."], proof: `Your signed papers hold ${and(helped)}'s share in it.`, did: "It's in the signed papers" }] : []),
        { id: "powers", done: said("powers"), text: `Sign powers of attorney and health papers${s.two ? ", for each of you" : ""}`, why: "For money and for health. No trust covers retirement accounts or doctors.", how: ["Sign them with the attorney, the way your state asks.", "Give the health papers to your doctor and to whoever is named.", "Ask each bank and firm to accept the power of attorney now, not when it's needed."], proof: "They're signed, and your doctor and banks have copies.", did: "They're signed, and copies are out" },
      ],
    },
    { title: trust ? "Fill the trust" : "Bring the forms up to date", note: trust ? "The step people most often miss. Until it's done, the trust controls nothing." : undefined, days: 90, steps: moving(trust ? s.things.filter((t) => t.sort !== "lump" && t.value > 0) : s.things.filter((t) => t.route.by === "form")) },
    {
      title: "Finish up", days: 120,
      steps: [
        ...(trust ? s.planned.flatMap((t): Draft[] => { const { todo } = placeOf(t, s, estate); const id = `move-${t.key}`; return todo ? [{ id, done: said(id), text: todo.text ?? t.label, why: todo.why, how: ["Ask the attorney, and the lender if there is one, before you make an offer.", "Write down whose names go on the deed."], proof: "You have their answer, and the contract uses those names.", did: s.two ? "We've asked, and we know" : "I've asked, and I know" }] : []; }) : []),
        { id: "tell", done: STARTING.every((k) => (estate.plan.start[k]?.what ?? "").trim() !== ""), there: true, at: "#/details", text: "Say who to call and where things are", why: "Whoever takes over needs to find them without you.", how: ["Fill in the first three on Important details, then print it with the guide.", "Tell the person you'd call first where it's kept."], proof: "Who to call, the attorney and the originals are all filled in.", did: "" },
        { id: "letter", done: said("letter"), there: true, at: "#/letter", text: "Write to your family", why: "Why you did it this way, in your own words. It's the part they'll keep.", how: ["Start with what you most want them to know.", "Show it to the attorney: it shouldn't disagree with the papers."], proof: "You've marked it finished for now.", did: "" },
      ],
    },
  ];
  /** What is on record for a thing, to say why a step marked done isn't. */
  const onRecord = (id: string) => {
    const t = s.things.find((x) => id === `move-${x.key}`);
    if (!t) return id === signing(design) ? "What you own doesn't show it signed" : "nothing on record shows it";
    const says = t.route.by === "owner" ? "stays with whoever is left" : t.route.by === "will" ? "isn't in the trust" : t.route.first.length === 0 ? "has nobody named on its form" : "has other names on its form";
    return `What you own still says ${t.label} ${says}`;
  };
  /** One of them for each errand, turn about, so it is somebody's; both only where it takes both. */
  let turn = 0;
  const errand = (id: string) => (id.startsWith("move-") || id.startsWith("ask-") || id === "tell" ? s.people[turn++ % s.people.length].id : s.two ? "both" : s.people[0].id);
  return groups.filter((g) => g.steps.length > 0).map((g) => ({
    ...g,
    steps: g.steps.map(({ done, after, who, ...d }) => {
      const p = estate.plan.steps[d.id] ?? {};
      const state: StepState = done ? "done" : after ? "wait" : p.seen !== undefined && !d.there ? "check" : p.asked ? "asked" : "open";
      const changed = d.id === signing(design) && p.as !== undefined && p.as !== planned(s, estate, design);
      const note = state === "wait" ? after : state === "check" ? (changed ? "Your plan has changed since you signed. Ask the attorney whether to sign again." : `You marked this done, but ${onRecord(d.id)}. If you have the proof, mark it done again. If not, it still has to be done.`) : undefined;
      return { ...d, state, ...(note && { note }), who: p.who === "both" || s.people.some((x) => x.id === p.who) ? p.who! : who !== undefined && who !== "both" ? who : errand(d.id), by: p.by ?? null, suggested: dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() + g.days)), asked: p.asked ?? null, seen: p.seen ?? null };
    }),
  }));
}

/** Late: past its day, and nothing else holds it up. */
export const isLate = (x: Step, day: string) => x.by !== null && x.by < day && x.state !== "done" && x.state !== "wait";

/** The estate once a step is confirmed on `day`: what they saw is on record, and the day with it. */
export function confirmed(estate: Estate, step: Step, day: string, s: Situation, design: Design): Estate {
  const signs = step.id === signing(design);
  const next = { ...estate, wills: { ...estate.wills, ...step.record?.wills }, routes: { ...estate.routes, ...step.record?.routes } };
  return { ...next, plan: { ...next.plan, steps: { ...next.plan.steps, [step.id]: { ...next.plan.steps[step.id], seen: day, ...(signs && { as: planned(s, next, design) }) } } } };
}

/** Keeps the day suggested for every step that has none. */
export function dated(estate: Estate, groups: StepGroup[]): Estate {
  const steps = { ...estate.plan.steps };
  for (const g of groups) for (const x of g.steps) if (x.by === null && x.state !== "done") steps[x.id] = { ...steps[x.id], by: x.suggested };
  return { ...estate, plan: { ...estate.plan, steps } };
}
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
