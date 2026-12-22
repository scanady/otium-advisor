import type { Advisor } from "@kumiren/engine";
import { GOALS_ID } from "../decisions";
import type { Agenda, AgendaItem } from "./agenda";

/**
 * Every question to bring to someone who can help, by what it is about rather than by who answers
 * it: one fee-only planner may cover tax and estate as well. The subjects are few, in the order the
 * choices depend on each other.
 */
export type SubjectId = "goals" | "saving" | "health" | "social-security" | "taxes" | "investing" | "estate" | "insurance" | "other";

export const SUBJECTS: { id: SubjectId; title: string }[] = [
  { id: "goals", title: "Goals and priorities" },
  { id: "saving", title: "Saving and your freedom date" },
  { id: "health", title: "Health cover before Medicare" },
  { id: "social-security", title: "Social Security" },
  { id: "taxes", title: "Taxes and withdrawals" },
  { id: "investing", title: "Investing and bad markets" },
  { id: "estate", title: "Estate and what you leave" },
  { id: "insurance", title: "Insurance and care" },
  { id: "other", title: "Other questions" },
];

/** Reminders (which no decision settles) by what they are about; life-cover reminders are matched by prefix. */
const REMINDER_SUBJECT: Record<string, SubjectId> = {
  sequence: "investing",
  "aca-income": "health",
  "tax-rate": "taxes",
  "sale-tax": "taxes",
  "property-title": "estate",
  "business-succession": "estate",
  "reverse-mortgage": "estate",
  "property-liability": "insurance",
};

const STAGE_SUBJECT: Record<string, SubjectId> = {
  goals: "goals",
  freedom: "saving",
  bridge: "saving",
  saving: "saving",
  "social-security": "social-security",
  withdrawals: "taxes",
  investing: "investing",
  legacy: "estate",
  basics: "insurance",
};

/** Decisions whose subject isn't their stage's. */
const DECISION_SUBJECT: Record<string, SubjectId> = {
  "health-bridge": "health",
  "emergency-cash": "saving",
  "estate-documents": "estate",
};

export function subjectOf(item: AgendaItem): SubjectId {
  if (item.id === GOALS_ID) return "goals";
  if (item.kind === "reminder") return REMINDER_SUBJECT[item.id] ?? (item.id.startsWith("life-cover") ? "insurance" : "other");
  if (item.view) return DECISION_SUBJECT[item.view.decision.key] ?? STAGE_SUBJECT[item.view.decision.stage] ?? "other";
  return "other";
}

/** One question, with the item it came from and who usually answers it. */
export interface Ask {
  /** Where its tick is kept: the same key the question has beside its item. */
  key: string;
  text: string;
  item: AgendaItem;
  who: Advisor;
}

export interface SubjectGroup {
  id: SubjectId;
  title: string;
  asks: Ask[];
}

/** Everything that has questions: what is open, in the order to take it, then what is decided. */
const withQuestions = (agenda: Agenda): AgendaItem[] => [...agenda.items, ...agenda.decided].filter((i) => !i.checkin && i.questions.length > 0);

const asksOf = (item: AgendaItem): Ask[] => item.questions.map((text, i) => ({ key: `${item.id}:${i}`, text, item, who: item.asked ?? item.advisor }));

/** Who could answer something on the agenda, and how many questions each has, in the order the professionals are usually met. */
export function answerers(agenda: Agenda, order: Advisor[]): { who: Advisor; count: number }[] {
  const asks = withQuestions(agenda).flatMap(asksOf);
  return order.map((who) => ({ who, count: asks.filter((a) => a.who === who).length })).filter((a) => a.count > 0);
}

/**
 * The questions by subject. `who` narrows to what one person would answer; the subjects stay as
 * they are (those with nothing left are dropped), so narrowing never regroups.
 */
export function questionsBySubject(agenda: Agenda, who: Advisor | null = null): SubjectGroup[] {
  const asks = withQuestions(agenda).flatMap((item) => asksOf(item).map((a) => ({ subject: subjectOf(item), ask: a })));
  return SUBJECTS.map(({ id, title }) => ({ id, title, asks: asks.filter((a) => a.subject === id && (who === null || a.ask.who === who)).map((a) => a.ask) })).filter((g) => g.asks.length > 0);
}
