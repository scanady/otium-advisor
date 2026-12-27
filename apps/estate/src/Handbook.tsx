import { isoDay } from "@kumiren/engine/days";
import { guideIll, guideYearly, nextTrial, planFor, powersSigned, trialsFor, tried, trustAsks, type Handbook as Guide, type IllCase, type Trial } from "@kumiren/engine/estateHandbook";
import { roleOf } from "@kumiren/engine/estateAdvice";
import { isSigned } from "@kumiren/engine/estateSteps";
import { dateShort } from "@kumiren/engine/format";
import { Field } from "@kumiren/ui/fields";
import { Fold } from "@kumiren/ui/Fold";
import { StepHow, StepRow } from "@kumiren/ui/Step";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DetailsCard } from "./Details";
import { listed } from "./model";
import { Head, NotYet, PrintIt, TabName, Warn } from "./parts";
import { setPlan, type PlanProps } from "./view";

const day = (iso: string) => dateShort(new Date(`${iso}T12:00`));

/** One stretch of the guide open at a time on screen; all of it on paper. `children` is what comes before any step. */
function Stages({ guide, title, children, foot }: { guide: Guide; title: string; children?: ReactNode; foot: ReactNode }) {
  const [open, setOpen] = useState<string | null>(guide.stages[0].id);
  return (
    <section className="sec es-guide" aria-label={title}>
      <h2 className="es-guide__for">{title}</h2>
      {children}
      <ol className="es-stages">
        {guide.stages.map((g) => {
          const isOpen = open === g.id;
          return (
            <li key={g.id} className="es-stage" data-open={isOpen}>
              <h3>
                <button type="button" className="es-stage__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : g.id)}>
                  <span>{g.title}</span>
                  <ChevronDown className="no-print" size={18} aria-hidden />
                </button>
              </h3>
              <div className="es-stage__body">
                {g.note && <p className="es-note">{g.note}</p>}
                <ul className="es-rows">
                  {g.steps.map((t) => (
                    <li key={t.id} className="es-row es-todo">
                      <div>
                        <span>
                          <b>{t.text}</b>
                          <small>{t.why}</small>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="es-note es-after__by no-print">{foot}</p>
    </section>
  );
}

function Ill({ view, doc, which }: PlanProps & { which: IllCase }) {
  const { s, plan, design } = view;
  const guide = guideIll(s, doc.estate, design, which);
  const call = [plan.start.call?.what, plan.start.call?.phone].map((x) => x?.trim()).filter(Boolean).join(", ");
  const holds = (role: "ill" | "health") => { const r = view.roles.find((x) => x.role === role); return r ? roleOf(r, doc.estate) : null; };
  // Whoever is reading doesn't need their own number.
  const reading = which === "all" ? holds("ill") : null;
  const helpers = [holds("ill"), holds("health")].filter((id) => id !== null && id !== reading).map((id) => `job:${id}`);
  return (
    <div className="es-split es-after">
      <Stages guide={guide} title={`For ${guide.reader}`} foot={<>Print this for {which === "one" ? "each of you" : guide.reader}. Then <a className="link" href="#/handbook/try">try it out</a>, while there's time to fix what's missing.</>}>
        {call && (
          <p className="es-after__call no-print">
            Call first: <b>{call}</b>
          </p>
        )}
        {!powersSigned(doc.estate) && (
          <div className="es-callout">
            <p>
              <Warn>No power of attorney or health papers are signed yet. This says what happens without them.</Warn>
            </p>
            <a className="btn no-print" href={view.blocked ? view.blocked.at : "#/real/todo/powers"}>
              {view.blocked ? view.blocked.action : "See how to sign them"}
            </a>
          </div>
        )}
      </Stages>
      <div className="stack es-after__side">
        <section className="sec" aria-label="Who to call, and where things are">
          <h2 className="sec__title">Who to call, and where things are</h2>
          <DetailsCard view={view} doc={doc} also={powersSigned(doc.estate) ? ["powers", ...helpers] : helpers} />
        </section>
      </div>
    </div>
  );
}

function Year({ view, doc, guide }: PlanProps & { guide: Guide }) {
  const signed = isSigned(view.s, doc.estate, view.design);
  return (
    <div className="es-split es-after">
      <Stages guide={guide} title={`For ${guide.reader}, once the trust is theirs to run`} foot={<>Print this for {guide.reader}. Then <a className="link" href="#/handbook/try">try it out</a>, while you can still explain what you meant.</>}>
        {signed ? (
          <p className="es-note">
            This carries on from{" "}
            <a className="link" href="#/after/last">
              After a death
            </a>
            , which has what to do first.
          </p>
        ) : (
          <div className="es-callout">
            <p>
              <Warn>This trust isn't signed yet, so nobody can run it. What it asks for can still change.</Warn>
            </p>
            <a className="btn no-print" href="#/real/todo">
              See what's left to do
            </a>
          </div>
        )}
      </Stages>
      <div className="stack es-after__side">
        <section className="sec" aria-label="What the trust asks for">
          <h2 className="sec__title">What the trust asks for</h2>
          <div className="es-asks">
            {trustAsks(view.s, doc.estate, view.design).map((g) => (
              <div key={g.title}>
                <h3>{g.title}</h3>
                <ul className="es-bullets">
                  {g.says.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="es-note">From what {listed(view.s.people.map((p) => p.name))} chose on The terms.{signed && " The signed trust decides, not this list."}</p>
          </div>
        </section>
      </div>
    </div>
  );
}

function Standing({ trial }: { trial: Trial }) {
  if (trial.state === "fix") return <span className="tag tag--now">Something to fix</span>;
  if (trial.state === "again") return <span className="tag tag--now">Try again</span>;
  if (trial.state === "done") return <span className="tag tag--ok">Worked</span>;
  return null;
}

/** What to open to begin, and where to put things right, by address. */
const OPENS: Record<string, string> = { "#/details": "Open Important details to print", "#/after": "Open After a death", "#/real/plan": "Open the plan to print", "#/real/brief": "Open the brief to print", "#/in": "Open What goes in" };
const MENDS: Record<string, string> = { "#/details": "Add it to Important details", "#/terms": "Change it on The terms", "#/in": "Put it right on What goes in" };

/** How to do it, and what came of it: neither answer is easier to press than the other. */
function Attempt({ trial, props, onWorked, onWrong }: { trial: Trial; props: PlanProps; onWorked: () => void; onWrong: (fix: string) => void }) {
  const { view, update } = props;
  const [wrong, setWrong] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const asking = wrong !== null;
  useEffect(() => {
    if (asking) field.current?.querySelector("textarea")?.focus();
  }, [asking]);
  return (
    <>
      <ol className="step__how">
        {trial.how.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <p className="step__proof">
        <b>It worked if:</b> {trial.proof}
      </p>
      {trial.start && trial.state !== "fix" && (
        <div className="step__acts">
          <a className={trial.state === "done" ? "btn btn--line" : "btn"} href={trial.start}>
            {OPENS[trial.start]}
          </a>
        </div>
      )}
      {trial.state !== "done" && (
        <div className="step__fields">
          <Field label="When will you do this?">
            <input type="date" className="text-input" value={view.plan.trials[trial.id]?.by ?? ""} onChange={(e) => setPlan(update, { trials: planFor(view.plan.trials, trial.id, e.target.value || undefined) })} />
          </Field>
        </div>
      )}
      {wrong === null ? (
        <div className="es-try" role="group" aria-label="How did it go?">
          <b>How did it go?</b>
          <div className="step__acts">
            <button type="button" className="btn btn--line" onClick={onWorked}>
              It worked
            </button>
            <button type="button" className="btn btn--line" onClick={() => setWrong("")}>
              Something went wrong
            </button>
          </div>
        </div>
      ) : (
        <form
          className="step"
          onSubmit={(e) => {
            e.preventDefault();
            onWrong(wrong.trim());
          }}
        >
          <div ref={field}>
            <Field label="What has to be put right?">
              <textarea className="text-input es-papers" rows={2} value={wrong} onChange={(e) => setWrong(e.target.value)} />
            </Field>
          </div>
          <div className="step__acts">
            <button type="submit" className="btn btn--line">
              Keep it on the list
            </button>
            <button type="button" className="btn btn--quiet" onClick={() => setWrong(null)}>
              Never mind
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function Body({ trial, props, onWorked }: { trial: Trial; props: PlanProps; onWorked: () => void }) {
  const { view, update } = props;
  const today = isoDay(props.today);
  const keep = (fix?: string) => setPlan(update, { trials: tried(view.plan.trials, trial.id, today, fix) }, fix === undefined ? "Marked as worked" : "Marked as something to fix");
  const attempt = <Attempt key={`${trial.state}:${trial.on}:${trial.fix}`} trial={trial} props={props} onWorked={() => { keep(); onWorked(); }} onWrong={keep} />;
  if (trial.state === "wait")
    return (
      <>
        <p className="step__proof">{trial.why}</p>
        <StepHow how={trial.how} proof={trial.proof} />
        <p className="es-note">{trial.note}, you can try this.</p>
      </>
    );
  if (trial.state === "fix")
    return (
      <>
        <p>
          <Warn>{trial.fix ? `What went wrong on ${day(trial.on!)}: “${trial.fix}”` : `Something went wrong on ${day(trial.on!)}.`}</Warn>
        </p>
        {trial.mend && (
          <div className="step__acts">
            <a className="btn" href={trial.mend}>
              {MENDS[trial.mend]}
            </a>
          </div>
        )}
        <Fold small label="Try it again" note="Once it's put right">
          <div className="step">{attempt}</div>
        </Fold>
      </>
    );
  return (
    <>
      <p className="step__proof">{trial.why}</p>
      {attempt}
    </>
  );
}

function Try(props: PlanProps & { open: string | null }) {
  const { view, doc, today, open } = props;
  const all = trialsFor(view.s, doc.estate, view.design, today);
  const [at, setAt] = useState<string | null>(() => open ?? nextTrial(all)?.id ?? null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setAt(open);
    list.current?.querySelector(`[data-step="${CSS.escape(open)}"]`)?.scrollIntoView({ block: "center" });
  }, [open]);
  const count = (state: Trial["state"]) => all.filter((x) => x.state === state).length;
  const attempts = all.filter((x) => x.on !== null).length;
  const when = (x: Trial) => (x.state === "wait" ? x.note! : x.state === "done" ? `Again by ${day(x.due!)}` : view.plan.trials[x.id]?.by ? `Planned for ${day(view.plan.trials[x.id].by!)}` : x.on ? `Tried ${day(x.on)}` : undefined);
  const groups = [
    { kind: "run", title: "Practice runs", note: "About an hour each, except the bills." },
    { kind: "check", title: "Outside checks", note: "Someone outside the family looks at it." },
  ] as const;
  return (
    <section className="sec" aria-label="Try it out" ref={list}>
      <p>
        <b>{count("done") === all.length ? "Everything has been tried, and worked." : attempts === 0 ? "None of this has been tried yet." : `${attempts} of ${all.length} tried.`}</b>
        {count("fix") > 0 && ` ${count("fix")} ${count("fix") === 1 ? "thing" : "things"} to fix.`}
        {count("again") > 0 && ` ${count("again")} due again.`}
        {attempts < all.length && " One an evening is plenty. Finding a problem now is a good result."}
      </p>
      {groups.map((g) => (
        <div key={g.kind} className="es-todos">
          <h2 className="es-block__title">{g.title}</h2>
          <p className="es-note">{g.note}</p>
          <div className="items">
            {all.filter((x) => x.kind === g.kind).map((x) => (
              <StepRow key={x.id} id={x.id} text={x.text} tag={<Standing trial={x} />} when={when(x)} open={at === x.id} onToggle={() => setAt(at === x.id ? null : x.id)} paper={x.state !== "done" && <StepHow how={x.how} proof={x.proof} />}>
                <Body trial={x} props={props} onWorked={() => setAt(null)} />
              </StepRow>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** For whoever has to run things without them: what to do, and proof that it would work. */
export function Handbook(props: PlanProps & { at: string | null; sub: string | null }) {
  const { view, doc, at, sub } = props;
  const { s } = view;
  const holds = "What someone else does when you can't, and a way to find out now whether it would work.";
  const yearly = view.blocked ? null : guideYearly(s, doc.estate, view.design);
  const tabs = [
    ...(s.two ? [{ id: "one", label: "If one of you is ill", short: "One ill" }, { id: "all", label: "If neither of you can manage", short: "Neither can" }] : [{ id: "all", label: "If you can't manage", short: "Can't manage" }]),
    ...(yearly ? [{ id: "year", label: "Running the trust each year", short: "Each year" }] : []),
    { id: "try", label: "Try it out", short: "Try it" },
  ];
  const tab = tabs.find((t) => t.id === at)?.id ?? tabs[0].id;
  // What to try comes from the plan. What to do if someone is ill doesn't have to wait for one.
  if (view.blocked && tab === "try") return <NotYet title="Handbook" holds="Practice runs and outside checks, made from your plan, to find out whether it would work." view={view} />;
  return (
    <div className="stack">
      <div className="no-print">
        <Head title="Handbook" action={<PrintIt />}>{holds}</Head>
      </div>
      <nav className="page-tabs page-tabs--short no-print" aria-label="Handbook">
        {tabs.map((t) => (
          <a key={t.id} className="page-tab" href={`#/handbook/${t.id}`} aria-current={t.id === tab ? "page" : undefined}>
            <TabName {...t} />
          </a>
        ))}
      </nav>
      {(tab === "one" || tab === "all") && <Ill key={tab} {...props} which={tab} />}
      {tab === "year" && yearly && <Year {...props} guide={yearly} />}
      {tab === "try" && <Try {...props} open={sub} />}
    </div>
  );
}
