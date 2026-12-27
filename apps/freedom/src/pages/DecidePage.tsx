import { ChevronLeft, Printer } from "lucide-react";
import type { ReactNode } from "react";
import { decideAt } from "../routes";
import { AssistantPage } from "./decide/AssistantPage";
import { Explore } from "./decide/Explore";
import { QuestionsPage } from "./decide/QuestionsPage";
import { standingActions } from "../decisions";
import { StepsPage } from "./decide/StepsPage";
import { Session } from "./decide/Session";
import type { ExploreProps } from "./types";

/** A place outside the session, with the way back to where you were. */
function Place({ title, lead, back, print, children }: { title: string; lead: string; back: { href: string; label: string }; /** A page meant for paper. */ print?: boolean; children: ReactNode }) {
  return (
    <div className="stack dc-hub">
      <header className="page-head no-print">
        <a className="link gd-back" href={back.href}>
          <ChevronLeft size={15} aria-hidden /> {back.label}
        </a>
        <h1>{title}</h1>
        <p>{lead}</p>
        {print && (
          <button type="button" className="btn btn--line btn--sm dc-hub__print" onClick={() => window.print()}>
            <Printer size={14} aria-hidden /> Print
          </button>
        )}
      </header>
      {children}
    </div>
  );
}

/**
 * Everything about deciding is one session (`#/decide`, an item of it at `#/decide/<item>`), with two
 * places a click away that are not items of it: the sandbox, and the sheets to take to a meeting.
 */
export function DecidePage(props: ExploreProps) {
  const [place, from] = props.path;
  if (place === decideAt.assistant) {
    return (
      <Place title="From your assistant" lead="Changes your assistant suggests, priced by Kumiren. Nothing changes until both of you agree." back={{ href: "#/decide", label: "Back to the session" }}>
        <AssistantPage {...props} />
      </Place>
    );
  }
  if (place === decideAt.explore) {
    const origin = from ? props.agenda.byId.get(from) : undefined;
    const fromAssistant = from === decideAt.assistant;
    return (
      <Place
        title="Explore freely"
        lead="Change anything and watch what it does. Nothing touches your plan until you make it the plan."
        back={
          origin
            ? { href: `#/decide/${decideAt.item(origin.id)}`, label: `Back to: ${origin.title}` }
            : fromAssistant
              ? { href: `#/decide/${decideAt.assistant}`, label: "Back to your assistant's suggestions" }
              : { href: "#/decide", label: "Back to the session" }
        }
      >
        <Explore {...props} />
      </Place>
    );
  }
  if (place === decideAt.questions) {
    return (
      <Place title="Questions to ask" lead="Everything to bring to whoever can help, by subject. Tick them off as you get answers and note what they said." back={{ href: "#/decide", label: "Back to the session" }}>
        <QuestionsPage agenda={props.agenda} household={props.plan.people} />
      </Place>
    );
  }
  if (place === decideAt.todo) {
    return (
      <Place title="Steps from your decisions" print={standingActions(props.plan).length > 0} lead="Deciding changes the plan. These steps make it real." back={{ href: "#/decide", label: "Back to the session" }}>
        <StepsPage {...props} open={from ?? null} />
      </Place>
    );
  }
  return <Session {...props} />;
}
