import { Building2, Car, GraduationCap, Gift, HandHeart, Home, Plane, Plus, ShoppingBasket, Sparkles, Tent, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { addFromTemplate, removeGoal } from "@kumiren/engine/assets";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { CharCount, WhenPicker } from "../../components/fields";
import { costWords } from "../../goaltext";
import { estimate } from "@kumiren/engine/format";
import { Avatar } from "@kumiren/ui/Avatar";
import { goalsCost, takeHomePay } from "./plan-edits";
import { realityLine } from "../../decisions/helpers";
import { listedGoals, purchaseOf, withPriority, GOAL_TEMPLATES, newId, PRIORITIES, PRIORITY_LABEL, type Goal, type GoalTemplate, type Person, type Plan, type Priority, type Vote } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import { PRIORITY_OPTIONS, VOTE_OPTIONS, votesDiffer } from "../../votes";
import type { UpdatePlan } from "../types";
import { Q } from "./shared";

const TEMPLATE_ICON: Record<string, LucideIcon> = {
  "Everyday living": ShoppingBasket,
  "Home upkeep": Home,
  "Second home": Building2,
  "Big trips": Plane,
  "Small trips": Tent,
  "Car every 8 years": Car,
  "Help with education": GraduationCap,
  "Gifts to family": Gift,
  "Charitable giving": HandHeart,
  "Something else": Sparkles,
};

/** The most a goal's note holds. */
const NOTE_MAX = 500;

const RANK: Record<Priority, number> = { need: 2, want: 1, wish: 0 };

/** The household priority from each person's vote: the more important one wins; skips don't count. */
function agreedPriority(votes: (Vote | null)[], current: Priority): Priority {
  const given = votes.filter((v): v is Priority => v !== null && v !== "skip");
  return given.length === 0 ? current : given.reduce((best, v) => (RANK[v] > RANK[best] ? v : best));
}

/** How often it costs, beside the amount field: "a year", "2 × a year", "once", "every 8 years". */
function cadence(g: Goal, after = false): string {
  if (g.frequency === "once") return g.count > 1 ? `${g.count} times, once each` : "once";
  const every = Math.max(1, Math.round(g.everyYears));
  const times = g.count > 1 ? (after ? `× ${g.count} ` : `${g.count} × `) : "";
  return `${times}${every === 1 ? "a year" : `every ${every} years`}`;
}


export function GoalsStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const paired = people.length > 1;
  /** Whose answers the list shows: the plan's, settled together, or one person's own. */
  const [by, setBy] = useState<"us" | "0" | "1">("us");
  const person = paired && by !== "us" ? Number(by) : null;
  const [onlyDiffer, setOnlyDiffer] = useState(false);
  /** Only one goal's full editor is open at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Goals the household added with "Something else": their names stay editable. */
  const custom = useRef(new Set<string>());
  /** A switched-off goal keeps its numbers in case it is switched back on. */
  const stash = useRef(new Map<string, Goal>());

  const other = GOAL_TEMPLATES.find((t) => t.label === "Something else") as GoalTemplate;
  const templates = GOAL_TEMPLATES.filter((t) => t !== other);
  const byGoal = new Map<string, GoalTemplate>();
  const byTemplate = new Map<string, Goal>();
  const claim = (t: GoalTemplate, g: Goal | undefined) => {
    if (!g) return;
    byGoal.set(g.id, t);
    byTemplate.set(t.label, g);
  };
  const free = (x: Goal) => !custom.current.has(x.id) && !byGoal.has(x.id);
  // Exact names first, so a template never takes a goal that names another one; then the same kind of goal under the household's own name.
  const tied = (x: Goal, t: GoalTemplate) => !!x.asset === !!t.asset;
  for (const t of templates) claim(t, plan.goals.find((x) => x.name === t.goal.name && tied(x, t) && free(x)));
  for (const t of templates) {
    if (!byTemplate.has(t.label)) claim(t, plan.goals.find((x) => x.category === t.goal.category && x.frequency === t.goal.frequency && tied(x, t) && free(x)));
  }

  const patch = (id: string, change: Partial<Goal>) => update((p) => ({ ...p, goals: p.goals.map((g) => (g.id === id ? { ...g, ...change } : g)) }));
  /** `announce`: removed with the remove button, so Undo is offered; unticking a suggestion is its own way back. */
  const remove = (g: Goal, announce = false) => {
    const t = byGoal.get(g.id);
    if (t) stash.current.set(t.label, g);
    setEditing((e) => (e === g.id ? null : e));
    update((p) => removeGoal(p, g.id), announce ? { undo: `Removed ${g.name.trim() || t?.label || "the goal"}` } : undefined);
  };

  const toggle = (t: GoalTemplate) => {
    const on = byTemplate.get(t.label);
    if (on) {
      remove(on);
      return;
    }
    const back = stash.current.get(t.label);
    const id = back?.id ?? newId();
    update((p) => {
      if (!back) return addFromTemplate(p, t, id);
      const votes = p.people.map((_, i) => back.votes[i] ?? null);
      // A goal tied to an asset that is still here comes straight back; otherwise the template rebuilds the asset and the goal takes its old numbers.
      if (!back.asset || p.assets.some((a) => a.id === back.asset)) return { ...p, goals: [...p.goals, { ...back, votes }] };
      const rebuilt = addFromTemplate(p, t, id);
      const asset = rebuilt.goals.find((g) => g.id === id)?.asset;
      return { ...rebuilt, goals: rebuilt.goals.map((g) => (g.id === id ? { ...back, votes, asset } : g)) };
    });
    setEditing(id);
  };

  const addCustom = () => {
    const id = newId();
    custom.current.add(id);
    setFocusId(id);
    setEditing(id);
    update((p) => addFromTemplate(p, other, id));
  };

  const setPriority = (g: Goal, priority: Priority) => update((p) => withPriority({ ...p, goals: p.goals.map((x) => (x.id === g.id ? { ...x, votes: p.people.map(() => priority) } : x)) }, g.id, priority));
  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => {
      const g = p.goals.find((x) => x.id === id);
      if (!g) return p;
      const votes = p.people.map((_, i) => (i === person ? vote : (g.votes[i] ?? null)));
      return withPriority({ ...p, goals: p.goals.map((x) => (x.id === id ? { ...x, votes } : x)) }, id, agreedPriority(votes, g.priority));
    });

  const names: [string, string] = [people[0] ? nameOf(people[0], 0) : "One of you", people[1] ? nameOf(people[1], 1) : "the other"];
  /** Who has said how much every goal matters. */
  const listed = listedGoals(plan);
  const said = people.map((_, i) => listed.length > 0 && listed.every((g) => g.votes[i] != null));
  const allSaid = paired && said.every(Boolean);
  const differing = paired ? listed.filter(votesDiffer).length : 0;
  const filtering = onlyDiffer && differing > 0 && person === null;
  const priced = plan.goals.some((g) => g.amount > 0);
  const cost = goalsCost(plan.goals);
  /** Said once, beside the total: when the goals come to more than the pay they live on now. */
  const reality = realityLine(plan);
  /** Take-home pay is a fair first guess at a normal year's living, so Everyday living never starts as a sum to work out. */
  const livingGuess = takeHomePay(people);
  /** Chosen shapes in the order they are offered, then the household's own goals. */
  const rows = [...templates.flatMap((t) => byTemplate.get(t.label) ?? []), ...plan.goals.filter((g) => !byGoal.has(g.id))].filter((g) => person === null || !purchaseOf(plan, g));

  return (
    <>
      <div className="su-picker" role="group" aria-label="What freedom holds">
        {templates.map((t) => {
          const Icon = TEMPLATE_ICON[t.label] ?? Sparkles;
          return (
            <button key={t.label} type="button" role="checkbox" aria-checked={byTemplate.has(t.label)} className="su-pick" onClick={() => toggle(t)}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              <span className="su-pick__label">{t.label}</span>
              <i className="choice__dot" aria-hidden />
            </button>
          );
        })}
        <button type="button" className="su-pick su-pick--add" onClick={addCustom}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          <span className="su-pick__label">Something else</span>
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="su-empty">Nothing chosen yet.</p>
      ) : (
        <>
          <div className="su-listhead">
            <h3 className="su-h3">
              Your goals <span className="su-count">{rows.length}</span>
            </h3>
            {paired && (
              <Segmented
                label="Whose answers to show"
                size="sm"
                value={by}
                options={[
                  { value: "us", label: "Together" },
                  { value: "0", label: said[0] ? `${names[0]} ✓` : names[0] },
                  { value: "1", label: said[1] ? `${names[1]} ✓` : names[1] },
                ]}
                onChange={(v) => {
                  setBy(v);
                  setEditing(null);
                }}
              />
            )}
          </div>
          <p className="su-tiers">
            {person !== null && `How much does each goal matter to ${names[person]}? `}
            <b>Need</b>: must happen · <b>Want</b>: flexible · <b>Wish</b>: if things go well
          </p>
          {person === null && paired && !allSaid && <p className="note">Give each goal a cost here. Then take turns: choose a name above and say how much each one matters to you.</p>}
          {person === null && differing > 0 && (
            <div className="su-differ">
              <button type="button" className="chip" aria-pressed={filtering} onClick={() => setOnlyDiffer((v) => !v)}>
                You see {differing} differently
              </button>
              <span className="note">Tell each other why it matters, then agree.</span>
            </div>
          )}
          <ul className="su-goals">
            {rows.filter((g) => !filtering || (votesDiffer(g) && !purchaseOf(plan, g))).map((g) => (
              <GoalItem
                key={g.id}
                goal={g}
                part={purchaseOf(plan, g) !== undefined}
                tpl={byGoal.get(g.id)}
                suggest={byGoal.get(g.id)?.goal.name === "Everyday living" ? livingGuess : 0}
                people={people}
                person={person}
                                onVote={(v) => person !== null && setVote(g.id, person, v)}
                open={editing === g.id}
                autoFocus={focusId === g.id}
                onToggle={() => setEditing((e) => (e === g.id ? null : g.id))}
                onPatch={(change) => patch(g.id, change)}
                onPriority={(pr) => setPriority(g, pr)}
                onRemove={() => remove(g, true)}
              />
            ))}
          </ul>
          {person !== null && said[person] && (
            <p className="su-differ" role="status">
              <button type="button" className="btn btn--line btn--sm" onClick={() => setBy(allSaid ? "us" : person === 0 ? "1" : "0")}>
                {!allSaid ? `${names[person === 0 ? 1 : 0]}'s turn` : differing > 0 ? `Agree on ${differing} together` : "Back to the costs"}
              </button>
              {allSaid && differing === 0 && <span className="note">You see every goal the same way.</span>}
            </p>
          )}
          {priced && person === null && (
            <p className="su-total" role="status">
              Your goals so far: about <b className="num">{estimate(cost.yearly)}</b> a year
              {cost.oneOff > 0 && (
                <>
                  , plus <b className="num">{estimate(cost.oneOff)}</b> in one-off costs
                </>
              )}
              .<span className="su-total__note"> Built-in costs and tax come later.</span>
            </p>
          )}
          {reality && person === null && <p className="note">{reality}</p>}
        </>
      )}
    </>
  );
}

interface GoalItemProps {
  goal: Goal;
  /** It comes with a home they mean to buy, so it matters as much as the home does. */
  part: boolean;
  tpl: GoalTemplate | undefined;
  /** A yearly amount to offer while the cost is empty; 0 when there is none to offer. */
  suggest: number;
  people: Person[];
  /** Whose own answers the list shows; null for the plan's. */
  person: number | null;
  onVote: (v: Vote) => void;
  open: boolean;
  autoFocus: boolean;
  onToggle: () => void;
  onPatch: (change: Partial<Goal>) => void;
  onPriority: (p: Priority) => void;
  onRemove: () => void;
}

/** One line per goal with its cost field; the rest (how many, how often, when) opens underneath on request. */
function GoalItem({ goal: g, part, tpl, suggest, people, person, onVote, open, autoFocus, onToggle, onPatch, onPriority, onRemove }: GoalItemProps) {
  const costRef = useRef<HTMLSpanElement>(null);
  const Icon = (tpl && TEMPLATE_ICON[tpl.label]) || Sparkles;
  const recurring = g.frequency === "recurring";
  const shown = tpl && g.name === tpl.goal.name ? tpl.label : g.name.trim() || "Unnamed goal";
  const label = g.name.trim() ? shown : "this goal";
  const editorId = `su-edit-${g.id}`;
  /** The answers they could settle on: only what one of them said. */
  const differ = !part && people.length > 1 && votesDiffer(g);
  const agree = differ ? PRIORITIES.filter((p) => g.votes.includes(p)) : [];
  // One person's answers: the goal and the one question. That the other sees it differently waits for Together, so neither is steered.
  if (person !== null)
    return (
      <li id={g.id} className={`su-goal su-goal--${g.priority}`}>
        <div className="su-goal__line su-goal__line--rate">
          <span className="su-goal__icon" aria-hidden>
            <Icon size={16} strokeWidth={1.75} />
          </span>
          <span className="su-goal__text">
            <b className="su-goal__name">{shown}</b>
            <small>{g.amount > 0 ? `${estimate(g.amount)} ${cadence(g, true)}` : cadence(g)}</small>
          </span>
          <Segmented label={`${nameOf(people[person], person)}: how much does ${label} matter`} size="sm" value={g.votes[person] ?? null} options={VOTE_OPTIONS} onChange={onVote} />
        </div>
      </li>
    );
  return (
    <li id={g.id} className={`su-goal su-goal--${g.priority}${open ? " is-open" : ""}`}>
      <div className="su-goal__line">
        <span className="su-goal__icon" aria-hidden>
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <span className="su-goal__text">
          <b className="su-goal__name">{shown}</b>
          <small>{cadence(g)}</small>
        </span>
        <span className="su-goal__cost" ref={costRef}>
          <NumberField label={`${label}: ${g.count > 1 || g.everyYears > 1 || g.frequency === "once" ? "cost each time" : "cost a year"}`} kind="money" min={0} width="7.5rem" value={g.amount} onChange={(amount) => onPatch({ amount })} />
          {g.amount <= 0 &&
            (suggest > 0 ? (
              <button type="button" className="link su-goal__add" onClick={() => onPatch({ amount: suggest })}>
                Use {estimate(suggest)} a year: your take-home pay
              </button>
            ) : (
              <button type="button" className="link su-goal__add" onClick={() => costRef.current?.querySelector("input")?.focus()}>
                Add an amount
              </button>
            ))}
        </span>
        {differ ? (
          <span className="tag tag--now su-goal__open">Not agreed yet: counts as a {PRIORITY_LABEL[g.priority].toLowerCase()}</span>
        ) : part ? (
          <span className="note">Part of buying the home</span>
        ) : (
          <Segmented label={`${label}: how much does it matter`} size="sm" value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
        )}
        <button type="button" className="btn btn--line btn--sm su-goal__edit" aria-expanded={open} aria-controls={editorId} aria-label={`${open ? "Close details for" : "Details for"} ${label}`} onClick={onToggle}>
          {open ? "Done" : "Details"}
        </button>
        <button type="button" className="icon-btn su-goal__remove" aria-label={`Remove ${label}`} onClick={onRemove}>
          <Trash2 size={15} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
      {(differ || (people.length > 1 && g.votes[0] === "skip" && g.votes[1] === "skip")) && (
        <div className="su-goal__talk">
          {people.map((p, i) => (
            <span key={i} className="su-goal__said">
              <Avatar index={i} name={p.name} size={24} />
              {nameOf(p, i)}: <b>{VOTE_OPTIONS.find((o) => o.value === g.votes[i])?.label}</b>
            </span>
          ))}
          <span className="su-goal__agree">
            {agree.length > 0 && <span>Agree on</span>}
            {agree.map((p) => (
              <button key={p} type="button" className="btn btn--line btn--sm" aria-label={`Agree on ${PRIORITY_LABEL[p]} for ${label}`} onClick={() => onPriority(p)}>
                {PRIORITY_LABEL[p]}
              </button>
            ))}
            {g.votes.includes("skip") && (
              <button type="button" className="btn btn--line btn--sm" aria-label={`Leave out ${label}`} onClick={onRemove}>
                Leave it out
              </button>
            )}
          </span>
        </div>
      )}

      {open && (
        <div className="su-goal__editor" id={editorId} role="group" aria-label={`Edit ${label}`}>
          {!tpl && (
            <Field label="Name">
              <input
                className="text-input"
                placeholder="Name this goal"
                value={g.name}
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus={autoFocus}
                maxLength={60}
                onChange={(e) => onPatch({ name: e.target.value })}
              />
            </Field>
          )}
          {tpl?.goal.name === "Everyday living" && <p className="su-goal__says">A normal year now, without work costs or what you save, in today's dollars.</p>}
          <div className="su-goal__fields">
            <Q label="How many">
              <NumberField label={`${label}: how many`} min={1} max={999} width="5rem" value={g.count} onChange={(count) => onPatch({ count })} />
            </Q>
            <Q label="How often">
              <Segmented
                label={`${label}: how often`}
                size="sm"
                value={g.frequency}
                options={[
                  { value: "recurring", label: "Repeats" },
                  { value: "once", label: "Once" },
                ]}
                onChange={(frequency) => onPatch({ frequency })}
              />
              {recurring && (
                <>
                  <span className="su-unit">every</span>
                  <NumberField label={`${label}: repeats every N years`} min={1} max={60} width="3.5rem" value={g.everyYears} onChange={(everyYears) => onPatch({ everyYears })} />
                  <span className="su-unit">{g.everyYears === 1 ? "year" : "years"}</span>
                </>
              )}
            </Q>
            <Q label={recurring ? "Starts" : "When"}>
              <WhenPicker label={`${label}: ${recurring ? "starts" : "when"}`} value={g.start} people={people} onChange={(start) => onPatch({ start })} />
            </Q>
            {recurring && (
              <Q label="Ends">
                <WhenPicker label={`${label}: ends`} value={g.end} people={people} allowEnd onChange={(end) => onPatch({ end })} />
              </Q>
            )}
          </div>
          <Field label="Note">
            <textarea rows={2} maxLength={NOTE_MAX} placeholder="Why it matters, or what you would change." value={g.note} onChange={(e) => onPatch({ note: e.target.value })} />
            <CharCount value={g.note} max={NOTE_MAX} />
          </Field>
          {g.amount > 0 && <p className="su-goal__says">{costWords(g, people)}</p>}
        </div>
      )}
    </li>
  );
}
