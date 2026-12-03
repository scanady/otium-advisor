import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { GOALS_ID } from "../../decisions";
import type { AgendaItem } from "../../decide/agenda";
import { blocking, checkFigures } from "../../figures";
import type { Parking } from "../../decide/parking";
import type { Advisor } from "../../engine";
import { ADVISORS } from "../../guidance";
import { checkinItems } from "./checkin/items";
import { DecisionPane } from "./DecisionPane";
import { FiguresPane } from "./FiguresPane";
import { GoalsPane } from "./GoalsPane";
import { TaxSettings, TaxYears } from "./Figures";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { AdvisorChip } from "./shared";
import type { PageProps } from "../types";

/** The pros an item can be handed to, in the order they are offered. */
const PROS: { who: Advisor; short: string }[] = [
  { who: "planner", short: "a planner" },
  { who: "tax", short: "a tax advisor" },
  { who: "estate", short: "an estate attorney" },
  { who: "insurance", short: "an insurance broker" },
];

/** Marks an item for someone who can help: the one it is for first, then the others. */
function AskMenu({ item, onAsk }: { item: AgendaItem; onAsk: (who: Advisor) => void }) {
  const [shut, setShut] = useState(0);
  const pros = [...PROS].sort((a, b) => Number(b.who === item.advisor) - Number(a.who === item.advisor));
  return (
    <details className="gd-ask" key={shut}>
      <summary className="btn btn--line">Ask a pro</summary>
      <ul className="gd-ask__list">
        {pros.map((p) => (
          <li key={p.who}>
            <button
              type="button"
              onClick={() => {
                setShut((n) => n + 1);
                onAsk(p.who);
              }}
            >
              <AdvisorChip who={p.who} size={24} />
              <span>
                Ask {p.short}
                {p.who === item.advisor && <small>suggested for this</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface Props {
  page: PageProps;
  parking: Parking;
  item: AgendaItem;
  next: AgendaItem | null;
  /** Why this item is in front of you, when you got here by moving on from another. */
  lead: string | null;
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
  hrefOf: (id: string) => string;
  /** Set it down and move on to the next: the item was decided, put off, handed on, handled or finished. */
  onMove: (how: "decided" | "later" | "asked" | "handled" | "done", asked?: Advisor, chose?: string) => void;
  onExplore: (change: (plan: PageProps["plan"]) => PageProps["plan"]) => void;
  /** A decision recorded here was taken back: it no longer counts as done. */
  onUndone: (item: AgendaItem) => void;
  onRedone: (item: AgendaItem) => void;
}

/** One item of the agenda in front of you, whatever it is, with the ways to set it down and move on. */
export function Focus({ page, parking, item, next, lead, checked, onToggle, hrefOf, onMove, onExplore, onUndone, onRedone }: Props) {
  const { plan, result, update, today, advisor } = page;
  const material = useMemo(() => (advisor ? new Map(advisor.material) : null), [advisor]);
  const Checkin = useMemo(() => (item.checkin ? checkinItems(plan, today).find((c) => c.id === item.id)?.Pane : undefined), [item.checkin, item.id, plan, today]);
  const reminderChecks = useMemo(() => (item.rec?.needs ? blocking(checkFigures(plan, today), item.rec.needs) : []), [item.rec, plan, today]);
  const settled = item.group === "decided";
  const parked = item.state === "later" || item.state === "asked";

  // How to set it down and move on, which stays within reach at the foot of the item.
  const actions = (
    <>
      <div className="gd-dock__set">
        {item.kind === "reminder" && !settled && (
          <button type="button" className="btn btn--line" onClick={() => onMove("handled")}>
            Mark as handled
          </button>
        )}
        {item.kind === "reminder" && settled && (
          <button type="button" className="btn btn--line" onClick={() => parking.clear(item.id)}>
            Open it again
          </button>
        )}
        {!settled && !parked && (
          <button type="button" className="btn btn--line" onClick={() => onMove("later")}>
            Not now
          </button>
        )}
        {!settled && item.kind !== "figure" && <AskMenu item={item} onAsk={(who) => onMove("asked", who)} />}
      </div>
      {next && (
        <a className="btn btn--line gd-dock__next" href={hrefOf(next.id)} title={`Next: ${next.title}`}>
          <span>
            <span className="gd-dock__pre">Next: </span>
            <b>{next.title}</b>
          </span>
          <ChevronRight size={16} aria-hidden />
        </a>
      )}
    </>
  );

  let pane: ReactNode;
  let docked = false;
  if (item.checkin) {
    pane = Checkin ? <Checkin plan={plan} update={update} today={today} onDone={() => onMove("done")} /> : null;
  } else if (item.id === GOALS_ID && item.views) {
    docked = true;
    pane = <GoalsPane key={`goals:${item.views.length}`} item={item} plan={plan} update={update} hrefOf={hrefOf} today={today} checked={checked} onToggle={onToggle} onDecided={(chose) => onMove("decided", undefined, chose)} actions={actions} />;
  } else if (item.kind === "decision" && item.view) {
    docked = true;
    const key = item.view.decision.key;
    pane = (
      <DecisionPane
        key={`${key}:${item.view.status.record?.id ?? "new"}`}
        item={item}
        plan={plan}
        result={result}
        update={update}
        today={today}
        checked={checked}
        onToggle={onToggle}
        onUndone={() => onUndone(item)}
        onRedone={() => onRedone(item)}
        onDecided={(chose) => onMove("decided", undefined, chose)}
        onExplore={onExplore}
        hrefOf={hrefOf}
        extra={key === "home-state" ? <TaxSettings plan={plan} update={update} /> : key === "drawdown" ? <TaxYears plan={plan} today={today} /> : undefined}
        actions={actions}
      />
    );
  } else if (item.kind === "figure") {
    pane = <FiguresPane item={item} plan={plan} update={update} today={today} material={material} parking={parking} onDone={() => onMove("done")} />;
  } else {
    pane = (
      <article className="gd-reminder" aria-labelledby="gd-reminder-h">
        <header className="gd-head">
          <AdvisorChip who={item.advisor} />
          <div>
            <h2 id="gd-reminder-h">{item.title}</h2>
            <p className="gd-head__tags">
              <span>{item.advisor === "you" ? "For the two of you" : `${ADVISORS[item.advisor].title} can help`}</span>
              {item.state === "decided" && <span className="tag">Handled</span>}
            </p>
          </div>
        </header>
        <p className="comment gd-why">
          <b>Why now:</b> {item.why}
        </p>
        {item.rec?.rule && (
          <div className="gd-sure">
            <p>
              <span className="tag gd-sure__tag gd-sure__tag--level">Rule of thumb</span> {item.rec.rule} It isn't priced on your plan, so it says what to look at, not what to choose.
            </p>
          </div>
        )}
        {item.rec?.unseen && (
          <div className="gd-blind">
            <b>What this can't see</b>
            <ul>
              <li>{item.rec.unseen}</li>
            </ul>
          </div>
        )}
        <RestsOn checks={reminderChecks} plan={plan} update={update} today={today} hrefOf={hrefOf} />
        {item.lever?.lever.apply && (
          <p>
            <button type="button" className="btn btn--line btn--sm" onClick={() => onExplore(item.lever!.lever.apply)}>
              Try it in Explore: {item.lever.lever.label}
            </button>
          </p>
        )}
        <Questions item={item} checked={checked} onToggle={onToggle} />
      </article>
    );
  }

  return (
    <section className="gd-focus sec" aria-label={item.title}>
      <a className="gd-back no-print" href="#/decide">
        <ChevronLeft size={16} aria-hidden /> Agenda
      </a>

      <div className="gd-live" role="status" aria-live="polite">
        {lead && (
          <p className="gd-lead">
            <ArrowRight size={16} aria-hidden /> {lead}
          </p>
        )}
      </div>

      {parked && (
        <p className="gd-parked note">
          {item.state === "asked" && item.asked ? `Marked for your ${ADVISORS[item.asked].title.toLowerCase()}.` : "Set aside for later."}{" "}
          <button type="button" className="link" onClick={() => parking.clear(item.id)}>
            Put it back on the agenda
          </button>
        </p>
      )}

      {pane}

      {!docked && !item.checkin && <div className="gd-dock no-print"><div className="gd-dock__go">{actions}</div></div>}
      {item.checkin && next && (
        <div className="gd-dock no-print">
          <div className="gd-dock__go">
            <span />
            <a className="btn btn--line gd-dock__next" href={hrefOf(next.id)} title={`Next: ${next.title}`}>
              <span>
                <span className="gd-dock__pre">Next: </span>
            <b>{next.title}</b>
              </span>
              <ChevronRight size={16} aria-hidden />
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
