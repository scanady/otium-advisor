import { Building2, Car, GraduationCap, Gift, HandHeart, Home, MessageCircle, Plane, Plus, ShoppingBasket, Sparkles, Tent, Trash2, Users, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { addFromTemplate, removeGoal } from "../../assets";
import { AnnualAmount, Field, NumberField, Segmented, WhenPicker } from "../../components/fields";
import { ageLabel, money } from "../../format";
import { GOAL_TEMPLATES, PRIORITIES, PRIORITY_HINT, PRIORITY_LABEL, newId, type Goal, type GoalTemplate, type Person, type Plan, type Priority, type Vote } from "../../plan";
import type { UpdatePlan } from "../types";
import { Avatar, Q, nameOf } from "./shared";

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

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] }));
const VOTE_OPTIONS: { value: Vote; label: string; title: string }[] = [
  ...PRIORITIES.map((p) => ({ value: p as Vote, label: PRIORITY_LABEL[p], title: PRIORITY_HINT[p] })),
  { value: "skip", label: "Skip", title: "Leave this out of the plan" },
];
const RANK: Record<Priority, number> = { need: 2, want: 1, wish: 0 };

/** The household priority from each person's vote: the more important one wins; skips don't count. */
function agreedPriority(votes: (Vote | null)[], current: Priority): Priority {
  const given = votes.filter((v): v is Priority => v !== null && v !== "skip");
  return given.length === 0 ? current : given.reduce((best, v) => (RANK[v] > RANK[best] ? v : best));
}

function whenWords(w: Goal["start"], people: Person[]): string {
  if (w.type === "freedom") return "freedom";
  if (w.type === "year") return String(w.year);
  if (w.type === "all-retired") return "you've both stopped working";
  if (w.type === "retire") return `${people[w.person]?.name || "they"} stops working`;
  return `${people[w.person]?.name || "someone"} is ${ageLabel(w.age)}`;
}

/** The goal in one line of plain words, e.g. "$12,500 × 2 a year from freedom until Alex is 85". */
function costWords(g: Goal, people: Person[]): string {
  const units = `${money(g.amount)}${g.count > 1 ? ` × ${g.count}` : ""}`;
  if (g.frequency === "once") return `${units}, once, ${g.start.type === "freedom" ? "at freedom" : g.start.type === "year" ? `in ${g.start.year}` : `when ${whenWords(g.start, people)}`}`;
  const every = Math.max(1, Math.round(g.everyYears));
  const rate = every === 1 ? "a year" : `every ${every} years`;
  const from = g.start.type === "freedom" ? "from freedom" : g.start.type === "year" ? `from ${g.start.year}` : `from when ${whenWords(g.start, people)}`;
  const to = g.end.type === "end" ? ", for life" : g.end.type === "freedom" ? " until freedom" : g.end.type === "year" ? ` until ${g.end.year}` : ` until ${whenWords(g.end, people)}`;
  return `${units} ${rate} ${from}${to}`;
}

/** One line to start the conversation, from two different answers. */
function talkPrompt(a: Vote, b: Vote, names: [string, string]): string {
  const [x, y] = names;
  if (a === "skip" || b === "skip") {
    const [leaver, keeper, kept] = a === "skip" ? [x, y, b] : [y, x, a];
    return `${leaver} would leave this out and ${keeper} calls it a ${PRIORITY_LABEL[kept as Vote].toLowerCase()}. What does ${keeper} get from it that ${leaver} doesn't see yet?`;
  }
  if (a === "need" || b === "need") {
    const [needer, other] = a === "need" ? [x, y] : [y, x];
    return `For ${needer} this is a need. What is it protecting, and could ${other} protect that another way?`;
  }
  const [higher, lower] = a === "want" ? [x, y] : [y, x];
  return `${higher} would pay for this before ${lower} would. What would make it worth moving up, or down?`;
}

/** Each of you has answered and the answers differ. */
const votesDiffer = (g: Goal) => g.votes[0] != null && g.votes[1] != null && g.votes[0] !== g.votes[1];

/** "$12,500 × 2 a year", "$650,000, once". */
function briefCost(g: Goal): string {
  if (g.amount <= 0) return "Add an amount";
  const units = `${money(g.amount)}${g.count > 1 ? ` × ${g.count}` : ""}`;
  if (g.frequency === "once") return `${units}, once`;
  const every = Math.max(1, Math.round(g.everyYears));
  return `${units} ${every === 1 ? "a year" : `every ${every} years`}`;
}

export function GoalsStep({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const paired = people.length > 1;
  const [each, setEach] = useState(() => paired && plan.goals.some(votesDiffer));
  const [onlyDiffer, setOnlyDiffer] = useState(false);
  /** Only one goal's full editor is open at a time. */
  const [editing, setEditing] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Goals the household added with "Something else": their names stay editable. */
  const custom = useRef(new Set<string>());
  /** A switched-off goal keeps its numbers in case it is switched back on. */
  const stash = useRef(new Map<string, Goal>());

  const templates = GOAL_TEMPLATES.filter((t) => t.goal.name !== "");
  const other = GOAL_TEMPLATES.find((t) => t.goal.name === "") as GoalTemplate;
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
  const remove = (g: Goal) => {
    const t = byGoal.get(g.id);
    if (t) stash.current.set(t.label, g);
    setEditing((e) => (e === g.id ? null : e));
    update((p) => removeGoal(p, g.id));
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

  const setPriority = (g: Goal, priority: Priority) => patch(g.id, { priority, votes: people.map(() => priority) });
  const setVote = (id: string, person: number, vote: Vote) =>
    update((p) => ({
      ...p,
      goals: p.goals.map((g) => {
        if (g.id !== id) return g;
        const votes = p.people.map((_, i) => (i === person ? vote : (g.votes[i] ?? null)));
        return { ...g, votes, priority: agreedPriority(votes, g.priority) };
      }),
    }));

  const names: [string, string] = [people[0] ? nameOf(people[0], 0) : "One of you", people[1] ? nameOf(people[1], 1) : "the other"];
  const differing = paired ? plan.goals.filter(votesDiffer).length : 0;
  const filtering = onlyDiffer && differing > 0;
  const unpriced = plan.goals.length > 0 && plan.goals.every((g) => g.amount <= 0);
  /** Chosen shapes in the order they are offered, then the household's own goals. */
  const rows = [...templates.flatMap((t) => byTemplate.get(t.label) ?? []), ...plan.goals.filter((g) => !byGoal.has(g.id))];

  return (
    <>
      <div className="su-picker" role="group" aria-label="What freedom holds">
        {templates.map((t) => {
          const Icon = TEMPLATE_ICON[t.label] ?? Sparkles;
          return (
            <button key={t.label} type="button" role="checkbox" aria-checked={byTemplate.has(t.label)} className="su-pick" onClick={() => toggle(t)}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              <span className="su-pick__label">{t.label}</span>
              <i className="su-dot" aria-hidden />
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
              <button type="button" className="btn btn--line btn--sm" aria-expanded={each} onClick={() => setEach((v) => !v)}>
                <Users size={14} strokeWidth={1.9} aria-hidden /> {each ? "Hide separate ratings" : "Rate them separately"}
              </button>
            )}
          </div>
          <ul className="su-goals">
            {rows.map((g) => (
              <GoalItem
                key={g.id}
                goal={g}
                tpl={byGoal.get(g.id)}
                people={people}
                open={editing === g.id}
                autoFocus={focusId === g.id}
                onToggle={() => setEditing((e) => (e === g.id ? null : g.id))}
                onPatch={(change) => patch(g.id, change)}
                onPriority={(pr) => setPriority(g, pr)}
                onRemove={() => remove(g)}
              />
            ))}
          </ul>
        </>
      )}

      {each && paired && rows.length > 0 && (
        <div className="su-rate">
          <div className="su-rate__head">
            <b>How much does each goal matter to each of you?</b>
            {differing > 0 ? (
              <button type="button" className="su-chip su-chip--amber" aria-pressed={filtering} onClick={() => setOnlyDiffer((v) => !v)}>
                <MessageCircle size={13} strokeWidth={2} aria-hidden /> You see {differing} differently{filtering ? ": show all" : ""}
              </button>
            ) : (
              <span className="su-rate__same">The plan uses the more important of your two answers.</span>
            )}
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">Goal</th>
                {people.map((p, i) => (
                  <th key={i} scope="col">
                    <span className="su-rate__who">
                      <Avatar i={i} name={p.name} size="sm" />
                      {nameOf(p, i)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((g) => !filtering || votesDiffer(g))
                .map((g) => {
                  const label = g.name.trim() || "this goal";
                  const differ = votesDiffer(g);
                  const bothSkip = g.votes[0] === "skip" && g.votes[1] === "skip";
                  return [
                    <tr key={g.id} className={differ ? "is-differ" : undefined}>
                      <th scope="row">{g.name.trim() || "Unnamed goal"}</th>
                      {people.map((p, i) => (
                        <td key={i}>
                          <Segmented label={`${nameOf(p, i)}: how much does ${label} matter`} size="sm" value={g.votes[i] ?? null} options={VOTE_OPTIONS} onChange={(v) => setVote(g.id, i, v)} />
                        </td>
                      ))}
                    </tr>,
                    (differ || bothSkip) && (
                      <tr key={`${g.id}-talk`} className="su-rate__talk">
                        <td colSpan={1 + people.length}>
                          <MessageCircle size={14} strokeWidth={1.75} aria-hidden />
                          {differ ? talkPrompt(g.votes[0] as Vote, g.votes[1] as Vote, names) : "You'd both leave this out. Remove it, or keep it as a wish."}
                        </td>
                      </tr>
                    ),
                  ];
                })}
            </tbody>
          </table>
        </div>
      )}

      {unpriced && (
        <p className="su-need" role="status">
          Add an amount to at least one goal; the plan can't tell what freedom costs without one.
        </p>
      )}
    </>
  );
}

interface GoalItemProps {
  goal: Goal;
  tpl: GoalTemplate | undefined;
  people: Person[];
  open: boolean;
  autoFocus: boolean;
  onToggle: () => void;
  onPatch: (change: Partial<Goal>) => void;
  onPriority: (p: Priority) => void;
  onRemove: () => void;
}

/** One line per goal; the full editor opens underneath on request. */
function GoalItem({ goal: g, tpl, people, open, autoFocus, onToggle, onPatch, onPriority, onRemove }: GoalItemProps) {
  const Icon = (tpl && TEMPLATE_ICON[tpl.label]) || Sparkles;
  const recurring = g.frequency === "recurring";
  const label = g.name.trim() || "this goal";
  const editorId = `su-edit-${g.id}`;
  return (
    <li className={`su-goal su-goal--${g.priority}${open ? " is-open" : ""}`}>
      <div className="su-goal__line">
        <span className="su-goal__icon" aria-hidden>
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <span className="su-goal__text">
          <b className="su-goal__name">{g.name.trim() || "Unnamed goal"}</b>
          <small className={g.amount > 0 ? undefined : "is-empty"}>{briefCost(g)}</small>
        </span>
        <Segmented label={`${label}: how much does it matter`} size="sm" value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
        <button type="button" className="btn btn--line btn--sm su-goal__edit" aria-expanded={open} aria-controls={editorId} aria-label={`${open ? "Close editor for" : "Edit"} ${label}`} onClick={onToggle}>
          {open ? "Done" : "Edit"}
        </button>
        <button type="button" className="icon-btn su-goal__remove" aria-label={`Remove ${label}`} onClick={onRemove}>
          <Trash2 size={15} strokeWidth={1.75} aria-hidden />
        </button>
      </div>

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
                onChange={(e) => onPatch({ name: e.target.value })}
              />
            </Field>
          )}
          <div className="su-goal__fields">
            <Q label={recurring ? (g.count === 1 && g.everyYears <= 1 ? "Cost" : "Cost each time") : "Total cost"} hint={tpl?.goal.name === "Everyday living" ? "A normal month or year now, without work costs or retirement saving." : undefined}>
              {(g.frequency === "recurring" && g.everyYears <= 1 && g.count === 1) ? (
                <AnnualAmount label={`${label}: cost`} value={g.amount} onChange={(amount) => onPatch({ amount })} />
              ) : (
                <NumberField label={`${label}: cost`} kind="money" min={0} width="8.5rem" value={g.amount} onChange={(amount) => onPatch({ amount })} />
              )}
            </Q>
            <Q label="How many">
              <NumberField label={`${label}: how many`} min={1} max={999} width="4.5rem" value={g.count} onChange={(count) => onPatch({ count })} />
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
            <textarea rows={2} placeholder="Why it matters, or what you would change." value={g.note} onChange={(e) => onPatch({ note: e.target.value })} />
          </Field>
          {g.amount > 0 && <p className="su-goal__says">{costWords(g, people)}</p>}
        </div>
      )}
    </li>
  );
}
