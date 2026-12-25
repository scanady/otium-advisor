import { ageLabel, estimate, money } from "@kumiren/engine/format";
import { mortgagePayment, type Goal, type GoalCategory, type Mortgage, type Person, type When } from "@kumiren/engine/plan";

/** "freedom", "2031", "Alex stops working", "Alex is 65": a moment in a goal's life, to follow "from", "until" or "when". */
export function whenWords(w: When, people: Person[]): string {
  if (w.type === "freedom") return "freedom";
  if (w.type === "year") return String(w.year);
  if (w.type === "all-retired") return "you've both stopped working";
  if (w.type === "retire") return `${people[w.person]?.name || "they"} stops working`;
  return `${people[w.person]?.name || "someone"} is ${ageLabel(w.age)}`;
}

/** The goal in one line of plain words, e.g. "$12,500 × 2 a year from freedom until Alex is 85". */
export function costWords(g: Goal, people: Person[]): string {
  const units = `${money(g.amount)}${g.count > 1 ? ` × ${g.count}` : ""}`;
  if (g.frequency === "once") {
    const at = g.start.type === "freedom" ? "at freedom" : g.start.type === "year" ? `in ${g.start.year}` : `when ${whenWords(g.start, people)}`;
    return `${units}, once, ${at}`;
  }
  const every = Math.max(1, Math.round(g.everyYears));
  const rate = every === 1 ? "a year" : `every ${every} years`;
  const from = g.start.type === "freedom" ? "from freedom" : g.start.type === "year" ? `from ${g.start.year}` : `from when ${whenWords(g.start, people)}`;
  const to = g.end.type === "end" ? ", for life" : g.end.type === "freedom" ? " until freedom" : g.end.type === "year" ? ` until ${g.end.year}` : ` until ${whenWords(g.end, people)}`;
  return `${units} ${rate} ${from}${to}`;
}

/** Kinds with one home on the list, whatever the household calls it, so they aren't offered twice; trips, gifts and the like are told apart by name. */
export const ONE_OF_A_KIND: ReadonlySet<GoalCategory> = new Set<GoalCategory>(["living", "home", "property", "giving"]);

/** What a goal costs, as short as it can be said: "$90,000 a year", "$45,000 every 8 years", "$650,000 once". */
export function costShort(g: Goal): string {
  const total = money(g.amount * g.count);
  if (g.frequency === "once") return `${total} once`;
  const every = Math.max(1, Math.round(g.everyYears));
  return every === 1 ? `${total} a year` : `${total} every ${every} years`;
}

/** What buying a home asks: the price or what goes down, the payments, then the cost of keeping it. */
export function homeCost(price: number, mortgage: Mortgage | undefined, upkeep: number): string {
  const buy = mortgage ? `${estimate(price * mortgage.down)} down, ${estimate(mortgagePayment(price * (1 - mortgage.down), mortgage))} a month` : `${money(price)} once`;
  return upkeep > 0 ? `${buy}, ${money(upkeep)} a year to keep` : buy;
}
