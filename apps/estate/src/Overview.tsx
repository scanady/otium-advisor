import { isoDay } from "@kumiren/engine/days";
import { toSettle } from "@kumiren/engine/estate";
import { DESIGN } from "@kumiren/engine/estateAdvice";
import { LAST } from "@kumiren/engine/estateAfter";
import { nextTrial, trialsFor } from "@kumiren/engine/estateHandbook";
import { isLate, isSigned, stepsFor } from "@kumiren/engine/estateSteps";
import { dateShort, plural } from "@kumiren/engine/format";
import { NextStep } from "@kumiren/ui/NextStep";
import { Scene } from "@kumiren/ui/Scene";
import { listed, namer } from "./model";
import { nameOf, type PageId } from "./pages";
import type { PlanProps } from "./view";

/** What each page they go through is for, as the reason to open it next. */
const PARTS: { id: PageId; says: string; cta: string; will?: string }[] = [
  { id: "plan", says: "See who is in charge and who benefits, from today to long after you've gone.", cta: "See how it works" },
  { id: "in", says: "Check what goes into the trust and what goes by its own form.", will: "Check what goes by the will and what goes by its own form.", cta: "Check it" },
  { id: "who", says: "Choose who takes over if you can't, and after you.", cta: "Choose who" },
  { id: "terms", says: "Check the rules the trust would follow.", will: "See what a will can and can't do.", cta: "Read them" },
  { id: "try", says: "See whether the plan holds up in a harder life.", cta: "Try it" },
  { id: "papers", says: "Read the drafts written from your answers, and fill in what's blank.", cta: "See your papers" },
];

interface Next {
  kicker?: string;
  title: string;
  says: string;
  href: string;
  cta: string;
}

/** The first thing not done yet, in the order the menu has it; null once everything is. */
function nextOf(props: PlanProps, went: (id: PageId) => boolean): Next | null {
  const { doc, view } = props;
  const { s, plan, blocked, design, trust } = view;
  if (blocked) return { title: blocked.action, says: blocked.why, href: blocked.at, cta: "Start" };
  if (plan.design === null) return { title: "Read our advice", says: "It says what kind of plan suits you, and why. You choose.", href: "#/advice", cta: "See our advice" };
  if (!isSigned(s, doc.estate, design)) {
    const left = PARTS.filter((p) => !went(p.id) && (p.id !== "papers" || view.papers !== null));
    if (left.length) return { kicker: left.length === PARTS.length ? "Go through your plan" : `Go through your plan: ${left.length} ${plural(left.length, "page", "pages")} left`, title: nameOf(left[0].id, trust), says: (!trust && left[0].will) || left[0].says, href: `#/${left[0].id}`, cta: left[0].cta };
  }
  const steps = stepsFor(s, doc.household, doc.estate, design, props.today).flatMap((g) => g.steps);
  const today = isoDay(props.today);
  // What is late comes first, and what they can do now comes before what they are waiting to hear about.
  const step = steps.find((x) => isLate(x, today)) ?? steps.find((x) => x.state === "open" || x.state === "check") ?? steps.find((x) => x.state === "asked");
  if (!step) {
    const trial = nextTrial(trialsFor(s, doc.estate, design, props.today));
    return trial && { kicker: "Find out if it would work", title: trial.text, says: trial.why, href: `#/handbook/try/${trial.id}`, cta: "See how" };
  }
  const title = step.state === "asked" ? `Check on it: ${step.text.charAt(0).toLowerCase()}${step.text.slice(1)}` : step.text;
  return { kicker: "Make it real", title, says: step.state === "asked" ? `Sent ${dateShort(new Date(`${step.asked}T12:00`))}. It's done when you have this: ${step.proof.charAt(0).toLowerCase()}${step.proof.slice(1)}` : `${isLate(step, today) ? `This was due ${dateShort(new Date(`${step.by}T12:00`))}. ` : ""}${step.note ?? step.why}`, href: `#/real/todo/${step.id}`, cta: "See how" };
}

/** Where they stand, the one next step, and what would happen as things are: all of it worked out on other pages. */
export function Overview(props: PlanProps & { went: (id: PageId) => boolean; /** How much there is to do, in both plans. */ left: number }) {
  const { doc, view, things, today, went, left } = props;
  const { s, plan, design, trust, blocked } = view;
  const { people } = doc.household;
  const name = namer(doc);
  const year = today.getFullYear();
  const signed = plan.design !== null && isSigned(s, doc.estate, design);
  const died = people.filter((p) => plan.died[p.id]);
  const over = plan.died[LAST] !== undefined || died.length === people.length;
  const next: Next | null =
    over || died.length
      ? { title: "Go through what to do now", says: "One step at a time, with dates where something has a deadline.", href: `#/after/${over ? LAST : died[0].id}`, cta: "Open the guide" }
      : nextOf(props, went);

  // A trust controls nothing until things are moved into it, so signed isn't finished until they are.
  const moves = signed ? stepsFor(s, doc.household, doc.estate, design).flatMap((g) => g.steps).filter((x) => things.some((t) => x.id === `move-${t.key}`)) : [];
  const filled = moves.filter((x) => x.state === "done").length;
  const filling = filled < moves.length;

  const [title, says] =
    over || died.length
      ? [over ? "Settling the estate" : `We're sorry about ${name(died[0].id)}`, "Almost nothing has to be done today, and it's fine to ask for help with any of it."]
      : plan.design === null
        ? ["You don't have a plan yet", blocked ? "Answer a few questions and we'll suggest one." : "Our advice is ready for you to read."]
        : !signed
          ? ["Not signed yet", "None of it is in place until you sign it."]
          : filling
            ? ["Signed, not in place yet", filled === 0 ? (trust ? "Nothing is confirmed in the trust yet." : "No form is confirmed yet.") : `Only ${filled} of ${moves.length} things are confirmed in place.`]
            : ["Signed, and in place", "Look again after anything big changes."];
  const kind = plan.design === null ? "Your estate plan" : !trust && !s.two ? "A will" : DESIGN[design].name;

  const groups = plan.design === null || blocked ? [] : stepsFor(s, doc.household, doc.estate, design, today);
  const all = groups.flatMap((g) => g.steps);
  const day = isoDay(today);
  const parts = PARTS.filter((p) => p.id !== "papers" || view.papers !== null);
  const pages: PageId[] = ["matters", "advice", ...parts.map((p) => p.id)];
  const toRead = signed ? [] : pages.filter((id) => !went(id));
  const trials = signed && !blocked ? trialsFor(s, doc.estate, design, today) : [];
  /** Each stage of the plan, how far along it is, and what is left in it. */
  const stages = plan.design === null ? [] : [
    { title: "Decide", done: pages.length - toRead.length, of: pages.length, left: toRead.map((id) => nameOf(id, trust)), href: `#/${toRead[0] ?? "plan"}` },
    ...groups.map((g) => { const left = g.steps.filter((x) => x.state !== "done"); return { title: g.title, done: g.steps.length - left.length, of: g.steps.length, left: left.map((x) => x.text), href: `#/real/todo${left[0] ? `/${left[0].id}` : ""}` }; }),
  ];
  const sum = (of: (g: (typeof stages)[number]) => number) => stages.reduce((n, g) => n + of(g), 0);
  const [done, inAll] = [sum((g) => g.done), sum((g) => g.of)];
  if (signed && stages.length > 0) {
    // What can be tried now comes before what is waiting for something.
    const first = nextTrial(trials);
    const left = trials.filter((x) => x.state !== "done").sort((a, b) => Number(b === first) - Number(a === first));
    stages.push({ title: "Try it out", done: trials.length - left.length, of: trials.length, left: left.map((x) => x.text), href: `#/handbook/try${left[0] ? `/${left[0].id}` : ""}` });
  }
  const settle = plan.design === null ? 0 : toSettle(things, doc.household, doc.estate, year).length;
  /** What can't wait for its turn, each by name. */
  const watch = [
    ...all.filter((x) => isLate(x, day) && x.state === "open").map((x) => ({ x, tag: "Late" })),
    ...all.filter((x) => x.state === "check").map((x) => ({ x, tag: "Look again" })),
    ...all.filter((x) => isLate(x, day) && x.state === "asked").map((x) => ({ x, tag: "Late, no answer" })),
  ];

  return (
    <div className="stack">
      <h1 className="sr-only">Overview</h1>
      <div className="es-home">
        <section className="sky es-home__plan" aria-labelledby="es-home-plan">
          <Scene />
          {!over && died.length === 0 && <p className="sky__kind">{kind}{s.two ? `, for ${listed(s.people.map((p) => p.name))}` : ""}</p>}
          <h2 className="sky__title" id="es-home-plan">
            {title}
          </h2>
          <p className="es-home__says">{says}</p>
          {stages.length > 0 && !over && died.length === 0 && (
            <p>
              {done} of {inAll} done, from deciding to finishing up.
            </p>
          )}
        </section>
        <section className="sec es-home__next" aria-labelledby="es-home-next">
          <h2 className="sec__title" id="es-home-next">
            Next up
          </h2>
          {next ? <NextStep {...next} /> : <p>Nothing needs you now. Look again after a birth, a death, a marriage, a divorce, a move or a new account.</p>}
          {left > 0 && (
            <p className="es-home__all">
              <a className="link" href="#/todo">
                See everything to do ({left})
              </a>
            </p>
          )}
        </section>
      </div>
      {stages.length > 0 && !over && died.length === 0 && (
        <section className="sec" aria-labelledby="es-home-stands">
          <h2 className="sec__title" id="es-home-stands">
            Where your plan stands
          </h2>
          {watch.length > 0 && (
            <ul className="es-watch">
              {watch.map(({ x, tag }) => (
                <li key={x.id}>
                  <span className="tag tag--now">{tag}</span>{" "}
                  <a className="link" href={`#/real/todo/${x.id}`}>
                    {x.text}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <ul className="es-stages">
            {stages.map((g) => (
              <li key={g.title}>
                <a href={g.href}>
                  <b>{g.title}</b>
                  <span className="es-stages__bar" aria-hidden>
                    <i style={{ width: `${(g.done / Math.max(1, g.of)) * 100}%` }} />
                  </span>
                  <span className="es-stages__count">
                    {g.done === g.of ? "Done" : `${g.done} of ${g.of} done`}
                    {g.left.length > 0 && <small>Next: <span className="link">{g.left[0]}</span>{g.left.length > 1 ? `, and ${g.left.length - 1} more` : ""}</small>}
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <p className="es-note">
            {settle > 0 ? `If something happened today, ${settle} ${plural(settle, "thing", "things")} would still need settling.` : "If something happened today, everything has someone to go to."}{" "}
            <a className="link" href="#/what-if">
              See As signed today
            </a>
          </p>
        </section>
      )}
    </div>
  );
}
