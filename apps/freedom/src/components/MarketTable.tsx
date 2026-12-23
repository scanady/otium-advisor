import "./PhoneFold.css";
import type { Funding, MarketPick, Result } from "@kumiren/engine";
import { estimate, percent } from "@kumiren/engine/format";
import "./MarketTable.css";

/** One goal's state in one view: "Funded", "Cut", "40% funded". What you leave says the amount. */
function cell(f: Funding | undefined, pick: MarketPick | null, plan: Result["onPlan"]): string {
  if (!f) return "—";
  if (f.kind === "leave") {
    if (!pick) return estimate(plan.leave * f.funded);
    if (!pick.leave) return "—";
    // A good market can leave several times the plan; a bare figure there reads as a promise.
    return pick.leave.amount > pick.leave.planned * 1.5 ? "More than planned" : `about ${estimate(pick.leave.amount)}`;
  }
  if (f.funded >= 0.995) return "Funded";
  return f.funded <= 0.005 ? "Cut" : `${percent(f.funded)} funded`;
}

/**
 * Every goal, and what you leave, on your plan and in a worse and a better market: the full table behind the lines that
 * name only what changes. Goals in the order they are funded.
 */
export function MarketTable({ result, summary = "Every goal, market by market" }: { result: Result; summary?: string }) {
  const m = result.odds.markets;
  if (!m) return null;
  const planned = result.onPlan.layers.flatMap((l) => l.items);
  const by = (pick: MarketPick) => new Map(pick.funding.map((f) => [f.id, f]));
  const worse = by(m.worse);
  const better = by(m.better);
  const rows = planned.filter((f) => f.layer !== "needs" || worse.get(f.id));
  if (rows.length === 0) return null;
  return (
    <details className="mtable">
      <summary className="link">{summary}</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">Goal</th>
            <th scope="col">Your plan</th>
            <th scope="col">Worse market</th>
            <th scope="col">Better market</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.id}>
              <th scope="row">{f.kind === "leave" ? "What you leave" : f.name.trim() || "Unnamed goal"}</th>
              <td data-state={f.funded >= 0.995 ? "funded" : f.funded <= 0.005 ? "cut" : "part"}>{cell(f, null, result.onPlan)}</td>
              <td data-markets data-state={(worse.get(f.id)?.funded ?? 0) >= 0.995 ? "funded" : (worse.get(f.id)?.funded ?? 0) <= 0.005 ? "cut" : "part"}>
                {cell(worse.get(f.id), m.worse, result.onPlan)}
              </td>
              <td data-markets data-state={(better.get(f.id)?.funded ?? 0) >= 0.995 ? "funded" : (better.get(f.id)?.funded ?? 0) <= 0.005 ? "cut" : "part"}>
                {cell(better.get(f.id), m.better, result.onPlan)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
