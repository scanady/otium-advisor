import { ageLabel, chancePercent, money, rate } from "@kumiren/engine/format";
import { withPriority, CUT_LAYERS, newId, type CutLayer, type GoalCategory, type LegacyMode, type Plan, type Priority } from "@kumiren/engine/plan";
import { withMonthlySaving } from "../decisions/helpers";

/*
 * The changes an assistant may propose. A closed set that mirrors what a person can do in the app, so every
 * one can be said in words, priced on the engine, applied the way the app applies a change, and undone.
 * Shared by the server (which checks and prices a proposal) and the page (which applies it once approved).
 * Nothing here reaches decisions, reviews, sources or the people themselves.
 */

export type Assumption = "returnBefore" | "returnAfter" | "inflation" | "fees";

export type Op =
  | { op: "setStopWorkingAge"; person: number; age: number }
  | { op: "setMonthlySaving"; amount: number }
  | { op: "setSocialSecurityAge"; person: number; age: number }
  | { op: "setGoal"; id: string; amount?: number; count?: number; priority?: Priority }
  | { op: "addGoal"; name: string; category: GoalCategory; amount: number; count?: number; priority: Priority; frequency?: "recurring" | "once"; everyYears?: number }
  | { op: "removeGoal"; id: string }
  | { op: "setAssumption"; key: Assumption; value: number }
  | { op: "setLegacy"; mode: LegacyMode; target?: number }
  | { op: "setCutOrder"; order: CutLayer[] }
  | { op: "setNeedsBar"; share: number };

const LAYER_WORDS: Record<CutLayer, string> = { wish: "wishes", want: "wants", legacy: "what you leave" };
const cutWords = (order: CutLayer[]) => order.map((l) => LAYER_WORDS[l]).join(", then ");

export const GOAL_CATEGORIES: GoalCategory[] = ["living", "home", "property", "travel", "health", "family", "giving", "other"];
export const ASSUMPTIONS: Record<Assumption, { label: string; min: number; max: number }> = {
  returnBefore: { label: "the return while saving", min: -0.02, max: 0.12 },
  returnAfter: { label: "the return in freedom", min: -0.02, max: 0.12 },
  inflation: { label: "inflation", min: 0, max: 0.15 },
  fees: { label: "investment fees", min: 0, max: 0.05 },
};
const MAX_AMOUNT = 1e9;
const NAME_MAX = 80;

export interface Applied {
  plan: Plan;
  /** Each op as the plan reads today ("Save $5,000 a month", for a saving of $5,000): what a person would have seen when it was proposed. */
  saw: string[];
  /** What each op does, in words. */
  text: string[];
  /** Ops that can't be applied to this plan, by position and why. Their plan is left unchanged by them. */
  problems: { at: number; why: string }[];
}

const finite = (n: unknown, min: number, max: number): n is number => typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
const nameOf = (plan: Plan, i: number) => plan.people[i]?.name.trim() || `Person ${i + 1}`;
const isPerson = (plan: Plan, i: unknown): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < plan.people.length;
const goalOf = (plan: Plan, id: string) => plan.goals.find((g) => g.id === id);

/** One op in words, for the plan as it stands before it. Never throws: an op that doesn't fit says so. */
export function opText(plan: Plan, op: Op): string {
  switch (op.op) {
    case "setStopWorkingAge":
      return `${nameOf(plan, op.person)} stops working at ${ageLabel(op.age)}`;
    case "setMonthlySaving":
      return `Save ${money(op.amount)} a month`;
    case "setSocialSecurityAge":
      return `${nameOf(plan, op.person)} claims Social Security at ${op.age}`;
    case "setGoal": {
      const g = goalOf(plan, op.id);
      const parts = [op.amount !== undefined ? `costs ${money(op.amount)}` : "", op.count !== undefined ? `${op.count} a time` : "", op.priority ? `is a ${op.priority}` : ""].filter(Boolean);
      return `${g?.name ?? "A goal"} ${parts.join(", ")}`;
    }
    case "addGoal":
      return `Add ${op.name} as a ${op.priority}, ${money(op.amount)}`;
    case "removeGoal":
      return `Remove ${goalOf(plan, op.id)?.name ?? "a goal"}`;
    case "setAssumption":
      return `Set ${ASSUMPTIONS[op.key].label} to ${rate(op.value)}`;
    case "setLegacy":
      return op.mode === "target" ? `Leave ${money(op.target ?? 0)}` : op.mode === "preserve" ? "Live off the returns" : "Spend it all";
    case "setCutOrder":
      return `Cut in this order: ${cutWords(op.order)}`;
    case "setNeedsBar":
      return `Ask that needs last to the end in ${chancePercent(op.share)} of market runs`;
  }
}

/** How the plan reads today for the thing an op changes, in the same words as `opText`. Null when it names something the plan doesn't have. */
function current(plan: Plan, op: Op): string | null {
  switch (op.op) {
    case "setStopWorkingAge":
      return isPerson(plan, op.person) ? `${nameOf(plan, op.person)} stops working at ${ageLabel(plan.people[op.person].retireAge)}` : null;
    case "setMonthlySaving":
      return `Save ${money(plan.savings.monthlyContribution)} a month`;
    case "setSocialSecurityAge": {
      const s = plan.income.find((i) => i.kind === "social-security" && i.person === op.person);
      return s && s.kind === "social-security" ? `${nameOf(plan, op.person)} claims Social Security at ${s.claimAge}` : null;
    }
    case "setGoal": {
      const g = goalOf(plan, op.id);
      return g ? `${g.name} costs ${money(g.amount)}, ${g.count} a time, is a ${g.priority}` : null;
    }
    case "addGoal":
      return "Not in the plan";
    case "removeGoal": {
      const g = goalOf(plan, op.id);
      return g ? `${g.name}, ${money(g.amount)}` : null;
    }
    case "setAssumption":
      return `${ASSUMPTIONS[op.key].label} is ${rate(plan.assumptions[op.key])}`;
    case "setLegacy":
      return plan.legacy.mode === "target" ? `Leave ${money(plan.legacy.target)}` : plan.legacy.mode === "preserve" ? "Live off the returns" : "Spend it all";
    case "setCutOrder":
      return `Cut in this order: ${cutWords(plan.cutOrder)}`;
    case "setNeedsBar":
      return `Needs last to the end in ${chancePercent(plan.objective.needsHold)} of market runs`;
  }
}

/** Why an op can't be applied to this plan, or null when it can. */
export function whyNot(plan: Plan, op: Op): string | null {
  switch (op.op) {
    case "setStopWorkingAge":
      if (!isPerson(plan, op.person)) return "That person isn't in the plan.";
      return finite(op.age, 40, 80) ? null : "Age to stop working must be between 40 and 80.";
    case "setMonthlySaving":
      return finite(op.amount, 0, MAX_AMOUNT) ? null : "Saving a month must be between 0 and 1,000,000,000.";
    case "setSocialSecurityAge": {
      if (!plan.income.some((i) => i.kind === "social-security" && i.person === op.person)) return "That person has no Social Security benefit in the plan.";
      return finite(op.age, 62, 70) ? null : "Social Security can be claimed between 62 and 70.";
    }
    case "setGoal":
      if (!goalOf(plan, op.id)) return "That goal isn't in the plan.";
      if (op.amount === undefined && op.count === undefined && op.priority === undefined) return "Nothing to change on the goal.";
      if (op.amount !== undefined && !finite(op.amount, 0, MAX_AMOUNT)) return "A goal's cost must be between 0 and 1,000,000,000.";
      if (op.count !== undefined && !(Number.isInteger(op.count) && op.count >= 1 && op.count <= 100)) return "A goal's count must be a whole number from 1 to 100.";
      return op.priority !== undefined && !["need", "want", "wish"].includes(op.priority) ? "Priority is need, want or wish." : null;
    case "addGoal":
      if (!op.name.trim() || op.name.length > NAME_MAX) return `A goal's name must be 1 to ${NAME_MAX} characters.`;
      if (!GOAL_CATEGORIES.includes(op.category)) return "Unknown goal category.";
      if (!finite(op.amount, 0, MAX_AMOUNT)) return "A goal's cost must be between 0 and 1,000,000,000.";
      if (op.count !== undefined && !(Number.isInteger(op.count) && op.count >= 1 && op.count <= 100)) return "A goal's count must be a whole number from 1 to 100.";
      if (op.everyYears !== undefined && !(Number.isInteger(op.everyYears) && op.everyYears >= 1 && op.everyYears <= 50)) return "Every N years must be a whole number from 1 to 50.";
      return ["need", "want", "wish"].includes(op.priority) ? null : "Priority is need, want or wish.";
    case "removeGoal":
      return goalOf(plan, op.id) ? null : "That goal isn't in the plan.";
    case "setAssumption": {
      const a = ASSUMPTIONS[op.key];
      return a && finite(op.value, a.min, a.max) ? null : `${a ? a.label : "That assumption"} must be between ${a ? rate(a.min) : ""} and ${a ? rate(a.max) : ""}.`;
    }
    case "setLegacy":
      if (!["spend", "target", "preserve"].includes(op.mode)) return "Leaving is spend, target or preserve.";
      return op.mode === "target" && !finite(op.target, 0, MAX_AMOUNT) ? "Leaving a set amount needs a target between 0 and 1,000,000,000." : null;
    case "setCutOrder":
      return Array.isArray(op.order) && op.order.length === CUT_LAYERS.length && CUT_LAYERS.every((l) => op.order.includes(l)) ? null : "The cut order names wish, want and legacy once each."; // words-ok: legacy is the value the tool takes, for what you leave
    case "setNeedsBar":
      return finite(op.share, 0.5, 0.99) ? null : "The needs bar must be between 50% and 99%.";
  }
}

function applyOp(plan: Plan, op: Op): Plan {
  switch (op.op) {
    case "setStopWorkingAge":
      return { ...plan, people: plan.people.map((p, i) => (i === op.person ? { ...p, retireAge: op.age } : p)) };
    case "setMonthlySaving":
      return withMonthlySaving(plan, op.amount);
    case "setSocialSecurityAge":
      return { ...plan, income: plan.income.map((i) => (i.kind === "social-security" && i.person === op.person ? { ...i, claimAge: op.age } : i)) };
    case "setGoal": {
      const next = op.priority ? withPriority(plan, op.id, op.priority) : plan;
      return { ...next, goals: next.goals.map((g) => (g.id === op.id ? { ...g, ...(op.amount !== undefined && { amount: op.amount }), ...(op.count !== undefined && { count: op.count }) } : g)) };
    }
    case "addGoal":
      return {
        ...plan,
        goals: [
          ...plan.goals,
          {
            id: newId(),
            name: op.name.trim(),
            category: op.category,
            amount: op.amount,
            count: op.count ?? 1,
            frequency: op.frequency ?? "recurring",
            everyYears: op.everyYears ?? 1,
            start: { type: "freedom" },
            end: { type: "end" },
            priority: op.priority,
            votes: plan.people.map(() => null),
            note: "",
          },
        ],
      };
    case "removeGoal":
      return { ...plan, goals: plan.goals.filter((g) => g.id !== op.id) };
    case "setAssumption":
      return { ...plan, assumptions: { ...plan.assumptions, [op.key]: op.value } };
    case "setLegacy":
      return { ...plan, legacy: { ...plan.legacy, mode: op.mode, ...(op.mode === "target" && { target: op.target ?? 0 }) } };
    case "setCutOrder":
      return { ...plan, cutOrder: [...op.order] };
    case "setNeedsBar":
      return { ...plan, objective: { ...plan.objective, needsHold: op.share, needsHoldSet: true } };
  }
}

/**
 * The plan with these ops taken, in order. An op that doesn't fit this plan is skipped and reported; the rest still apply,
 * so a proposal that went stale in one place can still be looked at. `skip` leaves out ops the household didn't choose.
 */
export function applyOps(plan: Plan, ops: Op[], skip: ReadonlySet<number> = new Set()): Applied {
  let next = plan;
  const saw: string[] = [];
  const text: string[] = [];
  const problems: Applied["problems"] = [];
  ops.forEach((op, at) => {
    saw.push(current(next, op) ?? "Not in the plan");
    text.push(opText(next, op));
    if (skip.has(at)) return;
    const why = whyNot(next, op);
    if (why) problems.push({ at, why });
    else next = applyOp(next, op);
  });
  return { plan: next, saw, text, problems };
}
