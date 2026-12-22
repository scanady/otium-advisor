import { Briefcase, CalendarClock, Gift, HeartPulse, House, Sparkles, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Avatar } from "../../../components/Avatar";
import { PlanThroughField, retireAgeMax } from "../../../components/PlanThroughField";
import { NumberField } from "@kumiren/ui/fields";
import { Slider } from "../../../components/fields";
import { Switch } from "@kumiren/ui/Switch";
import { retireMonth } from "@kumiren/engine";
import { ageLabel, money, monthLabel } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { SAID } from "../../../review";
import type { UpdatePlan } from "../../types";
import { type LifeId, type LifeState } from "./draft";
import { AddedGoals, Chips, type Ctx, addGoalFrom } from "./shared";

export interface LifeItem {
  id: LifeId;
  title: string;
  short: string;
  /** What a yes says, to finish "You said: …". */
  said: string;
  text: string;
  icon: LucideIcon;
  placeholder: string;
}

export const LIFE: LifeItem[] = [
  { id: "income", title: "A job or income change", short: "Work or income", said: "work or income changed", text: "A new job, a raise, fewer hours, a layoff, or a partner starting or stopping work.", icon: Briefcase, placeholder: "What changed, and for whom" },
  { id: "health", title: "A change in health", short: "Health", said: "health changed", text: "A diagnosis, a new ongoing cost, or a different view of how long you'll be active.", icon: HeartPulse, placeholder: "What's different, and who it affects" },
  { id: "family", title: "A change in the family", short: "Family", said: "something changed in the family", text: "Children, grandchildren, or parents who may need your help or support.", icon: Users, placeholder: "Who, and what kind of help" },
  { id: "home", title: "Something with the home", short: "Home", said: "something is happening with the home", text: "Moving, selling, buying, or a big repair on the way.", icon: House, placeholder: "What's planned, and roughly when" },
  { id: "windfall", title: "A windfall or inheritance", short: "Windfall", said: "money arrived or is about to", text: "Money that arrived, or is about to, beyond your regular saving.", icon: Gift, placeholder: "Roughly how much, and when" },
  { id: "date", title: "You want to change the freedom date", short: "Freedom date", said: "you want to change the freedom date", text: "Sooner, later, or you've simply started to feel differently about it.", icon: CalendarClock, placeholder: "Why the change of heart" },
  { id: "dream", title: "A new dream, or something you no longer want", short: "Dreams", said: "there is a new dream, or something you no longer want", text: "A trip, a place, a project, or a goal that has lost its pull.", icon: Sparkles, placeholder: "What's new, or what's off the list" },
];

/** What a yes was, as the check-in records it: its own line, apart from the couple's notes. */
export const saidLine = (item: LifeItem, note: string | undefined) => {
  const n = note?.trim();
  return `${SAID}${item.said}${n ? `. ${/[.!?]$/.test(n) ? n : `${n}.`}` : ""}`;
};

export function Windfall({ update }: { update: UpdatePlan }) {
  const [amount, setAmount] = useState(0);
  const [added, setAdded] = useState<number | null>(null);
  return (
    <div className="ci-more__row">
      <span className="ci-more__label">Put it into your invested total</span>
      <span className="ci-more__control">
        <NumberField kind="money" label="Amount to add to savings" min={0} width="10rem" value={amount} onChange={(n) => (setAdded(null), setAmount(n))} />
        <button
          type="button"
          className="btn btn--line btn--sm"
          disabled={amount <= 0}
          onClick={() => {
            update((p) => ({ ...p, savings: { ...p.savings, balance: p.savings.balance + amount } }));
            setAdded(amount);
            setAmount(0);
          }}
        >
          Add to savings
        </button>
        {added !== null && <span className="ci-ok">Added {money(added)}</span>}
      </span>
    </div>
  );
}

export function LifeControls({ id, ctx }: { id: LifeId; ctx: Ctx }) {
  const { plan, before, update } = ctx;
  switch (id) {
    case "income":
      return (
        <>
          <p className="note">
            If what you save each month changed, set it once, under{" "}
            <a className="link" href="#/decide/checkin-balances">
              Update your balances
            </a>
            .
          </p>
          <p className="note">
            Pay or Social Security changed?{" "}
            <a className="link" href="#/money/income">
              Update income on the Money page
            </a>
            . Your place here is saved.
          </p>
        </>
      );
    case "health":
      return (
        <>
          <div className="ci-more__row">
            <span className="ci-more__label">Plan through age</span>
            <span className="ci-more__control ci-more__control--wrap">
              {plan.people.map((p, i) => (
                <span key={i} className="ci-person">
                  <Avatar index={i} name={p.name} />
                  <PlanThroughField person={p} index={i} onChange={(lifeExpectancy) => update((q) => ({ ...q, people: q.people.map((x, k) => (k === i ? { ...x, lifeExpectancy } : x)) }))} />
                </span>
              ))}
            </span>
          </div>
          <p className="note">
            Planning through a later age is the safer choice. Health costs are among the built-in costs;{" "}
            <a className="link" href="#/decide/checkin-assumptions">
              review them under assumptions and costs
            </a>
            .
          </p>
        </>
      );
    case "family":
      return (
        <>
          <Chips label="Add a family goal" templates={["Help with education", "Gifts to family", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">Supporting a parent? Add "Something else", name it, and price it. Added goals show up below.</p>
        </>
      );
    case "home":
      return (
        <>
          <Chips label="Add a home goal" templates={["Home upkeep", "Second home", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">
            Selling or downsizing goes with the home itself: set when to sell, and what the next one costs, in{" "}
            <a className="link" href="#/decide/checkin-balances">
              your balances
            </a>
            . Price a big repair or purchase as a goal here.
          </p>
        </>
      );
    case "windfall":
      return (
        <>
          <Windfall update={update} />
          <p className="note">Before it's spent or invested, a tax advisor can tell you what's owed on it.</p>
        </>
      );
    case "date":
      return (
        <>
          {plan.people.map((person, i) => (
            <div key={i} className="ci-more__row ci-more__row--slider">
              <span className="ci-more__label">
                When {nameOf(person, i)} stops working <b>{monthLabel(retireMonth(person))}</b>
              </span>
              <Slider
                label={`${nameOf(person, i)}'s age when they stop working`}
                value={person.retireAge}
                min={Math.min(50, Math.floor(person.retireAge))}
                max={retireAgeMax(person, 0.25, person.retireAge)}
                step={0.25}
                mark={before.people[i]?.retireAge}
                onChange={(retireAge) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, retireAge } : q)) }))}
                format={(n) => `age ${ageLabel(n)}`}
              />
            </div>
          ))}
        </>
      );
    case "dream":
      return (
        <>
          <Chips label="Add a goal" templates={["Big trips", "Small trips", "Second home", "Charitable giving", "Something else"]} onAdd={(t) => addGoalFrom(update, t)} />
          <p className="note">
            Something you no longer want?{" "}
            <a className="link" href="#/decide/checkin-goals">
              Take it off under goals and priorities
            </a>
            .
          </p>
        </>
      );
  }
}

export function LifeStep({ ctx, life, setLife }: { ctx: Ctx; life: LifeState; setLife: (fn: (l: LifeState) => LifeState) => void }) {
  const couple = ctx.plan.people.length > 1;
  const set = (id: LifeId, patch: Partial<{ on: boolean; note: string }>) =>
    setLife((l) => ({ ...l, [id]: { on: l[id]?.on ?? false, note: l[id]?.note ?? "", ...patch } }));
  return (
    <>
      <p className="note ci-life__hint">
        {couple ? "Ask each other each question; either of you can say yes." : "Ask yourself each question."} A yes opens the controls to act on it right here. Skip anything that doesn't apply.
      </p>
      <ul className="ci-lifelist">
        {LIFE.map((item) => {
          const state = life[item.id];
          const on = state?.on ?? false;
          const Icon = item.icon;
          return (
            <li key={item.id} className={`ci-life${on ? " is-on" : ""}`}>
              <label className="ci-life__top">
                <span className="ci-life__icon" aria-hidden>
                  <Icon size={18} strokeWidth={1.9} />
                </span>
                <span className="ci-life__text">
                  <b>{item.title}</b>
                  <small>{item.text}</small>
                </span>
                <span className="ci-life__answer">
                  <span className="ci-life__yes" aria-hidden>
                    {on ? "Yes" : "No"}
                  </span>
                  <Switch checked={on} label={item.title} onChange={(v) => set(item.id, { on: v })} />
                </span>
              </label>
              {on && (
                <div className="ci-more">
                  <LifeControls id={item.id} ctx={ctx} />
                  <input className="text-input" aria-label={`${item.title}: a note for your records`} placeholder={item.placeholder} value={state?.note ?? ""} onChange={(e) => set(item.id, { note: e.target.value })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <AddedGoals plan={ctx.plan} before={ctx.before} update={ctx.update} />
    </>
  );
}
