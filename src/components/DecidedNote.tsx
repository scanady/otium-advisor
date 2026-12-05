import { latestRecord } from "../decisions";
import type { Plan } from "../plan";
import { dateText } from "../pages/decide/shared";

/** What each decision is called in the note: the decisions whose inputs can be edited outside Decide. */
const SUBJECT = {
  "freedom-date": "the date and saving",
  "social-security": "when to claim Social Security",
  mix: "the stock mix",
  guardrail: "the spending guardrail",
  legacy: "what you leave",
} as const;

export type DecidedKey = keyof typeof SUBJECT;

export function decidedNoteText(plan: Plan, decision: DecidedKey): string | null {
  const record = latestRecord(plan, decision);
  if (!record) return null;
  const who = record.agreed.length > 1 ? "You both" : "You";
  return `${who} decided ${SUBJECT[decision]} on ${dateText(record.date)}, so changing this means Decide will ask you to look at it again.`;
}

/** A line beside a field that feeds a recorded decision: editing it reopens that decision, so say so first. Nothing when none was made. */
export function DecidedNote({ plan, decision }: { plan: Plan; decision: DecidedKey }) {
  const text = decidedNoteText(plan, decision);
  return text ? <p className="note">{text}</p> : null;
}
