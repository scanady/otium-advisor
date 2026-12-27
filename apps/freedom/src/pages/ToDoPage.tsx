import { setRound } from "@kumiren/engine/todo";
import { ToDo } from "@kumiren/ui/ToDo";
import type { PageProps } from "./types";

/** Everything to do from both plans, by when. */
export function ToDoPage({ plan, update, today, todos, path }: PageProps) {
  const calendar = path[0] === "calendar";
  return (
    <div className="stack">
      <header className="page-head">
        <h1>To do</h1>
        <p>Everything from both of your plans, and what comes round every year.</p>
      </header>
      <ToDo
        todos={todos}
        people={plan.people}
        here="freedom"
        other={todos.estateUrl}
        calendar={calendar}
        open={calendar ? null : (path[0] ?? null)}
        today={today}
        onJob={(x, day) => update((p) => ({ ...p, rounds: setRound(p.rounds, x.id, day) }), { undo: day ? `Done: ${x.title}` : `Open again: ${x.title}` })}
        missing={todos.unread ? <p className="note">Your estate plan couldn't be read, so its steps aren't here. Reload the page to try again.</p> : todos.estate === null ? <p className="note">Once you choose a plan in <a className="link" href={todos.estateUrl}>Kumiren Estate</a>, its steps join this list.</p> : undefined}
      />
    </div>
  );
}
