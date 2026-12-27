import { ArrowDown, ArrowUp, Check, ChevronDown, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { Result } from "@kumiren/engine";
import type { Standing } from "@kumiren/engine/scoreboard";
import { estimate, money, rate } from "@kumiren/engine/format";
import { nameOf, youAll } from "@kumiren/engine/people";
import { goalLabel, CATEGORY_LABEL, DEFAULT_MORTGAGE, assetLabel, mortgagePayment, type Goal, type GoalCategory, type Mortgage, type Plan, type Priority, type Vote } from "@kumiren/engine/plan";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { Fold } from "@kumiren/ui/Fold";
import { AnnualAmount, WhenPicker } from "../../components/fields";
import { StandingTag, StandingWhy } from "../../components/Standing";
import { costShort, homeCost } from "../../goaltext";
import { PRIORITY_OPTIONS, VOTE_OPTIONS, votesDiffer, votesOf } from "../../votes";

const CATEGORIES = Object.keys(CATEGORY_LABEL) as GoalCategory[];
const SAID: Record<Vote, string> = { need: "a need", want: "a want", wish: "a wish", skip: "something to leave out" };

/** A labelled group of controls; not a <label>, since it can hold several inputs. */
function Group({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <div className="field__label" role="group" aria-label={label}>
        <span>{label}</span>
        <span className="field__control">{children}</span>
      </div>
      {hint && <p className="field__hint">{hint}</p>}
    </div>
  );
}

interface Props {
  goal: Goal;
  plan: Plan;
  /** This goal buys a home: how it is paid for, and what keeping it costs. They are bought together or not at all. */
  home: { mortgage?: Mortgage; upkeep: Goal[] } | null;
  /** Where it stands; null until that is worked out, or while it has no cost. */
  standing: Standing | null;
  /** Said on the closed row only where the goals of its kind differ. */
  showStanding: boolean;
  /** Its kind already says why, above the list. */
  said: boolean;
  onOrder: () => void;
  result: Result;
  /** The plan pays for it in full. */
  paidFor: boolean;
  /** The money it needs at freedom. */
  atFreedom: number;
  open: boolean;
  autoFocus: boolean;
  onToggle: () => void;
  onPatch: (patch: Partial<Goal>) => void;
  onPriority: (p: Priority) => void;
  onVote: (person: number, v: Vote) => void;
  onMortgage: (m: Mortgage | undefined) => void;
  onUpkeep: (yearly: number) => void;
  onMoney: () => void;
  /** Null for a goal that can't be marked done. */
  onDone: (() => void) | null;
  onRemove: () => void;
  /** Which way it can move within its kind; null where order doesn't matter. */
  order: { up: boolean; down: boolean } | null;
  onMove: (by: -1 | 1) => void;
}

/** One goal: its name and what it costs. Opened, the two things that matter most (the cost and how much it matters), then the rest in a fold. */
export function GoalRow({ goal: g, plan, home, standing, showStanding, said, onOrder, result, paidFor, atFreedom, open, autoFocus, onToggle, onPatch, onPriority, onVote, onMortgage, onUpkeep, onMoney, onDone, onRemove, order, onMove }: Props) {
  const { people } = plan;
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const label = g.name.trim() || "this goal";
  const priced = g.amount > 0;
  const recurring = g.frequency === "recurring";
  const upkeep = home?.upkeep.reduce((n, x) => n + x.amount * x.count, 0) ?? 0;
  const asset = plan.assets.find((a) => a.id === g.asset);
  const name = goalLabel(g, plan) || "No name yet";
  const votes = votesOf(g, people.length);
  const kindGrowth = plan.assumptions.costGrowth[g.category] ?? 0;

  useEffect(() => {
    if (autoFocus && open) root.current?.querySelector<HTMLElement>("[data-amount] input")?.focus();
    // Only when a goal has just been added.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <li id={g.id} data-goal={g.id}>
      <div data-ctl="edit">
        <button type="button" className="item__head ge-row" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className="item__name">
            <b>{name}</b>
            {showStanding && standing && (
              <small>
                <StandingTag status={standing.status} />
              </small>
            )}
          </span>
          <span className="item__value ge-row__cost num">{!priced ? "Add its cost" : home ? homeCost(g.amount * g.count, home.mortgage, upkeep) : costShort(g)}</span>
          <ChevronDown size={18} aria-hidden />
        </button>
      </div>

      {open && (
        <div className="item__body" id={id} role="group" aria-label={`Edit ${label}`} ref={root}>
          {standing && !said && <StandingWhy standing={standing} goal={g} plan={plan} result={result} onOrder={onOrder} />}
          <div className="ge-fields">
            <Group label={home ? "Price" : "Cost"} hint={recurring ? undefined : "In today's dollars."}>
              <span data-amount>
                {recurring && g.everyYears <= 1 && g.count === 1 ? (
                  <AnnualAmount label="Amount" value={g.amount} onChange={(amount) => onPatch({ amount })} />
                ) : (
                  <NumberField label="Amount" kind="money" min={0} value={g.amount} onChange={(amount) => onPatch({ amount })} />
                )}
              </span>
            </Group>
            {home ? (
              <Group label="Cost to keep, a year" hint="Tax, insurance and upkeep.">
                <NumberField label="Cost to keep, a year" kind="money" min={0} value={upkeep} onChange={onUpkeep} />
              </Group>
            ) : (
              <Group label="How often">
                <Segmented
                  label="How often"
                  size="sm"
                  value={g.frequency}
                  options={[
                    { value: "recurring", label: "Repeats" },
                    { value: "once", label: "Once" },
                  ]}
                  onChange={(frequency) => onPatch({ frequency })}
                />
                {recurring && (
                  <span className="ge-every">
                    every
                    <NumberField label="Repeat every N years" min={1} max={60} width="4.5rem" value={g.everyYears} onChange={(everyYears) => onPatch({ everyYears })} />
                    {g.everyYears === 1 ? "year" : "years"}
                  </span>
                )}
              </Group>
            )}
            <Group label="How much it matters" hint={votesDiffer(g) && people.length > 1 ? `${nameOf(people[0], 0)} calls it ${SAID[votes[0]!]}, ${nameOf(people[1], 1)} ${SAID[votes[1]!]}.` : undefined}>
              <span data-ctl="priority">
                <Segmented size="sm" label={`Plan priority for ${label}`} value={g.priority} options={PRIORITY_OPTIONS} onChange={onPriority} />
              </span>
            </Group>
            {home && <Paying price={g.amount * g.count} mortgage={home.mortgage} onChange={onMortgage} />}
          </div>
          {home && priced && <PayingSays price={g.amount * g.count} mortgage={home.mortgage} paidFor={paidFor} />}

          <Fold small label="More about this goal">
            <div className="ge-more">
              <div className="ge-fields">
                <Field label="Name">
                  <input className="text-input" aria-label="Name" value={g.name} placeholder="Name this goal" onChange={(e) => onPatch({ name: e.target.value })} />
                </Field>
                <Group label={recurring ? "Starts" : "When"}>
                  <WhenPicker label={recurring ? "Starts" : "When"} value={g.start} people={people} onChange={(start) => onPatch({ start })} />
                </Group>
                {recurring && (
                  <Group label="Ends">
                    <WhenPicker label="Ends" value={g.end} people={people} allowEnd onChange={(end) => onPatch({ end })} />
                  </Group>
                )}
                {!home && (
                  <Group label="How many" hint={recurring ? "For example 2 trips each time." : "For example 2 cars."}>
                    <NumberField label="Count" min={1} max={999} width="5rem" value={g.count} onChange={(count) => onPatch({ count })} />
                  </Group>
                )}
                <Field label="Kind of goal">
                  <select aria-label="Category" value={g.category} onChange={(e) => onPatch({ category: e.target.value as GoalCategory })}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABEL[c]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Group label="Rises above inflation" hint={g.growth === undefined ? "The rate for its kind, from Assumptions." : undefined}>
                  <NumberField label="Growth above inflation, percent" kind="percent" min={-0.05} max={0.1} width="6rem" value={g.growth ?? kindGrowth} onChange={(growth) => onPatch({ growth })} />
                  {g.growth !== undefined && (
                    <button type="button" className="link" onClick={() => onPatch({ growth: undefined })}>
                      Use the rate for its kind, {rate(kindGrowth)}
                    </button>
                  )}
                </Group>
                {people.length > 1 &&
                  people.slice(0, 2).map((person, i) => (
                    <Group key={i} label={`${nameOf(person, i)} says`}>
                      <Segmented size="sm" label={`${nameOf(person, i)}'s view of ${label}`} value={votes[i]} options={VOTE_OPTIONS} onChange={(v) => onVote(i, v)} />
                    </Group>
                  ))}
                <div className="ge-fields__wide">
                  <Field label={`Note for ${youAll(people)}`}>
                    <textarea rows={2} aria-label="Note" placeholder="Why it matters, or what you would change." value={g.note} onChange={(e) => onPatch({ note: e.target.value })} />
                  </Field>
                </div>
              </div>
              {atFreedom > 0 && (
                <p className="note">
                  It needs about <b>{estimate(atFreedom)}</b> ready at freedom, tax included. That is less than the payments added up, because savings go on earning.
                </p>
              )}
              {asset && !home && (
                <p className="note">
                  Paid while you own {assetLabel(asset, plan)}.{" "}
                  <button type="button" className="link" onClick={onMoney}>
                    See it on Money
                  </button>
                </p>
              )}
              {order && (
                <div className="ge-order">
                  <span data-ctl="up">
                    <button type="button" className="btn btn--line btn--sm" disabled={!order.up} aria-label={`Pay for ${label} sooner`} onClick={() => onMove(-1)}>
                      <ArrowUp size={14} strokeWidth={2} aria-hidden /> Pay for it sooner
                    </button>
                  </span>
                  <span data-ctl="down">
                    <button type="button" className="btn btn--line btn--sm" disabled={!order.down} aria-label={`Pay for ${label} later`} onClick={() => onMove(1)}>
                      <ArrowDown size={14} strokeWidth={2} aria-hidden /> Pay for it later
                    </button>
                  </span>
                </div>
              )}
            </div>
          </Fold>
          <div className="ge-row__acts">
            {onDone && (
              <button type="button" className="btn btn--line btn--sm" onClick={onDone}>
                <Check size={15} aria-hidden /> We've done this
              </button>
            )}
            <button type="button" className="btn btn--quiet btn--sm item__remove" onClick={onRemove}>
              <Trash2 size={15} aria-hidden /> Remove {name}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Cash, or a mortgage: what goes down, and what is borrowed on what terms. */
function Paying({ price, mortgage: m, onChange }: { price: number; mortgage?: Mortgage; onChange: (m: Mortgage | undefined) => void }) {
  return (
    <>
      <div className="ge-fields__new">
        <Group label="How you'd pay">
          <Segmented
            size="sm"
            label="How you'd pay"
            value={m ? "mortgage" : "cash"}
            options={[
              { value: "cash", label: "Cash" },
              { value: "mortgage", label: "Mortgage" },
            ]}
            onChange={(v) => onChange(v === "mortgage" ? DEFAULT_MORTGAGE : undefined)}
          />
        </Group>
      </div>
      {m && (
        <>
          <Group label="Down payment" hint={price > 0 ? money(price * m.down) : undefined}>
            <NumberField label="Down payment, percent" kind="percent" min={0} max={0.95} width="6rem" value={m.down} onChange={(down) => onChange({ ...m, down })} />
          </Group>
          <Group label="Interest rate" hint="Our starting guess: ask a lender.">
            <NumberField label="Mortgage rate" kind="percent" min={0} max={0.2} width="6rem" value={m.rate} onChange={(r) => onChange({ ...m, rate: r })} />
          </Group>
          <Group label="Over how long">
            <NumberField label="Mortgage years" min={1} max={40} width="6.5rem" unit="years" value={m.years} onChange={(years) => onChange({ ...m, years })} />
          </Group>
        </>
      )}
    </>
  );
}

/** What the mortgage comes to a month, and whether the plan buys the home: all of it, or not at all. */
function PayingSays({ price, mortgage: m, paidFor }: { price: number; mortgage?: Mortgage; paidFor: boolean }) {
  const borrowed = m ? price * (1 - m.down) : 0;
  return (
    <p className="note">
      {m && (
        <>
          Borrowing {estimate(borrowed)} comes to about <b>{estimate(mortgagePayment(borrowed, m))} a month</b>, which stays the same while prices rise.{" "}
        </>
      )}
      {paidFor ? `Your plan pays for all of it, upkeep${m ? " and payments" : ""} included.` : "Your plan can't pay for all of it yet, so it leaves this home out, upkeep included, and uses the money for your other goals."}
    </p>
  );
}
