import type { Advisor } from "./engine.ts";
import type { Person } from "./plan.ts";

/** What the person is called on screen: their name, or "Person 1" when they haven't given one. */
export const nameOf = (p: Pick<Person, "name">, i: number) => p.name.trim() || `Person ${i + 1}`;

/** The letter in a person's avatar: the first character of their name (a whole character, not half of one outside the basic plane), or their position when unnamed. */
export const initial = (name: string, i: number) => (Array.from(name.trim())[0] ?? String(i + 1)).toUpperCase();

/** Short label in an advisor's avatar. */
export const ADVISOR_INITIALS: Record<Advisor, string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };

/** Who a household is, in the second person: "you" for one person, "the two of you" for a couple. */
export const youAll = (people: readonly unknown[]) => (people.length > 1 ? "the two of you" : "you");

/** The same, starting a sentence or standing as a label: "You" or "The two of you". */
export const YouAll = (people: readonly unknown[]) => (people.length > 1 ? "The two of you" : "You");

/** "one of you" for a couple, "you" for one person. */
export const oneOfYou = (people: readonly unknown[]) => (people.length > 1 ? "one of you" : "you");
