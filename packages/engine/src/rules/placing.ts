import type { Estate } from "../estate.ts";
import type { Place, PlanThing, Situation } from "../estatePlan.ts";
import { and, estimate, stateName } from "../format.ts";
import type { FactId } from "./facts.ts";

/*
 * Where each thing goes in a plan with a trust. The one home for this advice: What goes in, the to-do list, the attorney's
 * questions and the drafted papers all read it here, so they can't disagree. A rule says when it applies, what it suggests
 * first, which plainer rule it takes the place of, and the facts it rests on. docs/estate-rules.md is printed from it.
 */

/** What a drafted paper fills in. */
export interface PaperWords {
  /** The trustees, as a beneficiary: with a capital and without. */
  to: string;
  lower: string;
  /** The trustees, as an owner. */
  title: string;
  /** Both of them, as a married couple who own as one. */
  couple: string;
  full: (id: string) => string;
  /** Someone who isn't a charity shares in it. */
  people: boolean;
  charity: boolean;
}
export interface PlaceOption {
  place: Place;
  label: string;
  why: string;
  /** Said as a warning. */
  warn?: boolean;
  /** Its line on the to-do list; absent when there is nothing to do. */
  todo?: { text?: string; why: string };
  /** What the drafted paper on filling the trust says to do. */
  paper?: (w: PaperWords) => PaperSays;
}
/** Read with a form in the other hand: the act, then the exact words for it, then why, which can wait. */
export interface PaperSays {
  do: string;
  /** What has to be settled with the attorney before doing it. */
  first?: string;
  words?: string;
  /** What the words are for; the new owner's name unless said. */
  as?: string;
  note?: string;
}
export interface PlacingRule {
  id: string;
  /** In one line, for whoever reviews it. */
  says: string;
  /** Plainer rules it takes the place of when both apply. */
  over?: string[];
  rests: FactId[];
  when: (t: PlanThing, s: Situation) => boolean;
  /** The suggestion first. */
  options: (t: PlanThing, s: Situation) => [PlaceOption, ...PlaceOption[]];
  /** What only an attorney can answer about the things it covers; null when nothing. */
  ask?: (things: PlanThing[], s: Situation, trust: boolean) => string | null;
}

const joint = (t: PlanThing) => t.owners.length > 1;
/** Owned by the two of them, married to each other. */
const couple = (t: PlanThing, s: Situation) => s.married && joint(t);
const planned = (t: PlanThing, s: Situation) => s.planned.includes(t);
const land = (t: PlanThing) => t.sort === "home" || t.sort === "property";
const partner = (t: PlanThing, s: Situation) => s.people.find((p) => !t.owners.includes(p.id));
const them = (things: PlanThing[]) => (things.length > 1 ? "them" : "it");
const kept = (t: PlanThing, s: Situation) => (t === s.place ? " Your rules for keeping it apply." : "");
const noCourt = (t: PlanThing, s: Situation) => (s.elsewhere.includes(t) ? ` No court process in ${stateName(t.state)}.` : " No court process for it.");

const FL_RISK = "Owned by a married couple in Florida, it's protected from most of what only one of you owes. Moving it into the trust may end that: courts disagree.";
const NO_STATE = "No state is saved for it. Florida and North Carolina each protect what a married couple owns together in their own way.";
const FL_LEFT = "with a husband or wife, or a child under 18, Florida decides who gets this home when you die, whatever the trust says, and a husband or wife has to sign the deed.";
/** Whether Florida limits who a home owned this way can be left to, as far as the plan knows. */
const limited = (s: Situation) => s.married || s.heirs.some((h) => h.age !== null && h.age < 18);
const JOINT_KEPT = "Owned that way it is protected from what only one of you owes. Florida's courts disagree about whether that lasts once it is moved into a trust.";
const DEED = "A new deed, recorded where it stands. Tell the lender and the insurer.";
const DEEDED = "Have an attorney in the state it stands in write a new deed to the trust.";
const SECOND = "For the second name, write exactly";
const EXACTLY = "Write exactly";
const TELL = "Tell the lender and the insurer first.";
const ONLY_AGREED = "Only once the attorney agrees.";
const leaveOut = (t: PlanThing, s: Situation): PlaceOption => ({ place: "out", label: "Leave it out", why: t === s.place ? "Whoever inherits owns it outright and can sell it or leave it to anyone. Your rules for keeping it don't apply." : "Goes through court, and none of your rules apply to it.", warn: true });
const leaveJoint: PlaceOption = { place: "out", label: "Leave it out", why: "Goes to whoever is left, then through court when you've both died.", warn: true };
const inNames: PlaceOption = { place: "out", label: "Buy it in your own names", why: "Then it needs a new deed later, or it goes through court.", warn: true };
const buyInTrust = (t: PlanThing, why: string): PlaceOption => ({ place: "in", label: "Buy it in the trust's name", why, todo: { text: `When you buy ${t.called}, buy it in the trust's name`, why: "It saves a second deed. Ask the lender first, if there is one." } });
/** Once the trust owns it, whoever is told to change the owner. */
const RETITLE = "Ask the bank or firm to change the owner to the trust.";
const retitled = (w: PaperWords): PaperSays => ({ do: "Ask the bank or firm to change its owner to the trust.", words: w.title, note: "You use it just as before, under the same Social Security number." });
const askThenRetitle = (w: PaperWords, locks: boolean): PaperSays => ({ do: "Ask the attorney first. If they agree, ask the bank or firm to change its owner to the trust.", words: w.title, note: `${FL_RISK}${locks ? " Left in both names, none of it would be locked when the first of you dies. The attorney should weigh one against the other." : ""}` });

export const PLACING: PlacingRule[] = [
  /* ---- bought later */
  {
    id: "planned",
    says: "Something they plan to buy: buy it in the trust's name.",
    rests: ["courtWithout", "onlyInside", "tellLender"],
    when: planned,
    options: (t, s) => [buyInTrust(t, `It isn't yours yet. Buying it in the trust's name saves a second deed later${s.elsewhere.includes(t) ? `, and a court process in ${stateName(t.state)}` : ""}. Ask the lender first, if there is one.`), inNames],
  },
  {
    id: "planned-fl",
    says: "Real estate a married couple plans to buy in Florida: ask, then buy it in the trust's name.",
    over: ["planned"],
    rests: ["flCouple", "flShield", "flShieldInTrust", "courtWithout"],
    when: (t, s) => planned(t, s) && couple(t, s) && t.sort === "property" && t.state === "FL",
    options: (t) => [
      { place: "in", label: "Ask, then the trust's name", why: "Buying it in the trust's name saves a second deed and a court process. But owned by the two of you, it would be protected from what only one of you owes, and courts disagree about whether that holds in a trust. Ask your attorney before you sign.", todo: { text: `Before you buy ${t.called}, ask whose name to buy it in`, why: "The trust's name saves a second deed. Both your names may protect it better." } },
      inNames,
    ],
  },
  {
    id: "planned-nc",
    says: "Real estate a married couple plans to buy in North Carolina: ask whether to buy it in both names first, then deed it to the trust.",
    over: ["planned"],
    rests: ["ncShield", "ncShieldInTrust", "ncBoughtInTrust", "tellLender"],
    when: (t, s) => planned(t, s) && couple(t, s) && land(t) && t.state === "NC",
    options: (t) => [
      { place: "in", label: "Both names, then deed it in", why: "Ask your attorney whether to buy it in both your names first. North Carolina protects what a married couple owns from what only one of you owes, and keeps doing so after you deed it to your trust. We found nothing that says so for a place bought in the trust's name.", todo: { text: `Before you buy ${t.called}, ask whether to buy it in both your names, then deed it to the trust`, why: "It takes a second deed, and may keep a protection North Carolina gives married couples. Ask the lender too." } },
      inNames,
    ],
    ask: (things) => `We plan to buy ${and(things.map((t) => t.called))} in North Carolina. Should we buy ${them(things)} in both our names and then deed ${them(things)} to the trust, to keep the protection in G.S. 41-65?`,
  },
  {
    id: "planned-unknown",
    says: "Real estate a married couple plans to buy, with no state given: say so, and ask whose name to buy it in.",
    over: ["planned"],
    rests: ["flShield", "flShieldInTrust", "ncShield", "ncShieldInTrust", "ncBoughtInTrust", "courtWithout"],
    when: (t, s) => planned(t, s) && couple(t, s) && land(t) && t.state === "",
    options: (t) => [
      { place: "in", label: "Ask, then the trust's name", why: `Buying it in the trust's name saves a second deed. ${NO_STATE} Ask your attorney whose name to buy it in before you sign.`, todo: { text: `Before you buy ${t.called}, ask whose name to buy it in`, why: "The trust's name saves a second deed. Both your names may protect it better, depending on the state." } },
      inNames,
    ],
    ask: (things) => `We plan to buy ${and(things.map((t) => t.called))}. In that state, whose name should we buy ${them(things)} in: the trust's, or both of ours first?`,
  },
  {
    id: "planned-home-fl",
    says: "The Florida home a married couple plans to live in next: buy it in both names, like the one they live in now.",
    over: ["planned"],
    rests: ["flCouple", "flShield", "flHomeLeft", "flHomeTax"],
    when: (t, s) => planned(t, s) && couple(t, s) && t.sort === "home" && t.state === "FL",
    options: (t) => [
      { place: "later", label: "Buy it in both your names", why: "Like the home you live in now: it passes to the other automatically, and owning it as a married couple protects it from what only one of you owes. Whoever is left then moves it in.", todo: { text: `When you buy ${t.called}, buy it in both your names, as a married couple`, why: "It passes to whoever is left, who then moves it into the trust." } },
      { ...buyInTrust(t, "Possible, but Florida limits who a married person can leave a home to. Only on your attorney's advice."), warn: true },
    ],
  },

  /* ---- a home, and other land */
  {
    id: "home",
    says: "A home: put it in now, by a new deed.",
    rests: ["courtWithout", "tellLender"],
    when: (t, s) => t.sort === "home" && !planned(t, s),
    options: (t, s) => [
      { place: "in", label: "Put it in now", why: `A new deed. No court process for it later.${couple(t, s) ? " Ask first how to keep the protection from creditors that married owners can have." : ""}`, todo: { why: DEED }, paper: (w) => ({ do: DEEDED, words: w.title, note: TELL }) },
      s.two && joint(t) ? { ...leaveJoint, why: "Passes to the other, then goes through court when you've both died." } : { place: "out", label: "Leave it out", why: "Goes through court before anyone gets it.", warn: true },
    ],
    ask: (things, s) => (s.married && things.some(joint) ? "Do we lose any protection from creditors by moving our home into a trust?" : null),
  },
  {
    id: "home-fl",
    says: "A Florida home owned any other way: put it in now, with a deed worded to keep the homestead protections. Married, or with a child under 18: ask first.",
    over: ["home"],
    rests: ["flHomeTax", "homeForLife", "flHomeLeft", "courtWithout"],
    when: (t, s) => t.sort === "home" && !planned(t, s) && t.state === "FL",
    options: (t, s) => [
      limited(s)
        ? { place: "in", label: "Ask, then put it in", why: `A new deed. No court process for it later. But ask first: ${FL_LEFT} Ask how to keep the homestead protection and tax cap too.`, todo: { why: `Ask the attorney first: ${FL_LEFT} ${DEED}` }, paper: () => ({ do: "Ask the attorney before you sign a deed.", note: `Here is why: ${FL_LEFT} If they agree, the deed has to be worded to keep Florida's homestead protection and tax cap. ${TELL}` }) }
        : { place: "in", label: "Put it in now", why: "A new deed. No court process for it later. Ask how to keep Florida's homestead protection and tax cap.", todo: { why: DEED }, paper: () => ({ do: "Have an attorney write a new deed to the trust.", note: `It has to be worded to keep Florida's homestead protection and tax cap. ${TELL}` }) },
      s.two && joint(t) ? { ...leaveJoint, why: "Passes to the other, then goes through court when you've both died." } : { place: "out", label: "Leave it out", why: "Goes through court before anyone gets it.", warn: true },
    ],
    ask: (_, s) => `${s.two ? "Our" : "My"} home is in Florida. How do ${s.two ? "we" : "I"} keep its homestead protection and tax cap?`,
  },
  {
    id: "home-fl-couple",
    says: "A Florida home a married couple owns together: leave it, and whoever is left moves it in.",
    over: ["home", "home-fl"],
    rests: ["flCouple", "flShield", "flHomeLeft"],
    when: (t, s) => t.sort === "home" && !planned(t, s) && couple(t, s) && t.state === "FL",
    options: () => [
      {
        place: "later", label: "Later, by whoever is left", why: "It passes to the other automatically, and owning it as a married couple protects it from one person's creditors. Whoever is left then moves it in.", todo: { why: "Nothing now. Leave a note: whoever is left moves it in." },
        paper: () => ({ do: "Leave it as it is, in both your names.", note: "It passes to whoever is left, and owning it as a married couple protects it from what only one of you owes. Whoever is left then has an attorney deed it to the trust. Do that soon: left to a will, it goes through court, and people you owe may be able to reach it." }),
      },
      { place: "in", label: "Put it in now", why: "Possible, but Florida limits who a married person can leave a home to. Only on your attorney's advice.", warn: true, todo: { why: `${ONLY_AGREED} ${DEED}` }, paper: (w) => ({ do: "Only if the attorney agrees, have them write a new deed to the trust.", words: w.title, note: "Florida limits who a married person can leave a home to." }) },
    ],
    ask: () => "Our home is in Florida. When and how can it go into the trust, and does either of us have to sign away a right first?",
  },
  {
    id: "property",
    says: "Real estate that isn't their home: put it in now, by a new deed.",
    rests: ["courtWithout", "onlyInside", "tellLender"],
    when: (t, s) => t.sort === "property" && !planned(t, s),
    options: (t, s) => [
      { place: "in", label: "Put it in now", why: `A new deed.${noCourt(t, s)}${kept(t, s)}`, todo: { why: DEED }, paper: (w) => ({ do: DEEDED, words: w.title, note: `${TELL}${couple(t, s) ? " Ask whether the deed gives up protection you have as a married couple." : ""}` }) },
      leaveOut(t, s),
    ],
  },
  {
    id: "property-fl",
    says: "Real estate a married couple owns together in Florida, other than their home: ask, then put it in.",
    over: ["property"],
    rests: ["flCouple", "flShield", "flShieldInTrust", "courtWithout", "onlyInside"],
    when: (t, s) => t.sort === "property" && !planned(t, s) && couple(t, s) && t.state === "FL",
    options: (t, s) => [
      { place: "in", label: "Ask, then put it in", why: `A new deed.${noCourt(t, s)}${kept(t, s)} But ask your attorney before you sign it. ${FL_RISK}`, todo: { why: `Ask the attorney first: a deed to the trust may end its protection from what only one of you owes. ${DEED}` }, paper: (w) => ({ do: "Ask the attorney first. If they agree, have them write a new deed to the trust.", words: w.title, note: `${FL_RISK} ${TELL}` }) },
      leaveOut(t, s),
    ],
    ask: (things, _, trust) => (trust ? `We own ${and(things.map((t) => t.called))} in Florida together as a married couple. Would a deed to the trust lose the protection from what only one of us owes?` : null),
  },
  {
    id: "land-nc",
    says: "Real estate a married couple owns together in North Carolina: put it in now, with the statement the law allows in the deed.",
    over: ["property", "home"],
    rests: ["ncShield", "ncShieldInTrust", "courtWithout", "tellLender"],
    when: (t, s) => land(t) && !planned(t, s) && couple(t, s) && t.state === "NC",
    options: (t, s) => [
      {
        place: "in", label: "Put it in now", why: `A new deed.${noCourt(t, s)}${kept(t, s)} If you own it as a married couple, North Carolina goes on protecting it from what only one of you owes, until one of you dies. Ask the attorney to say so in the deed.`,
        todo: { why: `${DEED} Ask for the statement that keeps a married couple's protection (G.S. 41-65).` },
        paper: (w) => ({ do: "Have a North Carolina attorney write a new deed to the trust.", words: w.title, note: `If you own it as tenants by the entirety, ask them to say in it that the property is held under G.S. 41-65: that law goes on protecting it from what only one of you owes while you are both living and married. ${TELL}` }),
      },
      leaveOut(t, s),
    ],
    ask: (things, _, trust) => (trust ? `Can the deed for ${and(things.map((t) => t.called))} in North Carolina say it is held under G.S. 41-65, so we keep the protection married owners have?` : null),
  },
  {
    id: "property-unknown",
    says: "Real estate a married couple owns together, with no state given: say so, and ask before putting it in.",
    over: ["property"],
    rests: ["flShield", "flShieldInTrust", "ncShield", "ncShieldInTrust", "ncBoughtInTrust", "courtWithout"],
    when: (t, s) => t.sort === "property" && !planned(t, s) && couple(t, s) && t.state === "",
    options: (t, s) => [
      { place: "in", label: "Ask, then put it in", why: `A new deed. No court process for it later.${kept(t, s)} ${NO_STATE} Ask your attorney before you sign the deed.`, todo: { why: `Ask the attorney first whether a deed to the trust loses any protection in that state. ${DEED}` }, paper: (w) => ({ do: "Ask an attorney in the state it stands in first. If they agree, have them write a new deed to the trust.", words: w.title, note: `Ask whether that deed loses any protection you have as a married couple. ${TELL}` }) },
      leaveOut(t, s),
    ],
    ask: (things, _, trust) => (trust ? `We own ${and(things.map((t) => t.called))} together as a married couple. In that state, would a deed to the trust lose any protection from what only one of us owes?` : null),
  },

  /* ---- a business, and things */
  {
    id: "business",
    says: "A business: put it in now, once its own agreement allows it.",
    rests: ["agreementFirst", "courtWithout"],
    when: (t, s) => t.sort === "business" && !planned(t, s),
    options: (t, s) => [{ place: "in", label: "Put it in now", why: "Assign your share to the trust. Check first that the business's own agreement allows it.", todo: { why: "Assign your share, once its own agreement allows it." }, paper: (w) => ({ do: "Read its own agreement first, then assign your share to the trust.", words: w.title, note: "The agreement may ask the other owners to agree." }) }, leaveOut(t, s)],
    ask: () => "What does the business's own agreement say about a trust owning a share, and about my death?",
  },
  {
    id: "things",
    says: "Other things worth listing: assign them to the trust in writing.",
    rests: ["courtWithout"],
    when: (t, s) => t.sort === "other" && !planned(t, s),
    options: (t, s) => [{ place: "in", label: "Put it in now", why: "A one-page assignment covers most things you own.", todo: { why: "A signed list that assigns it to the trust." }, paper: (w) => ({ do: "Assign it to the trust in writing.", words: w.title, note: "Change its title or registration too, if it has one." }) }, leaveOut(t, s)],
  },

  /* ---- accounts */
  {
    id: "retirement",
    says: "A retirement account: never moved. By its form, the other person first, then the trust.",
    rests: ["retirementMoved", "retirementLeft", "workPlanSpouse", "flTrustPaid"],
    when: (t) => t.sort === "retirement",
    options: (t, s) => {
      const other = partner(t, s);
      const label = other ? `${other.name} first, then the trust` : "The trust, by form";
      return [
        {
          place: "form", label, why: other ? `Stays in its owner's name.${s.married ? " Whoever is left can treat it as their own." : ""} The trust is the backup, so your rules cover it after you both.` : "Stays in your name. The form names the trust, so your rules cover it.", todo: { why: `${label}. A new form, not a transfer.` },
          paper: (w) => {
            const first = other ? w.full(other.id) : null;
            return {
              do: w.people ? `On its own form, name ${first ? `${first} first, and the trust second` : "the trust"}. Don't move it.` : `On its own form, name ${first ? `${first} first, then ` : ""}each charity itself, not the trust. Don't move it.`,
              ...(w.people && { first: "Ask the attorney whether to name the trust, or each person's share in it. For each person's share, they have to give you the words.", words: w.to, as: first ? SECOND : EXACTLY }),
              note: [
                `It stays in ${w.full(t.owners[0])}'s name: ${t.taxed === "no" ? "moving it would end its tax-free growth, and could bring tax and a penalty" : "moving it would tax all of it at once"}.`,
                s.married && "When one of you dies, whoever is left moves it to their own account and fills in a new form.",
                s.married && /401|403|457|TSP/i.test(t.label) && "A private employer's plan needs your husband or wife's witnessed consent to name anyone else first. Government plans have rules of their own.",
                w.people && "Most of it must come out within ten years, with longer for a child under 21, and what the trustee keeps instead of paying out is taxed at high rates.",
                w.charity && w.people && "Name a charity itself on this form for its part, not through the trust.",
              ].filter(Boolean).join(" "),
            };
          },
        },
        { place: "in", label: "Move it in now", why: `Don't. ${t.taxed === "no" ? "Taking it out to move it ends its tax-free growth for good." : `Taking it out to move it makes the whole ${estimate(t.value)} taxable at once.`}`, warn: true, paper: (w) => ({ do: "Don't move it. Change who its form names.", note: `Moving it counts as taking it all out. It stays in ${w.full(t.owners[0])}'s name.` }) },
      ];
    },
    ask: (_, __, trust) => (trust ? "How should the trust be named on retirement accounts, when most of it must come out within 10 years?" : null),
  },
  {
    id: "hsa",
    says: "A health savings account: never moved, and never to the trust. By its form, a husband or wife first, then a person or a charity.",
    over: ["retirement"],
    rests: ["hsaLeft"],
    when: (t) => t.sort === "retirement" && t.taxed === "hsa",
    options: (t, s) => {
      const other = partner(t, s);
      const first = s.married && other ? other.name : null;
      const label = first ? `${first} first, then a person` : "A person, by form";
      return [
        {
          place: "form", label, why: first ? `${first} can keep it as a health savings account. Anyone else owes income tax on it that year, and so would the trust. Name a person or a charity second.` : "Name a person or a charity, not the trust. Whoever gets it owes income tax on all of it that year. A charity owes none.", todo: { why: `${label}, not the trust. A new form, not a transfer.` },
          paper: (w) => (first && other
            ? { do: `On its own form, name ${w.full(other.id)} first, and a person or a charity second, not the trust.`, note: `For ${other.name} it stays a health savings account. Anyone else owes income tax on all of it that year.` }
            : { do: "On its own form, name a person or a charity, not the trust.", note: "Whoever gets it owes income tax on all of it that year, and a charity owes none." }),
        },
        { place: "in", label: "Move it in now", why: `Don't. Taking it out to move it could tax the whole ${estimate(t.value)} at once.`, warn: true, paper: () => ({ do: "Don't move it. Change who its form names." }) },
      ];
    },
  },
  {
    id: "policy",
    says: "Life insurance: by its form, to the trust.",
    rests: ["flTrustPaid", "onlyInside"],
    when: (t) => t.sort === "policy",
    options: (t, s) => {
      const other = partner(t, s);
      return [
        { place: "form", label: "Pay it to the trust", why: `The form names the trust. ${s.locks && !joint(t) ? "This fills the locked part, so your retirement accounts don't have to." : "Your rules then cover it."}`, todo: { why: "Pay it to the trust. A new form, not a transfer." }, paper: (w) => ({ do: "On its own form, name the trust.", words: w.to, as: EXACTLY }) },
        { place: "out", label: other ? `Pay it to ${other.name}` : "Pay it to people directly", why: other ? `Simple. ${other.name} controls it${s.locks ? ", and the locked part is smaller" : ""}.` : "Simple, but none of your rules apply to it.", warn: !other, paper: (w) => (other ? { do: `On its own form, name ${w.full(other.id)} first, and the trust second.`, words: w.to, as: SECOND } : { do: "On its own form, name whoever you want it to go to, and a backup." }) },
      ];
    },
  },
  {
    id: "investments",
    says: "An investment account: put it in now.",
    rests: ["courtWithout", "sameNumber"],
    when: (t) => t.sort === "investments",
    options: (t) => [
      { place: "in", label: "Put it in now", why: "Change the owner's name on the account. You use it exactly as you do today.", todo: { why: RETITLE }, paper: retitled },
      joint(t) ? leaveJoint : { place: "out", label: "Leave it out", why: "Goes through court, unless a form on it names someone.", warn: true },
    ],
  },
  {
    id: "investments-fl",
    says: "An investment account a married couple in Florida owns together. If part of the trust locks at the first death: ask, then put it in. If nothing locks: keep both names, and name the trust on it for after them both.",
    over: ["investments"],
    rests: ["flCouple", "flShield", "flShieldInTrust", "flRegistered", "onlyInside"],
    when: (t, s) => t.sort === "investments" && couple(t, s) && s.state === "FL",
    options: (_, s) => {
      const label = "Both names, then the trust";
      const form: PlaceOption = {
        place: "form", label, why: s.locks ? "Keeps that protection, and skips court. But it all goes to whoever is left, so none of it is locked at the first death." : `${FL_RISK} Keep both names, and ask the firm to pay it to the trust once you've both died. It skips court either way.`, todo: { why: `${label}. A new form, not a transfer.` },
        paper: (w) => ({ do: "Keep it in both your names, and ask the firm to pay the trust once you have both died.", words: `${w.couple}, TOD ${w.lower}`, as: "Ask for exactly this", note: `${JOINT_KEPT} If the firm won't do it, ask the attorney before you move the account.` }),
      };
      const move: PlaceOption = {
        place: "in", label: s.locks ? "Ask, then put it in" : "Put it in now", why: s.locks ? `Part of it can only be locked at the first death if it's in the trust. But ask your attorney before you move it. ${FL_RISK}` : `Simpler if you both become ill. ${FL_RISK} Only on your attorney's advice.`, ...(!s.locks && { warn: true }),
        todo: { why: `Ask the attorney first: moving it may end its protection from what only one of you owes. Then ask the firm to change the owner to the trust.` }, paper: (w) => askThenRetitle(w, s.locks),
      };
      return s.locks ? [move, form, leaveJoint] : [form, move, leaveJoint];
    },
    ask: (things, _, trust) => (trust ? `We own ${and(things.map((t) => t.called))} together as a married couple. Would moving ${them(things)} into the trust lose the protection from what only one of us owes, and is there a better way?` : null),
  },
  {
    id: "lump",
    says: "Savings given as one total: list the accounts first.",
    rests: [],
    when: (t) => t.sort === "lump",
    options: () => [{ place: "out", label: "List the accounts first", why: "Your savings are one total. Each account passes in its own way, so list them to plan them.", warn: true }],
  },
  {
    id: "cash",
    says: "Everyday cash: left out for a couple, put in for one person.",
    rests: ["cashSameDay", "courtWithout"],
    when: (t) => t.sort === "cash",
    options: (t, s) => {
      const leave: PlaceOption = { place: "out", label: "Leave it out", why: joint(t) ? "Whoever is left needs money the same day. A short will sends anything left over to the trust." : s.two ? `Name ${partner(t, s)?.name ?? "someone"} on it, so there is money the same day.` : "Goes through court, unless a form on it names someone.", warn: !s.two, paper: () => (joint(t) ? { do: "Leave it in both your names.", note: "Whoever is left then has money the same day." } : { do: "Put a pay-on-death form on it.", note: "Then there is money the same day, and no court." }) };
      const move: PlaceOption = { place: "in", label: "Put it in now", why: s.two ? "Fine too, but it makes everyday banking fussier." : "Whoever takes over can pay bills the same day, with no court.", todo: { why: RETITLE }, paper: retitled };
      return s.two ? [leave, move] : [move, leave];
    },
  },
  {
    id: "cash-fl",
    says: "A bank account a married couple in Florida owns together: keep both names, and make it payable to the trust after them both.",
    over: ["cash"],
    rests: ["flCouple", "flShield", "flShieldInTrust", "flPayable", "cashSameDay"],
    when: (t, s) => t.sort === "cash" && couple(t, s) && s.state === "FL",
    options: (_, s) => {
      const label = "Both names, then the trust";
      return [
        {
          place: "form", label, why: "Whoever is left has money the same day. Ask the bank to pay it to the trust once you've both died, so it skips court.", todo: { why: `${label}. A new form, not a transfer.` },
          paper: (w) => ({ do: "Keep it in both your names, and ask the bank to pay the trust once you have both died.", words: `${w.couple}, with right of survivorship, payable on death to ${w.lower}`, as: "Ask for exactly this", note: `${JOINT_KEPT} If the bank won't do it, ask the attorney before you move the account.` }),
        },
        { place: "out", label: "Leave it out", why: "Whoever is left needs money the same day. What's left after you both goes through court, then to the trust.", paper: () => ({ do: "Leave it in both your names.", note: "Whoever is left then has money the same day. After you both, it goes through court, then to the trust." }) },
        { place: "in", label: "Put it in now", why: `It makes everyday banking fussier. ${FL_RISK} Only on your attorney's advice.`, warn: true, todo: { why: `${ONLY_AGREED} Moving it may end its protection from what only one of you owes.` }, paper: (w) => askThenRetitle(w, s.locks) },
      ];
    },
  },
];

/** Every rule that applies to a thing, less those another takes the place of. There should always be exactly one. */
export function rulesFor(t: PlanThing, s: Situation): PlacingRule[] {
  const fit = PLACING.filter((r) => r.when(t, s));
  return fit.filter((r) => !fit.some((x) => x.over?.includes(r.id)));
}
export const ruleOf = (t: PlanThing, s: Situation): PlacingRule => rulesFor(t, s)[0];

/** Where a thing could go in a plan with a trust, the suggestion first. */
export const placesFor = (t: PlanThing, s: Situation): PlaceOption[] => ruleOf(t, s).options(t, s);
/** Where it goes: their choice, or the suggestion. */
export const placeOf = (t: PlanThing, s: Situation, estate: Estate): PlaceOption => {
  const all = placesFor(t, s);
  return all.find((o) => o.place === estate.plan.places[t.key]) ?? all[0];
};

/** What to ask an attorney about what they own, each question once. */
export function placingQuestions(s: Situation, trust: boolean): { id: string; ask: string; rests: FactId[] }[] {
  const all = [...s.things, ...(trust ? s.planned : [])];
  return PLACING.flatMap((r) => {
    const things = r.ask ? all.filter((t) => ruleOf(t, s) === r) : [];
    const q = things.length > 0 ? r.ask!(things, s, trust) : null;
    return q ? [{ id: `place-${r.id}`, ask: q, rests: r.rests }] : [];
  });
}
