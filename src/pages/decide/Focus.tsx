import { ArrowRight, ChevronLeft } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GOALS_ID } from "../../decisions";
import type { AgendaItem } from "../../decide/agenda";
import { blocking, checkFigures } from "../../figures";
import type { Parking } from "../../decide/parking";
import type { Advisor } from "../../engine";
import { ADVISORS } from "../../guidance";
import { youAll } from "../../people";
import { VERDICT_LABEL } from "../../decide/review";
import { points } from "../../format";
import { checkinItems } from "./checkin/items";
import { DecisionPane } from "./DecisionPane";
import { FiguresPane } from "./FiguresPane";
import { GoalsPane } from "./GoalsPane";
import { TaxSettings, TaxYears } from "./Figures";
import { Questions } from "./Questions";
import { RestsOn } from "./RestsOn";
import { AdvisorChip } from "./shared";
import { Behind, BehindPart, Suggestion } from "./ItemParts";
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
  const box = useRef<HTMLDetailsElement>(null);
  // Escape or a click elsewhere closes it, as an info popover does: with Escape, focus stays on the summary.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const close = (e: Event) => {
      if (!el.open) return;
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        el.querySelector("summary")?.focus();
      } else if (e.target instanceof Node && el.contains(e.target)) return;
      el.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, [shut]);
  const pros = [...PROS].sort((a, b) => Number(b.who === item.advisor) - Number(a.who === item.advisor));
  return (
    <details className="gd-ask" key={shut} ref={box}>
      <summary className="btn btn--quiet">Ask a pro</summary>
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
  /** What Done moves on to: a check-in step names it on its button. */
  next: AgendaItem | null;
  /** Why this item is in front of you, when you got here by moving on from another. */
  lead: string | null;
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
  hrefOf: (id: string) => string;
  /** Set it down and move on to the next: the item was decided, put off, handed on, handled or finished. */
  onMove: (how: "decided" | "later" | "asked" | "handled" | "done", asked?: Advisor, chose?: string) => void;
  onExplore: (change: (plan: PageProps["plan"]) => PageProps["plan"]) => void;
  /** Open What matters to us, where the bars are set. */
  onMatters: () => void;
  /** The what-if being tried, offered on the freedom date. */
  scenario: PageProps["plan"] | null;
  /** Its date and saving were decided. */
  onDraftUsed: () => void;
  /** A decision recorded here was taken back: it no longer counts as done. */
  onUndone: (item: AgendaItem) => void;
  onRedone: (item: AgendaItem) => void;
}

/** One item of the agenda in front of you, whatever it is, with the ways to set it down and move on. */
export function Focus({ page, parking, item, next, lead, checked, onToggle, hrefOf, onMove, onExplore, onMatters, scenario, onDraftUsed, onUndone, onRedone }: Props) {
  const { plan, result, update, today, advisor } = page;
  const material = useMemo(() => (advisor ? new Map(advisor.material) : null), [advisor]);
  const Checkin = useMemo(() => (item.checkin ? checkinItems(plan, today).find((c) => c.id === item.id)?.Pane : undefined), [item.checkin, item.id, plan, today]);
  const reminderChecks = useMemo(() => (item.rec?.needs ? blocking(checkFigures(plan, today), item.rec.needs) : []), [item.rec, plan, today]);
  const section = useRef<HTMLElement>(null);
  // Arriving by moving on (not by opening from the agenda) puts focus on the new item's heading.
  useEffect(() => {
    if (!lead) return;
    const heading = section.current?.querySelector<HTMLElement>(".gd-head h2, .gd-decision h2, .ci-pane__title");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [item.id, lead]);
  const settled = item.group === "decided";
  const parked = item.state === "later" || item.state === "asked";

  // How to set it down and move on, which stays within reach at the foot of the item.
  const actions = (
    <>
      <div className="gd-dock__set">
        {item.kind === "reminder" && !settled && (
          <button type="button" className="btn" onClick={() => onMove("handled")}>
            {item.rec?.done ?? "We've dealt with this"}
          </button>
        )}
        {item.kind === "reminder" && settled && (
          <button type="button" className="btn btn--line" onClick={() => parking.clear(item.id)}>
            Open it again
          </button>
        )}
        {!settled && !parked && (
          <button type="button" className="btn btn--quiet" onClick={() => onMove("later")}>
            Not now
          </button>
        )}
        {!settled && item.kind === "reminder" && item.advisor !== "you" && !item.asked && (
          <button type="button" className="btn btn--quiet" onClick={() => onMove("asked", item.advisor)}>
            We'll ask {PROS.find((p) => p.who === item.advisor)?.short ?? "a pro"}
          </button>
        )}
        {!settled && item.kind !== "figure" && !(item.kind === "reminder" && item.advisor !== "you") && <AskMenu item={item} onAsk={(who) => onMove("asked", who)} />}
      </div>
    </>
  );

  let pane: ReactNode;
  let docked = false;
  if (item.checkin) {
    pane = Checkin ? <Checkin plan={plan} update={update} today={today} nextTitle={next?.title} onDone={() => onMove("done")} /> : null;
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
        onMatters={onMatters}
        scenario={scenario}
        onDraftUsed={onDraftUsed}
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
              <span>{item.advisor === "you" ? `For ${youAll(plan.people)}` : `${ADVISORS[item.advisor].title}'s view`}</span>
              {item.state === "decided" ? <span className="tag">Handled</span> : <span className={`tag tag--${item.urgency}`}>{VERDICT_LABEL[item.urgency]}</span>}
            </p>
          </div>
        </header>
        <p className="gd-finding">{item.rec?.finding ?? item.why}</p>
        {item.rec?.matters && <p className="gd-matters">{item.rec.matters}</p>}
        {item.rec?.action && (
          <Suggestion
            sure={item.rec.rule ? { kind: "rule", label: "Rule of thumb", text: "It isn't priced on your plan: it says what to look at, not what to choose." } : null}
            rests={<RestsOn checks={reminderChecks} plan={plan} update={update} today={today} hrefOf={hrefOf} />}
            action={
              item.lever?.lever.apply && (
                <button type="button" className="btn btn--line btn--sm gd-suggest__try" onClick={() => onExplore(item.lever!.lever.apply)}>
                  Try it in Explore: {item.lever.lever.label}
                  {Math.abs(item.lever.dFunded) >= 0.5 && <span className="gd-action__fx">{points(item.lever.dFunded)} funded</span>}
                </button>
              )
            }
          >
            <b>Suggested:</b> {item.rec.action}
          </Suggestion>
        )}
        <Behind title={item.rec?.action ? "Behind this suggestion" : "Behind this"} open={item.state === "asked"}>
          {item.rec?.rule && (
            <BehindPart title="Why it came up">
              <p className="note">{item.rec.rule}</p>
            </BehindPart>
          )}
          {item.rec?.unseen && (
            <BehindPart title="What this can't see">
              <p className="note">{item.rec.unseen}</p>
            </BehindPart>
          )}
          <Questions item={item} checked={checked} onToggle={onToggle} people={plan.people} />
        </Behind>
      </article>
    );
  }

  return (
    <section className="gd-focus sec" aria-label={item.title} ref={section}>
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
    </section>
  );
}
