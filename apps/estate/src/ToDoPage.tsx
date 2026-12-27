import { joinPlan, type Raw } from "@kumiren/engine/household";
import { normalizePlan, type Plan } from "@kumiren/engine/plan";
import { setRound, todosOf, type Todos } from "@kumiren/engine/todo";
import { ToDo } from "@kumiren/ui/ToDo";
import type { Doc } from "./store";
import type { PlanProps } from "./view";

/** The freedom plan as it stands with the household's facts on this page; null when there is none. */
const freedomPlan = (doc: Doc, freedom: Raw | null): Plan | null => (freedom === null ? null : normalizePlan(joinPlan(doc.household as unknown as Raw, freedom)));

export const todosFor = (doc: Doc, freedom: Raw | null, today: Date): Todos => todosOf({ household: doc.household, freedom, plan: freedomPlan(doc, freedom), estate: doc.estate, today });

/** Everything to do from both plans, by when. */
export function ToDoPage({ doc, update, today, todos, port, at, plan }: PlanProps & { todos: Todos; port: number; at: string | null; plan: boolean }) {
  const calendar = at === "calendar";
  const { people } = doc.household;
  return (
    <div className="stack">
      <header className="page-head">
        <h1>To do</h1>
        <p>Everything from both of your plans, and what comes round every year.</p>
      </header>
      <ToDo
        todos={todos}
        people={people}
        here="estate"
        other={`${location.protocol}//${location.hostname}:${port}`}
        calendar={calendar}
        open={calendar ? null : at}
        today={today}
        onJob={(x, day) => update((d) => ({ ...d, household: { ...d.household, rounds: setRound(d.household.rounds, x.id, day) } }), { undo: day ? `Done: ${x.title}` : `Open again: ${x.title}` })}
        missing={plan ? undefined : <p className="note">Once you have a plan in <a className="link" href={`${location.protocol}//${location.hostname}:${port}`}>Kumiren Freedom</a>, its steps join this list.</p>}
      />
    </div>
  );
}
