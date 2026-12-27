import type { Block, Check, Draft, Signing } from "../estateDrafts.ts";
import type { PlanThing, Situation } from "../estatePlan.ts";
import type { Case } from "./case.ts";
import type { TrustPapers } from "./trust.ts";

/*
 * What a state has to say before its papers can be written. The shared papers (will.ts, trust.ts, longTrust.ts, release.ts)
 * ask for everything here, so a state with something missing doesn't compile, and one that isn't in states.ts isn't offered.
 * How to add a state: docs/adding-a-state.md.
 */

/** Every point of law a shared clause can rest on. A state names its own sections for each, or none where it has no such law. */
export const POINTS = [
  /* The trust itself: making it, changing it, ending it */
  "trust.create",
  "trust.laterChild",
  "trust.rewrite",
  "trust.needs",
  "trust.receives",
  "trust.ours",
  "trust.ownPart",
  "trust.change",
  "trust.tellOther",
  "trust.howToChange",
  "trust.signLikeWill",
  "trust.agentCant",
  "trust.divorce",
  "trust.standIn",
  "trust.toHeirs",
  "trust.small",
  "trust.limit",
  "trust.agreeOptIn",
  "trust.divide",
  "trust.whoseLaw",
  "trust.where",
  "trust.longest",
  "trust.agree",
  "trust.community",
  "trust.two",
  /* Whoever runs it */
  "trustee.ownPay",
  "trustee.powers",
  "trustee.together",
  "trustee.next",
  "trustee.resign",
  "trustee.vacancy",
  "trustee.remove",
  "trustee.bond",
  "trustee.pay",
  "trustee.tells",
  "trustee.standsFor",
  "trustee.before",
  "trustee.allPowers",
  "trustee.sells",
  "trustee.apart",
  "trustee.ownPayLimit",
  /* Someone who may tell whoever runs it what to do */
  "direct.applies",
  "direct.not",
  "direct.power",
  "direct.duty",
  "direct.follow",
  "direct.noWatch",
  /* What people they owe can reach */
  "owed.canTake",
  "owed.upToTrustee",
  "owed.spendthrift",
  "owed.exceptions",
  "owed.reach",
  "owed.ownPay",
  "owed.whileLiving",
  /* What the law gives a husband or wife */
  "spouse.tops",
  "spouse.share",
  "spouse.lockedCounts",
  "spouse.waives",
  "spouse.laterWedding",
  "spouse.lockedTrust",
  "spouse.productive",
  /* The home */
  "home.taxRelief",
  "home.inTrust",
  "home.trustLimits",
  "home.willLimits",
  "home.byLaw",
  "home.descends",
  "home.toSpouse",
  "home.trustRules",
  "home.notTaken",
  /* Paying what is owed */
  "debts.notice",
  "debts.fromTrust",
  "debts.homeSafe",
  "debts.insuranceSafe",
  "debts.loans",
  /* The will */
  "will.sign",
  "will.witnesses",
  "will.reaches",
  "will.standIn",
  "will.noPower",
  "will.noPromise",
  "will.divorce",
  "will.end",
  "will.handIn",
  "will.handInList",
  "will.byProxy",
  "will.proved",
  /* A child who comes later */
  "child.later",
  "child.onPurpose",
  /* What the words mean */
  "words.children",
  "words.born",
  "words.unborn",
  "words.descendants",
  /* Who inherits when nothing says */
  "heirs.byLaw",
  /* Outliving someone by long enough */
  "survive.days",
  /* The list of belongings */
  "list.counts",
  /* Looking after a young person's money */
  "custodian.byWill",
  "custodian.ends",
  "custodian.name",
  "custodian.until",
  "custodian.under",
  "custodian.who",
  "custodian.chosen",
  /* Raising the children */
  "guardian.wish",
  "guardian.paper",
  "guardian.parent",
  /* Settling what is left */
  "settle.resident",
  "settle.cannot",
  "settle.away",
  "settle.bond",
  "settle.powers",
  "settle.sells",
  /* A will that fills a trust */
  "pour.dated",
  "pour.gift",
  "pour.byReference",
  "pour.lapse",
  /* The page a bank asks for */
  "proof.all",
  "proof.says",
  "proof.taxpayer",
  "proof.date",
  "proof.maker",
  "proof.trustee",
  "proof.powers",
  "proof.directed",
  "proof.cancel",
  "proof.signs",
  "proof.title",
  "proof.unchanged",
  "proof.noTerms",
  "proof.relied",
  /* Online accounts */
  "online.trust",
  "online.agree",
  "online.content",
  "online.tools",
  /* Estate tax */
  "tax.shared",
  /* Whoever acts under a power of attorney */
  "agent.trustPower",
  /* Recording a paper about land */
  "deed.record",
  /* Health records */
  "health.mental",
  "health.drugs",
  "health.hiv",
  "health.genes",
] as const;
export type Point = (typeof POINTS)[number];

export interface StateLaw {
  code: string;
  name: string;
  /** What the clauses were read against: "the 2026 Florida Statutes". */
  statutes: string;
  /** The day they were last read against it, as YYYY-MM-DD. */
  checked: string;
  /** The state's own laws on each point, as cited to an attorney. Empty: the clause rests on the paper's own words. */
  cite: Record<Point, readonly string[]>;
  /** Someone who looks after a young person's money. */
  minors: {
    act: string;
    /** They hand it over by this age at the latest. */
    until: number;
    /** Someone younger than this when it reaches them can have one. */
    under: number;
    /** How a trust that closes early says when it ends: "until they are 25. …" */
    closes: string;
  };
  /** When a couple coming apart counts as over, before a court says so. Each is worded for where it is printed. */
  parting: {
    /** A will: "If our marriage has ended …, this will is read as if my spouse had died before me. …" */
    will: string;
    /** A trust: "If our marriage has ended … when one of us dies". */
    trust: string;
    /** A trust, on what may be paid meanwhile: "From the day such a case is filed". */
    since: string;
    /** A trust, on what doesn't count. */
    not: string;
    /** A release: "If either of us files for divorce, …,". */
    files: string;
  };
  will: {
    /** Why the children get nothing while a husband or wife is living. */
    childrenLater: string;
    /** The rest of their belongings, after the list: only where a list has to be followed. */
    belongings: string;
    executor: string;
    /** Who the court would have look after a child's property, and whether they need a bond. */
    propertyGuardian: string;
    guardianBond: string;
    bond: string;
    /** The article on the home, where the state limits who a home can go to. */
    home?: (w: { article: (title: string) => void; say: (text: string, ...law: string[]) => void; trust: TrustPapers | null; spouse: boolean; /** They have a child under 18. */ minor: boolean; people: number; two: boolean }) => void;
    /** Land and buildings due to someone young, where they don't pass through whoever settles the estate. */
    land?: string;
    /** After who should raise the children: a paper of its own that says the same, where there is one. */
    raising: (together: boolean) => string;
    /** From where they sign to the last witness and whatever proves it to the court. */
    signs: (id: string, c: Case) => Block[];
    signing: (c: Case) => Signing[];
  };
  list: { will: string; opens: string; signing: Signing[] };
  release: { kinds: Block[]; signs: string; /** What whoever speaks for your health is called. */ agent: string };
  trust: {
    /** Ends "That right is each of ours as an owner, …". */
    homeRight: string;
    /** Follows "The only way to change it is …". */
    changedBy: string;
    /** Whether those who share in a trust that finishes may change it together after them. `after`: "After the last of us dies". */
    agree: (after: string) => string;
    /** Follows "… receives the accounts and notices of anyone under 18 or who can't manage, and …". */
    standsFor: string;
    /** The law on someone who directs a trustee. `who`: "the protector and whoever …". */
    directing: (who: string) => string;
    /** Stops a trustee moving a trust into a new one to get round what it says. */
    noRewrite: string;
    /** What someone may take whenever they like, and people they owe. */
    openTake: string;
    /** Who may not run the locked part while one of them is living, where it matters. */
    lockedTrustee: string;
    insurance: string;
    /** Whether the page a bank asks for says who could direct the trustee. */
    proofDirected: boolean;
    debts: (two: boolean) => string;
    /** What becomes of a home in the part that locks. */
    lockedHome: string;
    proofSection: string;
    /** The law that lets a trustee close a small trust, by name, so a paper can rule it out: "section …, Florida Statutes". */
    small: string;
    /** What the locked part pays whoever is left. */
    lockedPays: string;
    /** More the page a bank asks for has to say. */
    proofMore: string[];
    /** Between the makers' signatures and the notary's page. */
    witnessed: (names: string, two: boolean) => Block[];
    signing: (two: boolean) => Signing[];
    /** The notes that come with a trust. */
    agreeNote: { about: string; says: string };
    /** Who can change a trust that finishes, after them. */
    laterChange: string;
    /** Whether people they owe can reach what someone may take but hasn't. */
    canTake: string;
    /** The same, for someone who may take all of it whenever they like. */
    takesAll: (age: number) => string;
    claims: string;
    remarries: string;
    look: (x: { s: Situation; locks: boolean; homeIn: boolean; marriedJoint: PlanThing[]; movedIn: PlanThing[] }) => Check[];
  };
  /** What the state calls the paper that names someone to speak for your health. */
  health: string;
  /** Who has to be there when a plan is signed. */
  signedWith: string;
  /** A notary's certificate for these people on this paper. */
  notarized: (names: string, paper: string) => Block[];
  /** The papers the state has its own forms for. `guardian` only where parents can sign one. */
  forms: (c: Case, trust: TrustPapers | null) => { power: (id: string) => Draft; health: (id: string) => Draft; living: (id: string) => Draft; guardian: (() => Draft) | null };
  /** Reasons not to write a will that come from how the state treats a home. */
  stops: { home: (c: Case, no: (why: string, instead: string, at?: string) => void, attorney: string) => void; /** A child of unknown age can stop a home being left. */ childAge: boolean };
  /** What to look at, beyond what every state's papers need. */
  look: (c: Case, x: { trust: TrustPapers | null; wills: boolean }) => Check[];
}

/** How each state's laws are cited. */
const CITED: Record<string, string> = { FL: "Fla. Stat.", NC: "N.C.G.S." };
/** Leaves out the laws of states that have no say here: not where they live, nor where the thing stands. */
export const ofThese = (cites: string[], ...states: string[]) => cites.filter((x) => { const from = Object.keys(CITED).find((code) => x.startsWith(CITED[code])); return from === undefined || states.includes(from); });

/** A state's laws on some points, for a clause: `...L("trust.create")`. */
export const on = (law: StateLaw) => (...points: Point[]) => [...new Set(points.flatMap((p) => law.cite[p]))];
