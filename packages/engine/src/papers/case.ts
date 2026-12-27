import type { Estate, Relative, Rule } from "../estate.ts";
import { blank, stateIn, type Ask, type Block, type DraftFacts, type Particulars } from "../estateDrafts.ts";
import { COMPANY, situationOf, type Role } from "../estatePlan.ts";
import type { Household } from "../household.ts";
import { couldFix } from "./longTrust.ts";

/*
 * What every paper is filled in from, whatever the state: who the household is, what they chose, and what is still to be
 * asked. No law here. Asking for a fact is how it gets onto the list of what the papers need.
 */

export const and = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : words.length === 2 ? words.join(" and ") : `${words.slice(0, -1).join(", ")}, and ${words.at(-1)}`);
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDate = (day: string) => { const [y, m, d] = day.split("-").map(Number); return `${MONTHS[(m || 1) - 1]} ${d}, ${y}`; };

export type Case = ReturnType<typeof openCase>;

export function openCase(household: Household, estate: Estate, facts: DraftFacts, today: Date) {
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
  /** Two people who have said they aren't married to each other. */
  const partners = s.two && estate.married === false;
  const minors = estate.relatives.filter((r) => r.relation === "child" && (ageOf(r) ?? 99) < 18);
  const children = estate.relatives.filter((r) => r.relation === "child");
  /** Whether each child is one of theirs or both of theirs is known only once they've said, and matters only when some are from before. */
  const whose = (r: Relative) => (estate.plan.blended && s.two ? (r.childOf ?? null) : "both");
  const mine = (id: string) => (r: Relative) => whose(r) === "both" || whose(r) === id;
  /** Children only this one of them has. */
  const before = (id: string) => children.filter((r) => whose(r) === id);
  /** Some child belongs to one of them and not the other. */
  const mixed = children.some((r) => whose(r) !== "both");
  /** The two of them are the parents of every child under 18, so they can sign for them together. */
  const parentsAre = s.two && estate.married !== null && estate.plan.blended !== null && minors.every((r) => whose(r) === "both");
  const home = s.things.find((t) => t.sort === "home");
  /** The home stays with the other of them, whatever a will says. */
  const homeShared = home !== undefined && home.owners.length > 1;
  const heirs = s.heirs.map((h) => ({ ...h, age: h.charity ? null : ageOf(relative(h.id)!) }));
  const backup = estate.plan.heirs?.backup ?? [];
  /** All the children there are, and nobody else, equally. */
  const allEqual = heirs.length > 0 && heirs.length === children.length && heirs.every((h) => children.some((c) => c.id === h.id) && Math.abs(h.share - 1 / heirs.length) < 0.01);
  /** The same, where they are all children of both: then "my children" says it, and one born later shares too. */
  const childrenEqually = allEqual && !mixed;
  /** Whose share can't be handed to them without ending what they live on. */
  const named = (id: string) => heirs.some((h) => h.id === id) || backup.includes(id) || ((facts.early ?? 0) > 0 && children.some((r) => r.id === id && whose(r) !== "both"));
  const helped = estate.relatives.filter((r) => r.benefits && named(r.id));
  /** The same, for a grandchild who gets something only by standing in for a parent who has died. */
  const helpedLater = estate.relatives.filter((r) => r.benefits && !named(r.id) && r.parent !== null && named(r.parent));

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
  /** Only someone they picked, and only while they neither share in the trust nor run it. */
  const fixer = () => {
    const r = facts.fixer === null ? undefined : relative(facts.fixer);
    const fits = r !== undefined && !tooYoung(r.id) && couldFix(r, year, [...heirs.map((h) => h.id), ...backup], [estate.plan.roles.first, estate.plan.roles.next]);
    if (!fits) return { name: need("Who can fix the trust later", undefined, { fact: "fixer" }), address: "____________________" };
    ask({ fact: "fixer", label: "Who can fix the trust later" }, true);
    return { name: full(r.id), address: address(r.id) };
  };


  /** Lives outside this state, or isn't known to live in it. */
  const elsewhere = (id: string, state: string) => { address(id); return stateIn(of(id).address) !== state; };
  const signLine = (id: string) => [`Signature of ${full(id)}`, "Date"];
  return { s, estate, facts, year, asks, ask, need, nobody, called, their, of, full, address, phone, born, county, relative, ageOf, tooYoung, chosen, minors, children, partners, home, homeShared, heirs, backup, whose, mine, before, mixed, parentsAre, allEqual, childrenEqually, helped, helpedLater, shared, fixer, elsewhere, signLine };
}
/** Two witnesses, wherever a paper takes them. */
export const WITNESS_LINES: Block[] = ["First", "Second"].map((which) => ({ is: "sign", lines: [`${which} witness: signature`, "Print name", "Address"] }));
