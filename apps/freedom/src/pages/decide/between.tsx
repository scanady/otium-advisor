import type { ReactNode } from "react";
import { Slider } from "../../components/fields";
import { ageAt, retireMonth, shiftRetirement, type Result } from "@kumiren/engine";
import { ageLabel, money, monthLabel, percent } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import type { Advisor } from "@kumiren/engine";
import type { OptionAction } from "../../decisions";
import { nowMonthOf, withMonthlySaving } from "../../decisions/helpers";
import type { Plan } from "@kumiren/engine/plan";

/*
 * "Something between": some decisions have a natural dial (the freedom date and what you save,
 * when to claim Social Security, the stock mix, how hard to trim after a bad run). The options
 * priced beside it are points on that dial; this lets you stop anywhere else on it and
 * see the plan answer, in place. The dial's position becomes an option like any other when you decide.
 */

/** Where each dial stands, by name. */
export type Dial = Record<string, number>;

export interface Between {
  /** Every dial at the plan as it stands. */
  initial: Dial;
  /** The plan with the dials where they are. */
  apply: (plan: Plan, dial: Dial) => Plan;
  /** The dials. */
  controls: (dial: Dial, set: (patch: Dial) => void) => ReactNode;
  /** What this point on the dial is called, as an option. */
  label: (dial: Dial) => string;
  /** What follows from taking it. */
  actions: (dial: Dial) => OptionAction[];
}

/** The dials for this decision, or null when it has none worth giving. */
export function betweenFor(key: string, plan: Plan, result: Result, today: Date): Between | null {
  switch (key) {
    case "freedom-date":
      return freedomDate(plan, result, today);
    case "social-security":
      return socialSecurity(plan, today);
    case "mix":
      return mix(plan);
    case "guardrail":
      return guardrail(plan);
    default:
      return null;
  }
}

function freedomDate(plan: Plan, result: Result, today: Date): Between | null {
  const now = nowMonthOf(today);
  const working = plan.people.filter((p) => retireMonth(p) > now);
  if (!working.length) return null;
  const freedom = result.timeline.freedom;
  const contribution = plan.savings.monthlyContribution;
  // No one can stop before today, and a date more than five years out says little.
  const earliest = -Math.min(48, ...working.map((p) => retireMonth(p) - now));
  const maxSaving = Math.max(500, Math.ceil(Math.max(contribution * 2, (result.requiredMonthly ?? 0) * 1.25) / 50) * 50);
  return {
    initial: { months: 0, saving: contribution },
    apply: (p, d) => withMonthlySaving(shiftRetirement(p, d.months, today), d.saving),
    controls: (d, set) => (
      <>
        <div className="gd-dial">
          <span>Freedom starts</span>
          <Slider label="Freedom starts" value={d.months} min={earliest} max={60} step={1} mark={0} onChange={(months) => set({ months })} format={(v) => monthLabel(freedom + v)} />
        </div>
        <div className="gd-dial">
          <span>Saving a month</span>
          <Slider label="Saving a month" value={d.saving} min={0} max={maxSaving} step={50} mark={contribution} onChange={(saving) => set({ saving })} format={money} />
        </div>
      </>
    ),
    label: (d) => `Freedom in ${monthLabel(freedom + d.months)}, saving ${money(d.saving)} a month`,
    actions: (d) =>
      Math.abs(d.saving - contribution) >= 50
        ? [{ text: `${d.saving > contribution ? "Raise" : "Lower"} saving to ${money(d.saving)} a month: payroll contributions and automatic transfers, then check the next statement`, who: "you", dueDays: 30 }]
        : [],
  };
}

function socialSecurity(plan: Plan, today: Date): Between | null {
  const now = nowMonthOf(today);
  // Past 70, or already claiming, there is no choice left.
  const streams = plan.income.flatMap((i) => {
    if (i.kind !== "social-security" || !plan.people[i.person]) return [];
    const age = ageAt(plan.people[i.person], now);
    return age >= 70 || i.claimAge <= age ? [] : [{ id: i.id, person: i.person, claim: i.claimAge, min: Math.max(62, Math.ceil(age)) }];
  });
  if (!streams.length) return null;
  const nameFor = (person: number) => nameOf(plan.people[person], person);
  const initial: Dial = Object.fromEntries(streams.map((s) => [s.id, Math.min(70, Math.max(s.min, s.claim))]));
  const describe = (d: Dial) => streams.map((s) => `${nameFor(s.person)} at ${ageLabel(d[s.id])}`).join(", ");
  return {
    initial,
    apply: (p, d) => ({ ...p, income: p.income.map((i) => (i.kind === "social-security" && d[i.id] !== undefined ? { ...i, claimAge: d[i.id] } : i)) }),
    controls: (d, set) =>
      streams.map((s) => (
        <div key={s.id} className="gd-dial">
          <span>{nameFor(s.person)} claims at</span>
          <Slider label={`${nameFor(s.person)} claims at`} value={d[s.id]} min={s.min} max={70} step={1} mark={initial[s.id]} onChange={(v) => set({ [s.id]: v })} format={ageLabel} />
        </div>
      )),
    label: describe,
    actions: (d) => streams.map((s) => ({ text: `Claim Social Security for ${nameFor(s.person)} at ${ageLabel(d[s.id])}, applying about three months before at ssa.gov`, who: "you", dueDays: null })),
  };
}

function mix(plan: Plan): Between {
  const now = plan.investing.stocksAfter;
  return {
    initial: { stocks: now },
    apply: (p, d) => ({ ...p, investing: { ...p.investing, stocksAfter: d.stocks } }),
    controls: (d, set) => (
      <div className="gd-dial">
        <span>In stocks once freedom starts</span>
        <Slider label="In stocks once freedom starts" value={d.stocks} min={0.2} max={1} step={0.05} mark={now} onChange={(stocks) => set({ stocks })} format={percent} />
      </div>
    ),
    label: (d) => `${percent(d.stocks)} stocks, ${percent(1 - d.stocks)} bonds`,
    actions: (d) =>
      Math.abs(d.stocks - now) < 1e-9
        ? []
        : [{ text: `Plan to move savings to about ${percent(d.stocks)} stocks over the five years before freedom, and rebalance each year`, who: "planner" as Advisor, dueDays: null }],
  };
}

function guardrail(plan: Plan): Between | null {
  if (!plan.goals.some((g) => g.priority !== "need" && g.frequency === "recurring" && g.amount > 0)) return null;
  const behind = plan.investing.guardrail?.behind ?? 0.2;
  const now = plan.investing.guardrail?.cut ?? 0;
  return {
    initial: { cut: now },
    apply: (p, d) => ({ ...p, investing: { ...p.investing, guardrail: d.cut > 0 ? { behind, cut: d.cut } : null } }),
    controls: (d, set) => (
      <div className="gd-dial">
        <span>Trim wants and wishes by</span>
        <Slider label={`Trim yearly wants and wishes after savings fall ${percent(behind)} behind`} value={d.cut} min={0} max={0.4} step={0.05} mark={now} onChange={(cut) => set({ cut })} format={percent} />
      </div>
    ),
    label: (d) => (d.cut > 0 ? `Trim yearly wants and wishes ${percent(d.cut)} after a bad run` : "Spend as planned, whatever markets do"),
    actions: (d) =>
      d.cut > 0
        ? [{ text: `Each January in freedom, compare savings with the plan; if more than ${percent(behind)} behind, trim recurring wants and wishes by ${percent(d.cut)} that year`, who: "you" as Advisor, dueDays: null }]
        : [],
  };
}
