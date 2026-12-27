import { Check, Circle, CircleAlert } from "lucide-react";
import { chancePercent, estimate, money, percent } from "@kumiren/engine/format";
import type { Result } from "@kumiren/engine";
import { confirmedSaving, type Goal, type Plan } from "@kumiren/engine/plan";
import { countStandings, type Standing, type Status } from "@kumiren/engine/scoreboard";
import { hrefTo } from "../routes";
import "./Standing.css";

export const STATUS: Record<Status, string> = { track: "On track", risk: "At risk", short: "Not funded yet" };

/** Where a goal stands, in its one look. */
export const StandingTag = ({ status, children }: { status: Status; children?: string }) => (
  <span className={`standing standing--${status}`}>
    {status === "track" ? <Check size={15} strokeWidth={2.6} aria-hidden /> : status === "risk" ? <CircleAlert size={15} strokeWidth={2.2} aria-hidden /> : <Circle size={13} strokeWidth={2.4} aria-hidden />}
    {children ?? STATUS[status]}
  </span>
);

/** "3 on track, 2 at risk and 1 not fully funded": only what there is. */
export function countWords(scores: Map<string, Standing>): string {
  const n = countStandings(scores);
  const words: Record<Status, string> = { track: "on track", risk: "at risk", short: "not fully funded" };
  const parts = (["track", "risk", "short"] as const).filter((s) => n[s] > 0).map((s) => `${n[s]} ${words[s]}`);
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** Why it stands there, and what it rests on. */
export function StandingWhy({ standing: s, goal, plan, result, group, again, onOrder }: { standing: Standing; goal: Goal | null; plan: Plan; result: Result; /** Said once for every goal of its kind. */ group?: boolean; /** The reason has been given above. */ again?: boolean; /** Goes to what is cut first. */ onOrder: () => void }) {
  const markets = result.odds.markets;
  const it = group ? "these" : "it";
  const { leaving } = result.onPlan;
  /** What they leave is cut after this goal, so it is paid for first. */
  const behind = goal !== null && goal.priority !== "need" && plan.legacy.mode !== "spend" && plan.cutOrder.indexOf(goal.priority) < plan.cutOrder.indexOf("legacy");
  const change = (
    <button type="button" className="link" onClick={onOrder}>
      Change the order
    </button>
  );
  if (s.status === "short") {
    if (goal === null) return <p className="note">{leaving ? `About ${estimate(Math.max(0, leaving.amount))} of the ${estimate(leaving.planned)} you mean to leave.` : "Your plan leaves less than you mean to."}</p>;
    if (behind && !again && leaving && leaving.amount > 0) return <p className="note">What you leave is paid for before {it}, and takes about {estimate(leaving.amount)}. {change}</p>;
    return again ? null : <p className="note">Your plan doesn't fund {it} in full yet.</p>;
  }
  if (s.why === "saving")
    return (
      <p className="note">
        {group ? "These count" : "It counts"} on saving {money(plan.savings.monthlyContribution)} a month. You've confirmed {money(confirmedSaving(plan))}.{" "}
        <a className="link" href={hrefTo("todo")}>
          See To do
        </a>
      </p>
    );
  if (goal?.priority === "need" && markets) {
    const says = `Needs last to the end in ${chancePercent(markets.needsHold)} of market runs`;
    return <p className="note">{s.status === "track" ? `Your plan funds ${it}. ${says}.` : `Your plan funds ${it}, but ${says.charAt(0).toLowerCase()}${says.slice(1)}. Your bar is ${percent(plan.objective.needsHold)}.`}</p>;
  }
  if (s.status === "track") return <p className="note">Your plan funds it, and so does a worse market.</p>;
  if (goal === null) return <p className="note">Your plan leaves all of it. A worse market would leave less.</p>;
  return (
    <p className="note">
      Your plan funds {it}. A worse market wouldn't{behind && !again ? <>, because what you leave is cut last. {change}</> : "."}
    </p>
  );
}
