import { ageAt, firstRetiree, monthOf, retireMonth, type Month } from "@kumiren/engine";
import { useState } from "react";
import { ageLabel, duration, monthLabel, monthLabelLong } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { hrefTo } from "../routes";
import { reviewState } from "@kumiren/engine/reviews";
import type { Person, Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { Avatar } from "@kumiren/ui/Avatar";
import { DecidedNote } from "./DecidedNote";
import { Slider } from "./fields";
import { useToday } from "./today";
import { retireAgeMax } from "./PlanThroughField";
import "./RetirementDates.css";

const MIN_AGE = 50;

/** "3 yr 2 mo from now" / "this month" / "2 yr ago". */
function fromNow(m: Month, now: Month): string {
  if (m === now) return "this month";
  return m > now ? `${duration(m - now)} from now` : `${duration(now - m)} ago`;
}

/** The sentence under the freedom date: who stops when, and how long the other keeps working. */
export function retirementSummary(people: Person[], now: Month): string {
  const couple = people.length > 1;
  const months = people.map(retireMonth);
  const first = firstRetiree(people);
  const freedom = months[first];
  const later = couple ? (first === 0 ? 1 : 0) : null;
  const gap = later === null ? 0 : months[later] - freedom;
  const begun = freedom <= now;
  const name = (i: number) => nameOf(people[i], i);
  if (!couple) return `${fromNow(freedom, now)}.`;
  if (gap === 0) return begun ? "You both stopped working that month." : "You both stop working that month.";
  if (months[later!] <= now) return `${name(first)} stopped working ${fromNow(freedom, now)}, ${name(later!)} ${fromNow(months[later!], now)}.`;
  return `${begun ? `${name(first)} stopped working ${fromNow(freedom, now)}` : `When ${name(first)} stops working`}. ${name(later!)} keeps working ${duration(months[later!] - Math.max(freedom, now))} more, until ${monthLabelLong(months[later!])}.`;
}

/**
 * When each person stops working. Freedom starts with the first; whoever is still working
 * keeps earning and saving until they stop too.
 */
export function RetirementDates({ plan, update, showSummary = true, showNote = true }: { plan: Plan; update: UpdatePlan; /** The freedom date and who stops when, under the sliders; off where the page already says it above. */ showSummary?: boolean; /** The note on the 59½ and 65 rules; off where the page words it for where the household stands. */ showNote?: boolean }) {
  const { people } = plan;
  const couple = people.length > 1;
  const today = useToday();
  const now = monthOf(today.getFullYear(), today.getMonth() + 1);
  const months = people.map(retireMonth);
  const first = firstRetiree(people);
  const freedom = months[first];
  const later = couple ? (first === 0 ? 1 : 0) : null;
  const gap = later === null ? 0 : months[later] - freedom;

  // Someone who has already stopped has no date to move, so their slider waits behind "Change".
  const [changing, setChanging] = useState<number[]>([]);
  const stopped = (i: number) => months[i] <= now && !changing.includes(i);
  // Once setup is done the date is a decision the two of you agree in Decide: whoever is still working shows it as decided, with the way to Decide. Setting it the first time (Set up) is not a re-decision.
  const decided = reviewState(plan, today).state !== "setup";
  const held = (i: number) => decided && months[i] > now;

  const setPerson = (i: number, patch: Partial<Person>) => update((p) => ({ ...p, people: p.people.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));

  // The lanes run from today to a little past the last stop.
  const from = Math.min(now, ...months);
  const to = Math.max(...months, now + 12) + 18;
  /** CSS position along the timeline. */
  const at = (m: Month) => `${((Math.min(to, Math.max(from, m)) - from) / (to - from)) * 100}%`; // CSS
  const bandFrac = (Math.min(to, Math.max(from, freedom)) - from) / (to - from);
  // The 59½ and 65 rules apply to whoever is youngest when withdrawals begin.
  const youngest = Math.min(...people.map((p) => ageAt(p, Math.max(freedom, now))));

  return (
    <div className="rd">
      <div className="rd-people">
        {people.map((p, i) => (
          <div key={i} className="rd-person">
            <div className="rd-person__head">
              <Avatar index={i} name={p.name} size={36} className="rd-avatar" />
              <span className="rd-person__name">
                {couple ? `${nameOf(p, i)} ${stopped(i) ? "stopped" : "stops"} working` : stopped(i) ? "You stopped working" : "You stop working"}
              </span>
              <span className="rd-person__when">
                <b>{monthLabel(months[i])}</b> · {fromNow(months[i], now)}
              </span>
            </div>
            {stopped(i) ? (
              <p className="rd-person__done">
                Stopped at age {ageLabel(p.retireAge)}.{" "}
                <button type="button" className="link" onClick={() => setChanging((c) => [...c, i])}>
                  Change
                </button>
              </p>
            ) : held(i) ? (
              <p className="rd-person__done">At age {ageLabel(p.retireAge)}.</p>
            ) : (
              <Slider
                label={`${nameOf(p, i)}'s age when they stop working`}
                value={p.retireAge}
                min={Math.min(MIN_AGE, Math.floor(p.retireAge))}
                max={retireAgeMax(p, 0.25, p.retireAge)}
                step={0.25}
                onChange={(retireAge) => setPerson(i, { retireAge })}
                format={(n) => `age ${ageLabel(n)}`}
              />
            )}
          </div>
        ))}
      </div>

      {people.some((_, i) => held(i)) && (
        <div className="rd-held">
          <DecidedNote plan={plan} decision="freedom-date" held />
          <a className="link" href={hrefTo("decide", "freedom-date")}>
            Change it in Decide
          </a>
        </div>
      )}

      {couple && months.some((m) => m > now) && (
        <div className="rd-lanes" aria-hidden>
          {people.map((p, i) => (
            <div key={i} className="rd-lane">
              <span className="rd-lane__name">{nameOf(p, i)}</span>
              <span className="rd-lane__track">
                <i className={`rd-lane__work rd-lane__work--${i}`} style={{ left: at(from), width: `calc(${at(months[i])} - ${at(from)})` }} />
                <i className="rd-lane__free" style={{ left: at(months[i]), right: 0 }} />
              </span>
            </div>
          ))}
          <div className="rd-lane rd-lane--axis">
            <span />
            <span className="rd-lane__track">
              {gap > 0 && months[later!] > now && (
                <>
                  <i className="rd-lane__overlap" style={{ left: at(freedom), width: `calc(${at(freedom + gap)} - ${at(freedom)})` }} />
                  <span
                    className={`rd-lane__tick rd-lane__tick--band${bandFrac > 0.5 ? " rd-lane__tick--end" : ""}`}
                    style={bandFrac > 0.5 ? undefined : { left: at(freedom), maxWidth: `calc(${100 - bandFrac * 100}% - 44px)` }}
                  >
                    <span className="rd-lane__who">{nameOf(people[later!], later!)} still working</span>
                    <span className="rd-lane__who-short">Still working</span>
                  </span>
                </>
              )}
              <i className="rd-lane__mark" style={{ left: at(freedom) }} />
              <span className="rd-lane__tick rd-lane__tick--today" style={{ left: at(now) }}>
                Today
              </span>
              <span className="rd-lane__tick rd-lane__tick--freedom" style={{ left: at(freedom) }}>
                Freedom
              </span>
            </span>
          </div>
        </div>
      )}

      {showSummary && (
        <div className="rd-sum" aria-live="polite">
          <span className="rd-sum__label">{freedom <= now ? "Freedom began" : "Freedom begins"}</span>
          <b className="rd-sum__date">{monthLabelLong(freedom)}</b>
          <span className="rd-sum__text">{retirementSummary(people, now)}</span>
        </div>
      )}

      {showNote && <p className="note">
        {youngest < 59.5
          ? "Before 59½, most retirement accounts charge a 10% penalty on withdrawals, so the early years usually run on money outside them. Health insurance until Medicare at 65 is also yours to pay."
          : youngest < 65
            ? `From 59½ you can use most retirement accounts without the 10% early-withdrawal penalty. Until Medicare starts at 65, health insurance is yours to pay${people.length > 1 ? " for each of you" : ""} once you stop working.`
            : "Medicare covers health care from 65, and Social Security can already be claimed."}
      </p>}
    </div>
  );
}
