import { dayDate } from "@kumiren/engine/days";
import { dateMonthLong, plural } from "@kumiren/engine/format";
import { opensOn } from "@kumiren/engine/rounds";
import { nameOf } from "@kumiren/engine/people";
import type { PersonIndex, Plan } from "@kumiren/engine/plan";
import { Field, NumberField } from "@kumiren/ui/fields";
import { Fold } from "@kumiren/ui/Fold";
import { ChevronRight } from "lucide-react";
import { StepHow, StepRow } from "@kumiren/ui/Step";
import { useEffect, useMemo, useRef, useState } from "react";
import { confirmStep, isLate, isNow, setStep, stepsOf, type Step } from "../../decisions";
import { isoDay } from "@kumiren/engine/days";
import { ADVISORS } from "../../guidance";
import { decideAt, hrefTo } from "../../routes";
import { DECIDE_FIRST } from "../../useTodos";
import type { PageProps } from "../types";
import { dateText } from "./shared";

function Standing({ step, day }: { step: Step; day: string }) {
  if (step.state === "done") return <span className="tag tag--ok">Done</span>;
  if (step.state === "check") return <span className="tag tag--now">Look again</span>;
  if (step.state === "asked") return isLate(step, day) ? <span className="tag tag--now">Late, no answer</span> : <span className="tag">Waiting to hear</span>;
  return isLate(step, day) ? <span className="tag tag--now">Late</span> : null;
}
const whose = (step: Step, plan: Plan) => (plan.people.length < 2 ? "" : step.by === "both" ? "Both of you" : nameOf(plan.people[step.by], step.by));
const whenOf = (x: Step) => (x.state === "done" ? (x.action.done ? dateText(x.action.done) : "") : x.state === "asked" ? `Sent ${dateText(x.action.asked!)}` : x.due ? `${x.yearly ? "Every year, next by" : "By"} ${dateText(x.due)}` : "");

/** Steps named where they come up; each opens on What to do, the one place they are done. */
export function StepLinks({ steps, plan, today }: { steps: Step[]; plan: Plan; today: Date }) {
  const day = isoDay(today);
  return (
    <div className="items step__links">
      {steps.map((x) => (
        <a key={x.id} className="item__head step__link" href={hrefTo("decide", decideAt.step(x.id))}>
          <span className="item__name">
            <b>
              {x.title} <Standing step={x} day={day} />
            </b>
          </span>
          <span className="item__value step__when">
            {x.state !== "done" && whose(x, plan) && <span>{whose(x, plan)}</span>}
            <small>{whenOf(x)}</small>
          </span>
          <ChevronRight size={16} aria-hidden />
        </a>
      ))}
    </div>
  );
}

function Body({ step, plan, update, today, next, again }: { step: Step; next: () => void; /** Its decision is worth another look. */ again: boolean } & Pick<PageProps, "plan" | "update" | "today">) {
  const day = isoDay(today);
  const [value, setValue] = useState<number | null>(null);
  const patch = (p: Parameters<typeof setStep>[2], undo?: string) => update((q) => setStep(q, step.id, p), undo ? { undo } : undefined);
  const done = step.state === "done";
  // It has to be sent before anything can come back: that is the button to press now.
  const first = step.sent !== undefined && step.state === "open";
  // Left empty on purpose: a figure already filled in would prove nothing.
  const short = step.ask !== undefined && value !== null && (step.ask.value > 0 || step.ask.zero === true) && Math.abs(value - step.ask.value) >= 1;
  return (
    <>
      {again && (
        <p className="step__proof">
          <b>{DECIDE_FIRST}.</b>
        </p>
      )}
      {step.missed && (
        <p className="step__proof">
          <b>{step.missed}'s was never marked done.</b>
        </p>
      )}
      {step.note && (
        <p className="step__proof">
          <b>{step.note}</b>
        </p>
      )}
      {step.says && <p className="step__proof">{step.text.replace(/\.$/, "")}.</p>}
      <p className="step__proof">
        From your decision:{" "}
        <a className="link" href={hrefTo("decide", decideAt.item(step.record.key))}>
          {step.record.choiceLabel}
        </a>
        {step.who !== "you" && `. Do it with your ${ADVISORS[step.who].title.toLowerCase()}`}.{step.counted && " Your plan already counts on it."}
      </p>
      <StepHow how={step.how} proof={step.proof} />
      {!done && (
        <div className="step__fields">
          {plan.people.length > 1 && (
            <Field label="Who does it">
              <select value={String(step.by)} onChange={(e) => patch({ by: e.target.value === "both" ? "both" : (Number(e.target.value) as PersonIndex) })}>
                {plan.people.map((p, i) => (
                  <option key={i} value={i}>
                    {nameOf(p, i)}
                  </option>
                ))}
                <option value="both">Both of you</option>
              </select>
            </Field>
          )}
          {!step.yearly && (
            <Field label="By when">
              <input type="date" className="text-input" value={step.due ?? ""} onChange={(e) => patch({ due: e.target.value || null })} />
            </Field>
          )}
          {step.ask && (
            <Field label={step.ask.label}>
              <NumberField kind="money" value={value ?? 0} empty={value === null} onChange={setValue} />
            </Field>
          )}
        </div>
      )}
      <div className="step__acts">
        {done ? (
          step.action.done && !step.there && !step.ask && (
            <button type="button" className="btn btn--quiet btn--sm" onClick={() => patch({ done: null })}>
              Open it again
            </button>
          )
        ) : step.yearly && step.state === "later" ? (
          <span className="note">
            {step.action.done && `Last done ${dateText(step.action.done)}. `}Nothing to do until {dateMonthLong(dayDate(opensOn(step.due!)))}.
          </span>
        ) : step.there ? (
          <a className="btn" href={step.there.href}>
            {step.there.label}
          </a>
        ) : (
          <>
            {first && (
              <button type="button" className="btn" onClick={() => patch({ asked: day, done: null }, `Waiting to hear: ${step.title}`)}>
                {step.sent}
              </button>
            )}
            <button
              type="button"
              className={first ? "btn btn--line" : "btn"}
              disabled={step.ask !== undefined && (value === null || (value <= 0 && !step.ask.zero))}
              onClick={() => {
                update((q) => confirmStep(q, step, today, step.ask ? (value ?? undefined) : undefined), { undo: short ? "Kept what went in" : `Done: ${step.title}` });
                if (!short) next();
              }}
            >
              {short ? "Keep this as what went in" : step.yearly ? step.did : `${step.did}: mark it done`}
            </button>
            {step.yearly && step.action.done && <span className="note">Last done {dateText(step.action.done)}</span>}
          </>
        )}
      </div>
    </>
  );
}

/** What was decided, being carried out: what to do now, what comes later on its day, and what is done. */
export function StepsPage({ plan, update, today, todos, agenda, open }: Pick<PageProps, "plan" | "update" | "today" | "todos" | "agenda"> & { open: string | null }) {
  const steps = useMemo(() => stepsOf(plan, today, todos.estate), [plan, today, todos]);
  const day = isoDay(today);
  const ready = (list: Step[]) => list.find((x) => x.state === "open" || x.state === "check")?.id ?? null;
  const [at, setAt] = useState<string | null>(() => open ?? ready(steps));
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    setAt(open);
    list.current?.querySelector(`[data-step="${CSS.escape(open)}"]`)?.scrollIntoView({ block: "center" });
  }, [open]);
  if (steps.length === 0)
    return (
      <section className="sec sec--start">
        <h2 className="sec__title">Nothing to do yet</h2>
        <p>When you decide something, what it takes to make it happen is listed here.</p>
        <a className="btn" href="#/decide">
          Go to Decide
        </a>
      </section>
    );
  const now = steps.filter(isNow);
  const later = steps.filter((x) => x.state === "later");
  const done = steps.filter((x) => x.state === "done");
  const late = now.filter((x) => isLate(x, day) && x.state !== "asked").length;
  const waiting = now.filter((x) => x.state === "asked").length;
  const counted = steps.filter((x) => x.counted).length;
  const goOn = (from: string) => {
    const id = ready(now.filter((x) => x.id !== from));
    setAt(id);
    if (id) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"] .item__head`)?.focus());
  };
  const row = (x: Step) => (
    <StepRow key={x.id} id={x.id} text={x.title} tag={<Standing step={x} day={day} />} who={x.state === "done" ? undefined : whose(x, plan)} when={whenOf(x)} open={at === x.id} onToggle={() => setAt(at === x.id ? null : x.id)} paper={x.state !== "done" && <StepHow how={x.how} proof={x.proof} />}>
      <Body step={x} again={x.state !== "done" && !!agenda.byId.get(x.record.key)?.revisit} plan={plan} update={update} today={today} next={() => goOn(x.id)} />
    </StepRow>
  );
  return (
    <section className="sec step__top" aria-label="Your steps" ref={list}>
      <p>
        <b>
          {done.length} of {steps.length} done.
        </b>
        {late > 0 && ` ${late} late.`}
        {waiting > 0 && ` ${waiting} waiting to hear back.`}
      </p>
      {counted > 0 && (
        <p>
          Your plan already counts on {counted} that {plural(counted, "isn't", "aren't")} done, so what it says holds only if {plural(counted, "it gets", "they get")} done.
        </p>
      )}
      {now.length > 0 && (
        <>
          <h2 className="sec__title">Now</h2>
          <div className="items">{now.map(row)}</div>
        </>
      )}
      {later.length > 0 && (
        <Fold label="Later, each on its day" note={`${later.length}, next by ${dateText(later[0].due!)}`} open={later.some((x) => x.id === open)}>
          <div className="items">{later.map(row)}</div>
        </Fold>
      )}
      {done.length > 0 && (
        <Fold label="Done" note={String(done.length)} open={done.some((x) => x.id === open)}>
          <div className="items">{done.map(row)}</div>
        </Fold>
      )}
    </section>
  );
}
