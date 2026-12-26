import { receiptsOf, whoGetsWhat } from "@kumiren/engine/estate";
import { DESIGN, heirWords } from "@kumiren/engine/estateAdvice";
import { placeOf } from "@kumiren/engine/rules/placing";
import { isSigned, LAST } from "@kumiren/engine/estateAfter";
import { todosFor } from "@kumiren/engine/estateNext";
import { estimate, plural } from "@kumiren/engine/format";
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
function nextOf({ doc, view }: PlanProps, went: (id: PageId) => boolean): Next | null {
  const { s, plan, blocked, design, trust } = view;
  if (blocked) return { title: blocked.action, says: blocked.why, href: blocked.at, cta: "Start" };
  if (plan.design === null) return { title: "Read our advice", says: "It says what kind of plan suits you, and why. You choose.", href: "#/advice", cta: "See our advice" };
  if (!isSigned(doc.estate, design)) {
    const left = PARTS.filter((p) => !went(p.id) && (p.id !== "papers" || view.papers !== null));
    if (left.length) return { kicker: left.length === PARTS.length ? "Go through your plan" : `Go through your plan: ${left.length} ${plural(left.length, "page", "pages")} left`, title: nameOf(left[0].id, trust), says: (!trust && left[0].will) || left[0].says, href: `#/${left[0].id}`, cta: left[0].cta };
  }
  const todos = todosFor(s, doc.household, doc.estate, design).flatMap((g) => g.todos);
  const todo = todos.find((t) => !plan.done.includes(t.id));
  if (!todo) return null;
  // What stays outside the trust gets a new form: "fill the trust" would sound like moving the account.
  const thing = s.things.find((t) => todo.id === `move-${t.key}`);
  const title = !thing ? todo.text : trust && placeOf(thing, s, doc.estate).place === "in" ? `Move into the trust: ${todo.text}` : `Change who gets ${todo.text}`;
  return { kicker: `Make it real: ${todos.filter((t) => plan.done.includes(t.id)).length} of ${todos.length} done`, title, says: todo.why, href: todo.at ?? "#/real/todo", cta: todo.at ? "Do it now" : "See the list" };
}

/** Where they stand, the one next step, and what would happen as things are: all of it worked out on other pages. */
export function Overview(props: PlanProps & { went: (id: PageId) => boolean }) {
  const { doc, view, things, today, went } = props;
  const { s, plan, design, trust, blocked } = view;
  const { people } = doc.household;
  const name = namer(doc);
  const year = today.getFullYear();
  const signed = plan.design !== null && isSigned(doc.estate, design);
  const died = people.filter((p) => plan.died[p.id]);
  const over = plan.died[LAST] !== undefined || died.length === people.length;
  const next: Next | null =
    over || died.length
      ? { title: "Go through what to do now", says: "One step at a time, with dates where something has a deadline.", href: `#/after/${over ? LAST : died[0].id}`, cta: "Open the guide" }
      : nextOf(props, went);

  // A trust controls nothing until things are moved into it, so signed isn't finished until they are.
  const filling = signed && todosFor(s, doc.household, doc.estate, design).some((g) => g.todos.some((t) => things.some((x) => t.id === `move-${x.key}`) && !plan.done.includes(t.id)));

  const [title, says] =
    over || died.length
      ? [over ? "Settling the estate" : `We're sorry about ${name(died[0].id)}`, "Almost nothing has to be done today, and it's fine to ask for help with any of it."]
      : plan.design === null
        ? ["You don't have a plan yet", blocked ? "Answer a few questions and we'll suggest one." : "Our advice is ready for you to read."]
        : [!trust && !s.two ? "A will" : DESIGN[design].name, signed ? (filling ? (trust ? "Signed, but not finished: the trust is still being filled." : "Signed, but not finished: some forms still need updating.") : "Signed, and in place.") : "This new plan isn't signed yet, so none of it is in place."];
  const to = plan.design === null || over || died.length ? null : `${s.two ? "First you look after each other. After you both, " : "After you, "}what's left goes to ${heirWords(s)}${design === "long" ? ", in trusts that go on protecting it" : design === "stage" ? ", handed over at the ages you choose" : ", with no conditions"}.`;

  const cases = people.length > 1 ? [...people.map((p) => ({ at: p.id, who: `If ${name(p.id)} died`, dead: [p.id] })), { at: "both", who: "If you both died", dead: people.map((p) => p.id) }] : [{ at: people[0]?.id ?? "", who: "If you died", dead: people.map((p) => p.id) }];
  const goes = (dead: string[]) => {
    const all = receiptsOf(whoGetsWhat(things, doc.estate, new Set(dead), year));
    const sum = (id: string) => all.find((r) => r.to === id)?.total ?? 0;
    const chosen = all.filter((r) => r.to !== "state" && r.to !== "unsaid");
    const parts = [...chosen.slice(0, 2).map((r) => `${estimate(r.total)} to ${name(r.to)}`), ...(chosen.length > 2 ? [`${estimate(chosen.slice(2).reduce((a, r) => a + r.total, 0))} to ${chosen.length - 2} ${plural(chosen.length - 2, "other", "others")}`] : [])];
    return [parts.length ? `${listed(parts)}.` : "", sum("state") > 0 ? `State law decides ${estimate(sum("state"))}.` : "", sum("unsaid") > 0 ? `We don't know yet who gets ${estimate(sum("unsaid"))}.` : ""].filter(Boolean).join(" ") || "Nothing would change hands.";
  };

  const unsaid = whoGetsWhat(things, doc.estate, new Set(people.map((p) => p.id)), year).some((g) => g.to === "unsaid");
  // Once the new plan is signed, what they entered before it no longer says what would happen.
  const stale = signed && (unsaid || (trust && people.some((p) => doc.estate.wills[p.id]?.document !== "trust")));

  return (
    <div className="stack">
      <h1 className="sr-only">Overview</h1>
      <div className="es-home">
        <section className="sky es-home__plan" aria-labelledby="es-home-plan">
          <Scene />
          {!over && died.length === 0 && <p className="sky__kind">Your estate plan{s.two ? `, ${listed(s.people.map((p) => p.name))}` : ""}</p>}
          <h2 className="sky__title" id="es-home-plan">
            {title}
          </h2>
          <p className="es-home__says">{says}</p>
          {to && <p>{to}</p>}
        </section>
        <section className="sec es-home__next" aria-labelledby="es-home-next">
          <h2 className="sec__title" id="es-home-next">
            Next up
          </h2>
          {next ? <NextStep {...next} /> : <p>Nothing needs you now. Look again after a birth, a death, a marriage, a divorce, a move or a new account.</p>}
        </section>
      </div>
      {!over && died.length === 0 && (
        <section className="sec" aria-labelledby="es-home-today">
          <h2 className="sec__title" id="es-home-today">
            As things are today
          </h2>
          {things.length === 0 ? (
            <p>
              List what you own to see who would get it.{" "}
              <a className="link" href="#/things">
                Add what you own
              </a>
            </p>
          ) : stale ? (
            <p>
              The wills, trusts and forms you entered are from before you signed, so we can't say yet who would get what.{" "}
              <a className="link" href="#/things/wills">
                Bring them up to date
              </a>
            </p>
          ) : (
            <>
              <dl className="es-home__cases">
                {cases.map((c) => (
                  <div key={c.at}>
                    <dt>{c.who}</dt>
                    <dd>{goes(c.dead)}</dd>
                  </div>
                ))}
              </dl>
              <p>
                {unsaid && "You haven't told us everything that's signed today. "}
                <a className="link" href="#/what-if">
                  See the details
                </a>
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
