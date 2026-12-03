import { useState, type ReactNode } from "react";
import type { AgendaItem } from "../../decide/agenda";
import { confidenceOf, planCell, recordDecision, type DecisionView } from "../../decisions";
import { firstSentence } from "../../decide/agenda";
import { chancePercent } from "../../format";
import { nameOf } from "../../people";
import { PRIORITY_LABEL, type Plan, type Vote } from "../../plan";
import type { UpdatePlan } from "../types";
import { Dock } from "./Dock";
import { useItemDraft } from "./itemDraft";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { dateText } from "./shared";

const voteLabel = (v: Vote | null | undefined) => (v === "skip" ? "leave it out" : v ? PRIORITY_LABEL[v].toLowerCase() : "no view");

interface Props {
  item: AgendaItem;
  plan: Plan;
  update: UpdatePlan;
  hrefOf: (id: string) => string;
  today: Date;
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
  onDecided: (chose: string) => void;
  actions: ReactNode;
}

/**
 * The goals the two of you see differently, as one conversation: each with both views and a choice of
 * need, want or wish, then one agreement for all of them.
 */
export function GoalsPane({ item, plan, update, hrefOf, today, checked, onToggle, onDecided, actions }: Props) {
  const views = item.views ?? [];
  const open = views.filter((v) => !v.status.record || v.status.revisit.length > 0);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [saved, keepDraft, dropDraft] = useItemDraft(item.id);
  const couple = plan.people.length > 1;
  const pickedOf = (v: DecisionView) => choice[v.decision.key] ?? v.advice.recommended ?? v.decision.options.find((o) => o.current)?.id ?? null;
  const pending = open.some((v) => v.evaluated.some((e) => !e.metrics));
  // The ticks are for the goals as marked: mark one differently and they are asked for again.
  const marked = open.map((v) => `${v.decision.key}=${pickedOf(v)}`).join(",");
  const sameMarks = pending ? saved.agreedTo !== null : saved.agreedTo === marked;
  const agreed = sameMarks && saved.agreed.length === plan.people.length ? saved.agreed : plan.people.map(() => false);
  const allAgree = agreed.every(Boolean);
  const settled = open.length === 0;
  // How sure the suggestion for a goal is, one click away under it.
  const sure = (v: DecisionView) => {
    const c = confidenceOf(v.evaluated, v.advice, plan.objective, v.decision.priced);
    if (!c) return null;
    return (
      <details className="gd-goal__sure">
        <summary>How sure: {c.label.toLowerCase()}</summary>
        <p className="note">{c.text}</p>
        {c.flip && (
          <p className="note">
            <b>What would flip it:</b> {c.flip}
          </p>
        )}
      </details>
    );
  };

  const decide = () => {
    update(
      (p) =>
        open.reduce((acc, v) => {
          const option = v.decision.options.find((o) => o.id === pickedOf(v));
          if (!option) return acc;
          return recordDecision(acc, v.decision, option, { agreed, note: saved.note, advice: v.advice, metrics: v.evaluated.find((e) => e.option.id === option.id)?.metrics ?? null }, today);
        }, p),
      { undo: `Decided: ${open.length === 1 ? "one goal" : `${open.length} goals`}` },
    );
    dropDraft();
    onDecided(open.length === 1 ? "one goal as marked" : `${open.length} goals as marked`);
  };

  return (
    <article className="gd-decision" aria-labelledby="gd-goals-h">
      <header className="gd-head">
        <div>
          <h2 id="gd-goals-h">{item.title}</h2>
          <p className="gd-head__tags">
            <span>For the two of you</span>
          </p>
        </div>
      </header>
      <p className="comment gd-why">
        <b>Why now:</b> {item.why}
      </p>

      {settled ? (
        <p className="comment">
          Settled{item.decidedOn ? ` ${dateText(item.decidedOn)}` : ""}: {views.map((v) => `${plan.goals.find((g) => `goal-priority:${g.id}` === v.decision.key)?.name ?? "A goal"}, ${v.status.record?.choiceLabel.toLowerCase()}`).join("; ")}.
        </p>
      ) : (
        <ul className="gd-goals">
          {open.map((v) => {
            const d = v.decision;
            const g = plan.goals.find((x) => `goal-priority:${x.id}` === d.key);
            const picked = pickedOf(v);
            const metrics = v.evaluated.find((e) => e.option.id === picked)?.metrics ?? null;
            return (
              <li key={d.key} className="gd-goal">
                <div className="gd-goal__what">
                  <b>{g?.name.trim() || "This goal"}</b>
                  <span className="note">
                    {g ? plan.people.map((p, i) => `${nameOf(p, i)}: ${voteLabel(g.votes[i])}`).join(" · ") : ""}
                  </span>
                </div>
                <fieldset className="gd-goal__opts">
                  <legend className="sr-only">What {g?.name ?? "this goal"} is to the plan</legend>
                  {d.options.map((o) => (
                    <label key={o.id} className={`gd-pill${picked === o.id ? " is-picked" : ""}`}>
                      <input type="radio" name={`gd-goal-${d.key}`} checked={picked === o.id} onChange={() => setChoice((c) => ({ ...c, [d.key]: o.id }))} />
                      {o.label}
                      {v.advice.recommended === o.id && <span className="gd-pill__rec">suggested</span>}
                    </label>
                  ))}
                </fieldset>
                <p className="note gd-goal__why">
                  {picked === v.advice.recommended ? (
                    firstSentence(v.advice.reason)
                  ) : metrics ? (
                    <>
                      {planCell(metrics).text === "core ✓" ? "Freedom funded on your plan" : `On your plan, ${planCell(metrics).text}`}. Needs last to the end in <span data-markets>{chancePercent(metrics.needsHold)}</span> of market runs.
                    </>
                  ) : (
                    "Working out the figures…"
                  )}
                </p>
                {sure(v)}
              </li>
            );
          })}
        </ul>
      )}
      {!settled && <RestsOn checks={open[0].status.checks} plan={plan} update={update} today={today} hrefOf={hrefOf} />}

      <Questions item={item} checked={checked} onToggle={onToggle} />

      <Dock
        plan={plan}
        signing={!settled}
        agreed={agreed}
        agreeDisabled={pending}
        onAgree={(a) => keepDraft({ agreed: a, agreedTo: marked })}
        note={saved.note}
        onNote={(text) => keepDraft({ note: text })}
        decideLabel={`Decide: ${open.length === 1 ? "the goal" : `all ${open.length} goals`} as marked`}
        canDecide={!pending && allAgree}
        hint={pending ? "Working out the figures. You can decide once they're in." : allAgree ? null : couple ? "Each of you ticks to agree before it's recorded." : "Tick to record it."}
        onDecide={decide}
        actions={actions}
      />
    </article>
  );
}
