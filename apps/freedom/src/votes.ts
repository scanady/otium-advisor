import { PRIORITIES, PRIORITY_HINT, PRIORITY_LABEL, type Goal, type Priority, type Vote } from "@kumiren/engine/plan";

/* How two people's answers about one goal compare (Goals page, Check-in). */

export const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] }));

export const VOTE_OPTIONS: { value: Vote; label: string; title: string }[] = [
  ...PRIORITIES.map((p) => ({ value: p as Vote, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] })),
  { value: "skip", label: "Leave out", title: "Leave this out of the plan" },
];

export const TIER_TITLE: Record<Priority, string> = { need: "Needs", want: "Wants", wish: "Wishes" };

export type Alignment = "agree" | "differ" | "open";

export const votesOf = (g: Goal, n: number): (Vote | null)[] => Array.from({ length: n }, (_, i) => g.votes[i] ?? null);

/** Each of two people has answered and the answers differ. */
export const votesDiffer = (g: Goal) => g.votes[0] != null && g.votes[1] != null && g.votes[0] !== g.votes[1];

export function alignment(g: Goal, paired: boolean): Alignment {
  if (!paired) return "open";
  if (g.votes[0] == null || g.votes[1] == null) return "open";
  return votesDiffer(g) ? "differ" : "agree";
}

/** One line to start the conversation, from the two answers. */
export function votePrompt(a: Vote, b: Vote, names: [string, string]): string {
  const [x, y] = names;
  if (a === "skip" || b === "skip") {
    const [leaver, keeper, kept] = a === "skip" ? [x, y, b] : [y, x, a];
    return `${leaver} would leave this out and ${keeper} calls it a ${PRIORITY_LABEL[kept as Vote].toLowerCase()}. What does ${keeper} get from it that ${leaver} doesn't see yet?`;
  }
  if (a === "need" || b === "need") {
    const [needer, other] = a === "need" ? [x, y] : [y, x];
    return `For ${needer} this is a need. What is it protecting, and could ${other} protect that another way?`;
  }
  const [higher, lower] = a === "want" ? [x, y] : [y, x];
  return `${higher} would pay for this before ${lower} would. What would make it worth moving up, or down?`;
}
