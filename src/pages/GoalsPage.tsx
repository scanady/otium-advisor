import { Plus, Trash2 } from "lucide-react";
import type { UpdatePlan } from "../App";
import { NumberField, WhenPicker } from "../components/fields";
import type { Result } from "../engine";
import { money } from "../format";
import { CATEGORY_LABEL, newId, type Goal, type GoalCategory, type Plan } from "../plan";

interface Props {
  plan: Plan;
  result: Result;
  update: UpdatePlan;
}

export function GoalsPage({ plan, result, update }: Props) {
  const setGoal = (id: string, patch: Partial<Goal>) =>
    update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
  const impact = new Map(result.goals.map((g) => [g.id, g]));

  return (
    <div className="page">
      <header className="page__head">
        <h1>Goals</h1>
        <p className="page__lede">
          What your freedom period should hold, in today's dollars. Recurring goals are per year; one-time goals are paid once.
        </p>
      </header>

      <section className="card card--flush">
        <div className="goal-grid goal-grid--head" aria-hidden>
          <span>Goal</span>
          <span>Cost</span>
          <span>When</span>
          <span className="num">Share of nest egg</span>
          <span />
        </div>
        <ul className="goal-list">
          {plan.goals.map((g) => {
            const i = impact.get(g.id);
            return (
              <li key={g.id} className="goal-grid">
                <div className="goal-name">
                  <input className="text-input" aria-label="Goal name" value={g.name} onChange={(e) => setGoal(g.id, { name: e.target.value })} />
                  <select aria-label="Category" value={g.category} onChange={(e) => setGoal(g.id, { category: e.target.value as GoalCategory })}>
                    {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div className="goal-cost">
                  <NumberField kind="money" label="Amount" value={g.amount} min={0} width="8.5rem" onChange={(amount) => setGoal(g.id, { amount })} />
                  <span className="times" aria-hidden>×</span>
                  <NumberField label="How many" value={g.count} min={0} width="3.5rem" onChange={(count) => setGoal(g.id, { count })} />
                  <select aria-label="Frequency" value={g.frequency} onChange={(e) => setGoal(g.id, { frequency: e.target.value as Goal["frequency"] })}>
                    <option value="annual">per year</option>
                    <option value="once">one time</option>
                  </select>
                </div>
                <div className="goal-when">
                  <span className="goal-when__row">
                    <span className="goal-when__label">{g.frequency === "once" ? "On" : "From"}</span>
                    <WhenPicker label="Starts" value={g.start} people={plan.people} onChange={(start) => setGoal(g.id, { start })} />
                  </span>
                  {g.frequency === "annual" && (
                    <span className="goal-when__row">
                      <span className="goal-when__label">Until</span>
                      <WhenPicker label="Ends" value={g.end} people={plan.people} allowEnd onChange={(end) => setGoal(g.id, { end })} />
                    </span>
                  )}
                </div>
                <div className="num goal-share">
                  {money(i?.nestEggShare ?? 0)}
                  {i && i.beforeFreedom > 0 && <span className="cell-note">{money(i.beforeFreedom)} before freedom</span>}
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={`Remove ${g.name || "goal"}`}
                  onClick={() => update((p) => ({ ...p, goals: p.goals.filter((x) => x.id !== g.id) }))}
                >
                  <Trash2 size={16} strokeWidth={1.75} />
                </button>
              </li>
            );
          })}
        </ul>
        {plan.goals.length === 0 && <p className="empty">No goals yet. Add what your freedom years should include, starting with everyday living.</p>}
        <div className="card__foot">
          <button
            type="button"
            className="btn"
            onClick={() =>
              update((p) => ({
                ...p,
                goals: [
                  ...p.goals,
                  { id: newId(), name: "", category: "other", amount: 0, count: 1, frequency: "annual", start: { type: "freedom" }, end: { type: "end" } },
                ],
              }))
            }
          >
            <Plus size={16} strokeWidth={2} aria-hidden /> Add goal
          </button>
        </div>
      </section>
    </div>
  );
}
