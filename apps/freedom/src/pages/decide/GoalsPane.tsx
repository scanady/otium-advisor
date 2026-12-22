import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import type { AgendaItem } from "../../decide/agenda";
import { metricsOf, recordDecision, type DecisionView } from "../../decisions";
import type { Result } from "@kumiren/engine";
import { chancePercent, fundedPercent } from "@kumiren/engine/format";
import { nameOf, youAll } from "@kumiren/engine/people";
import { PRIORITY_LABEL, type Plan, type Vote } from "@kumiren/engine/plan";
import { useProjection } from "../../useProjection";
import type { UpdatePlan } from "../types";
import { Dock } from "./Dock";
import { useItemDraft } from "./itemDraft";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { dateText } from "./shared";
import { Behind, Suggestion } from "./ItemParts";
import { Avatar } from "../../components/Avatar";
import { votePrompt } from "../../votes";

const voteLabel = (v: Vote) => (v === "skip" ? "Leave out" : PRIORITY_LABEL[v]);
const omit = (r: Record<string, string>, key: string) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== key));

interface Props {
  item: AgendaItem;
  plan: Plan;
  result: Result;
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
export function GoalsPane({ item, plan, result, update, hrefOf, today, checked, onToggle, onDecided, actions }: Props) {
  const views = item.views ?? [];
  const open = views.filter((v) => !v.status.record || v.status.revisit.length > 0);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [saved, keepDraft, dropDraft] = useItemDraft(item.id);
  const couple = plan.people.length > 1;
  const names: [string, string] = [plan.people[0] ? nameOf(plan.people[0], 0) : "One of you", plan.people[1] ? nameOf(plan.people[1], 1) : "the other"];
  const goalOf = (v: DecisionView) => plan.goals.find((x) => `goal-priority:${x.id}` === v.decision.key);
  const differing = open.filter((v) => !choice[v.decision.key]);
  const agreedOn = open.filter((v) => choice[v.decision.key]);
  const pending = open.some((v) => v.evaluated.some((e) => !e.metrics));
  // The ticks are for the goals as marked: mark one differently and they are asked for again.
  const marked = open.map((v) => `${v.decision.key}=${choice[v.decision.key] ?? ""}`).join(",");
  const sameMarks = pending ? saved.agreedTo !== null : saved.agreedTo === marked;
  const agreed = sameMarks && saved.agreed.length === plan.people.length ? saved.agreed : plan.people.map(() => false);
  const allAgree = agreed.every(Boolean);
  // Talk about the goal where the two views are furthest apart first; the rest wait behind it.
  const metricFor = (v: DecisionView, vote: Vote | null | undefined) => v.evaluated.find((e) => e.option.id === vote)?.metrics ?? null;
  const spread = (v: DecisionView) => {
    const g = goalOf(v);
    const [a, b] = [metricFor(v, g?.votes[0]), metricFor(v, g?.votes[1])];
    return a && b ? Math.abs(a.coreOnPlan - b.coreOnPlan) + Math.abs(a.needsHold - b.needsHold) : 0;
  };
  const [focus, ...others] = [...differing].sort((x, y) => spread(y) - spread(x));
  // What every goal agreed so far does together, before either of you ticks.
  const together = useMemo(
    () =>
      agreedOn.length === 0
        ? null
        : agreedOn.reduce((acc, v) => {
            const option = v.decision.options.find((o) => o.id === choice[v.decision.key]);
            return option?.apply ? option.apply(acc) : acc;
          }, plan),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, item.views, Object.entries(choice).join(",")],
  );
  const combined = useProjection(useDeferredValue(together), today, result);
  const combinedNow = combined.result?.odds.markets && !combined.settling ? metricsOf(combined.result) : null;
  const planNow = result.odds.markets ? metricsOf(result) : null;
  const settled = open.length === 0;

  const decide = () => {
    update(
      (p) =>
        open.reduce((acc, v) => {
          const option = v.decision.options.find((o) => o.id === choice[v.decision.key]);
          if (!option) return acc;
          return recordDecision(acc, v.decision, option, { agreed, note: saved.note, advice: v.advice, metrics: v.evaluated.find((e) => e.option.id === option.id)?.metrics ?? null }, today);
        }, p),
      { undo: `Decided: ${open.length === 1 ? "one goal" : `${open.length} goals`}` },
    );
    dropDraft();
    onDecided(open.length === 1 ? "one goal as agreed" : `${open.length} goals as agreed`);
  };

  // One goal: both views, what to ask each other, what each way of agreeing does to the plan, then the choice.
  const renderRow = (v: DecisionView) => {
    const d = v.decision;
    const g = goalOf(v);
    const [a, b] = [g?.votes[0], g?.votes[1]];
    const label = g?.name.trim() || "this goal";
    const ways = a && b ? d.options.filter((o) => o.id === a || o.id === b) : [];
    return (
      <li key={d.key} className="gd-goal">
        <div className="gd-goal__what">
          <b>{label}</b>
          {a && b && (
            <span className="gd-views">
              {[a, b].map((vote, i) => (
                <span className="gd-view" key={i}>
                  <Avatar index={i} name={names[i]} size={24} />
                  <span className="sr-only">{names[i]}: </span>
                  <b>{voteLabel(vote)}</b>
                </span>
              ))}
            </span>
          )}
        </div>
        {a && b && <p className="comment gd-talk">{votePrompt(a, b, names)}</p>}
        {ways.length > 0 && (
          <ul className="gd-impact">
            {ways.map((o) => {
              const m = v.evaluated.find((e) => e.option.id === o.id)?.metrics;
              return (
                <li key={o.id} className="note">
                  <b>As {o.label.toLowerCase()}:</b> {m ? `core ${fundedPercent(m.coreOnPlan)} funded, needs last to the end in ${chancePercent(m.needsHold)} of market runs.` : "working out the figures…"}
                </li>
              );
            })}
          </ul>
        )}
        {ways.length > 0 && (
          <span className="gd-talk__actions">
            <span>Agree on</span>
            {ways.map((o) => (
              <button key={o.id} type="button" className="btn btn--line btn--sm" aria-label={`Agree on ${o.label} for ${label}`} onClick={() => setChoice((c) => ({ ...c, [d.key]: o.id }))}>
                {o.label}
              </button>
            ))}
          </span>
        )}
      </li>
    );
  };
  const renderFocus = (v: DecisionView) => <ul className="gd-goals">{renderRow(v)}</ul>;

  return (
    <article className="gd-decision" aria-labelledby="gd-goals-h">
      <header className="gd-head">
        <div>
          <h2 id="gd-goals-h">{item.title}</h2>
          <p className="gd-head__tags">
            <span>For {youAll(plan.people)}</span>
          </p>
        </div>
      </header>
      <p className="gd-finding">{item.why}</p>

      {settled ? (
        <p className="comment">
          Settled{item.decidedOn ? ` ${dateText(item.decidedOn)}` : ""}: {views.map((v) => `${plan.goals.find((g) => `goal-priority:${g.id}` === v.decision.key)?.name ?? "A goal"}, ${v.status.record?.choiceLabel.toLowerCase()}`).join("; ")}.
        </p>
      ) : (
        <>
          <Suggestion rests={<RestsOn checks={open[0].status.checks} plan={plan} update={update} today={today} hrefOf={hrefOf} />}>
            <b>Suggested:</b> agree each one out loud, starting with the biggest. Until you do, the plan uses the higher of your two views.
          </Suggestion>
          {differing.length > 0 && (
            <fieldset className="gd-options gd-options--plain">
              <legend className="gd-h">Where you differ</legend>
              {focus && renderFocus(focus)}
              {others.length > 0 && (
                <details className="gd-others">
                  <summary>
                    {others.length} other {others.length === 1 ? "difference" : "differences"}
                  </summary>
                  <ul className="gd-goals">{others.map((v) => renderRow(v))}</ul>
                </details>
              )}
            </fieldset>
          )}
          {combinedNow && agreedOn.length > 0 && (
            <p className="note gd-together" role="status">
              <b>Together, your choices:</b> the core would be {fundedPercent(combinedNow.coreOnPlan)} funded and needs would last to the end in {chancePercent(combinedNow.needsHold)} of market runs
              {planNow ? `, from ${fundedPercent(planNow.coreOnPlan)} and ${chancePercent(planNow.needsHold)} now` : ""}.
            </p>
          )}
          {agreedOn.length > 0 && (
            <section className="gd-agreed" aria-label="Goals you agree on">
              <p className="note">{differing.length > 0 ? "Agreed so far" : "You agree on"}</p>
              <ul>
                {agreedOn.map((v) => (
                  <li key={v.decision.key}>
                    <span>
                      <b>{goalOf(v)?.name.trim() || "This goal"}</b>: {v.decision.options.find((o) => o.id === choice[v.decision.key])?.label.toLowerCase()}
                    </span>
                    <button type="button" className="link" aria-label={`Change ${goalOf(v)?.name.trim() || "this goal"}`} onClick={() => setChoice((c) => omit(c, v.decision.key))}>
                      Change
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {item.questions.length > 0 && (
        <Behind title="Talk it over">
          <Questions item={item} checked={checked} onToggle={onToggle} people={plan.people} />
        </Behind>
      )}

      <Dock
        plan={plan}
        signing={!settled}
        agreed={agreed}
        agreeDisabled={pending || differing.length > 0}
        onAgree={(a) => keepDraft({ agreed: a, agreedTo: marked })}
        note={saved.note}
        onNote={(text) => keepDraft({ note: text })}
        decideLabel={`Decide: ${open.length === 1 ? "the goal" : `all ${open.length} goals`} as agreed`}
        canDecide={!pending && differing.length === 0 && allAgree}
        hint={
          differing.length > 0
            ? `${differing.length} ${differing.length === 1 ? "goal still differs" : "goals still differ"}`
            : pending
              ? "Working out the figures. You can decide once they're in."
              : allAgree
                ? null
                : couple
                  ? "Each of you ticks to agree before it's recorded."
                  : "Tick to record it."
        }
        onDecide={decide}
        actions={actions}
      />
    </article>
  );
}
