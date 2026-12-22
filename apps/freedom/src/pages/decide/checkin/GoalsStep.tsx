import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Avatar } from "../../../components/Avatar";
import { Segmented } from "../../../components/fields";
import { plural } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { GOAL_TEMPLATES, PRIORITIES, PRIORITY_HINT, PRIORITY_LABEL, type Goal, type Priority, type Vote } from "@kumiren/engine/plan";
import { PRIORITY_OPTIONS, TIER_TITLE, VOTE_OPTIONS, alignment, votePrompt, votesOf } from "../../../votes";
import { Chips, type Ctx, NewGoalFields, addGoalFrom, patchGoalIn, removeGoalFrom, yearlyWords } from "./shared";

export function GoalsStep({ plan, before, update }: Ctx) {
  const people = plan.people;
  const paired = people.length >= 2;
  const [mode, setMode] = useState<"together" | "each">("together");
  const names: [string, string] = [people[0] ? nameOf(people[0], 0) : "One of you", people[1] ? nameOf(people[1], 1) : "the other"];
  const showEach = paired && mode === "each";

  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({
      ...p,
      goals: p.goals.map((g) => (g.id === id ? { ...g, votes: Array.from({ length: p.people.length }, (_, i) => (i === person ? vote : (g.votes[i] ?? null))) } : g)),
    }));
  /** Settle a goal on one priority: the plan uses it and both of you have said it. */
  const agree = (g: Goal, priority: Priority) =>
    update((p) => ({ ...p, goals: p.goals.map((x) => (x.id === g.id ? { ...x, priority, votes: p.people.map(() => priority) } : x)) }));

  // A kind already on the list isn't offered again; "Something else" always is.
  // These kinds have one home on the list however the household named it ("Tampa residence: tax, insurance, upkeep" is home upkeep); trips, family gifts and the like are told apart by name.
  const have = new Set(plan.goals.map((g) => g.name.trim().toLowerCase()));
  const haveKind = new Set(plan.goals.map((g) => g.category));
  const ONE_OF_A_KIND = new Set(["living", "home", "property", "giving"]);
  const offered = GOAL_TEMPLATES.filter((t) => t.label === "Something else" || !(have.has(t.goal.name.toLowerCase()) || (ONE_OF_A_KIND.has(t.goal.category) && haveKind.has(t.goal.category)))).map((t) => t.label);

  const counts = { agree: 0, differ: 0, open: 0 };
  for (const g of plan.goals) counts[alignment(g, paired)]++;
  const total = plan.goals.length;

  return (
    <>
      {paired && (
        <div className="ci-group">
          <Segmented
            label="How you set priorities"
            value={mode}
            options={[
              { value: "together", label: "Decide together", title: "Set one agreed priority for each goal" },
              { value: "each", label: "Each of you", title: "Each of you says how you see every goal" },
            ]}
            onChange={setMode}
          />
          <p className="comment" aria-live="polite">
            {total === 0
              ? "No goals yet. Add one below."
              : counts.open === total
                ? "Neither of you has said how you see these yet. Take turns: each of you answers every goal."
                : counts.differ === 0 && counts.open === 0
                  ? `You agree on all ${total} ${plural(total, "goal", "goals")}.`
                  : `You agree on ${counts.agree} of ${total}. ${counts.differ > 0 ? `You see ${counts.differ} differently: talk those through.` : ""}${counts.open > 0 ? ` ${counts.open} still ${plural(counts.open, "needs", "need")} an answer.` : ""}`}
          </p>
          {showEach && <p className="note">The plan uses the agreed priority. Where you differ, talk it through and settle on one.</p>}
        </div>
      )}

      {PRIORITIES.map((priority) => {
        const goals = plan.goals.filter((g) => g.priority === priority);
        return (
          <section key={priority} className={`ci-tier ci-tier--${priority}`} aria-label={TIER_TITLE[priority]}>
            <div className="ci-tier__head">
              <h3>{TIER_TITLE[priority]}</h3>
              <span>{PRIORITY_HINT[priority]}</span>
            </div>
            {goals.length === 0 ? (
              <p className="note ci-tier__empty">Nothing here. Move a goal here, or add one below.</p>
            ) : (
              <ul className="ci-goals">
                {goals.map((g) => {
                  const votes = votesOf(g, people.length);
                  const state = alignment(g, paired);
                  const a = votes[0];
                  const b = votes[1];
                  const label = g.name.trim() || "this goal";
                  const isNew = !before.goals.some((x) => x.id === g.id);
                  const bothSame = paired && a !== null && a === b && a !== "skip" && a !== g.priority ? (a as Priority) : null;
                  return (
                    <li key={g.id} className={`ci-goal${state === "differ" && showEach ? " is-differ" : ""}`}>
                      <div className="ci-goal__main">
                        <div className="ci-goal__name">
                          {isNew ? (
                            <NewGoalFields goal={g} update={update} />
                          ) : (
                            <>
                              <b>{label}</b>
                              <small>{g.amount > 0 ? yearlyWords(g).replace(" a year", g.frequency === "once" ? "" : " a year") : "Not priced yet"}</small>
                            </>
                          )}
                        </div>
                        <div className="ci-goal__ctl">
                          {showEach ? (
                            people.slice(0, 2).map((p, i) => (
                              <span className="ci-vote" key={i}>
                                <Avatar index={i} name={p.name} />
                                <Segmented size="sm" label={`${nameOf(p, i)}'s view of ${label}`} value={votes[i]} options={VOTE_OPTIONS} onChange={(v) => setVote(g.id, i, v)} />
                              </span>
                            ))
                          ) : (
                            <Segmented size="sm" label={`Agreed priority for ${label}`} value={g.priority} options={PRIORITY_OPTIONS} onChange={(p) => patchGoalIn(update, g.id, { priority: p })} />
                          )}
                        </div>
                        <button type="button" className="icon-btn" aria-label={`Remove ${label}`} onClick={() => removeGoalFrom(update, g.id, g.name)}>
                          <Trash2 size={16} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                      {showEach && state === "differ" && a !== null && b !== null && (
                        <div className="ci-talk">
                          <p className="comment">
                            {names[0]}: <b>{PRIORITY_LABEL[a]}</b> · {names[1]}: <b>{PRIORITY_LABEL[b]}</b>. {votePrompt(a, b, names)}
                          </p>
                          <span className="ci-talk__actions">
                            <span>Agree on</span>
                            {PRIORITIES.filter((p) => p === a || p === b).map((p) => (
                              <button key={p} type="button" className="btn btn--line btn--sm" aria-label={`Agree on ${PRIORITY_LABEL[p]} for ${label}`} onClick={() => agree(g, p)}>
                                {PRIORITY_LABEL[p]}
                              </button>
                            ))}
                          </span>
                        </div>
                      )}
                      {showEach && state !== "differ" && bothSame && (
                        <p className="ci-talk ci-talk--same">
                          <span>
                            You both said <b>{PRIORITY_LABEL[bothSame]}</b>; the plan has <b>{PRIORITY_LABEL[g.priority]}</b>.
                          </span>
                          <button type="button" className="link" aria-label={`Use ${PRIORITY_LABEL[bothSame]} for ${label}`} onClick={() => agree(g, bothSame)}>
                            Use {PRIORITY_LABEL[bothSame]}
                          </button>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}

      <div className="ci-group">
        <Chips label="Add a goal" templates={offered} onAdd={(t) => addGoalFrom(update, t)} />
      </div>
    </>
  );
}
