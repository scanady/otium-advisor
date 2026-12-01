import type { Advisor } from "./engine";
import type { Person } from "./plan";

/** What the person is called on screen: their name, or "Person 1" when they haven't given one. */
export const nameOf = (p: Pick<Person, "name">, i: number) => p.name.trim() || `Person ${i + 1}`;

/** The letter in a person's avatar: the first letter of their name, or their position when unnamed. */
export const initial = (name: string, i: number) => (name.trim()[0] ?? String(i + 1)).toUpperCase();

/** Short label in an advisor's avatar. */
export const ADVISOR_INITIALS: Record<Advisor, string> = { you: "You", planner: "FP", tax: "Tx", estate: "Es", insurance: "In" };
