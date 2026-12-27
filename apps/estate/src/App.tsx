import { toSettle } from "@kumiren/engine/estate";
import { countOf } from "@kumiren/engine/todo";
import { answered, startAsks } from "@kumiren/engine/estateAfter";
import { trialsFor } from "@kumiren/engine/estateHandbook";
import { stepsFor } from "@kumiren/engine/estateSteps";
import { count, estimate } from "@kumiren/engine/format";
import { Appearance } from "@kumiren/ui/Appearance";
import { createSaver, type SaveReport } from "@kumiren/ui/saver";
import { UndoToast, type Undoable } from "@kumiren/ui/UndoToast";
import { Wizard, type WizardStep } from "@kumiren/ui/Wizard";
import { ChevronDown, Lock, Settings as Gear } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Advice } from "./Advice";
import { After } from "./After";
import { Details } from "./Details";
import { GoesIn } from "./GoesIn";
import { Handbook } from "./Handbook";
import { Matters, MattersFields } from "./Matters";
import { Letter } from "./Letter";
import { listed, things as thingsIn, type PageProps, type Update } from "./model";
import { GROUPS, named, PAGES, type Page, type PageId } from "./pages";
import { Relatives, You } from "./People";
import { Overview } from "./Overview";
import { finished, Papers } from "./Papers";
import { Real } from "./Real";
import { Runs } from "./Runs";
import { changedElsewhere, keepDraft, missing, open, put, saveOver, type Doc, type Opened } from "./store";
import { Terms } from "./Terms";
import { Things, Wills } from "./Things";
import { ToDoPage, todosFor } from "./ToDoPage";
import { TryLife } from "./TryLife";
import { viewOf, type PlanProps } from "./view";
import { WhatIf } from "./WhatIf";
import { Works } from "./Works";

const STEPS = ["you", "people", "things", "matters"] as const;

const route = () => {
  const [page, ...path] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  return { page: page ?? null, at: path[0] ?? null, sub: path[1] ?? null };
};

function Setup({ props, step, found, onDone, onLater }: { props: PlanProps; step: string | null; found: boolean; onDone: () => void; onLater: () => void }) {
  const { doc, today, things } = props;
  const current = Math.max(0, STEPS.indexOf(step as (typeof STEPS)[number]));
  const why = missing(doc.household, today.getFullYear());
  const [reached, setReached] = useState(() => (doc.estate.setupDone || (found && !why) ? STEPS.length - 1 : current));
  const go = (i: number) => {
    setReached((r) => Math.max(r, i));
    location.hash = `#/setup/${STEPS[i]}`;
  };
  // An address further on than what is filled in: the first step is where to start.
  useEffect(() => {
    if (why && current > 0) location.replace("#/setup/you");
  }, [why, current]);
  const names = listed(doc.household.people.map((p) => p.name.trim()).filter(Boolean));
  const relatives = doc.estate.relatives.length;
  const steps: WizardStep[] = [
    { id: "you", title: "You", summary: names },
    { id: "people", title: "People in your life", summary: relatives ? `${count(relatives)} listed` : "Nobody yet" },
    { id: "things", title: "What you own", summary: things.length ? `${count(things.length)} listed` : "Nothing yet" },
    { id: "matters", title: "What matters" },
  ];
  const view = [
    {
      heading: "Who is this for?",
      lead: props.planned.size > 0 ? "These come from your freedom plan. Check them, and add what's missing." : "Start with whose estate this is. Rough answers are fine, and everything can be changed later.",
      body: <You {...props} />,
      next: "Next: People in your life",
    },
    { heading: "Who matters to you?", lead: "Anyone you'd want to leave something to: children first, then anyone else, and any charity. A birth year tells you who is under 18.", body: <Relatives {...props} />, next: "Next: What you own" },
    { heading: "What do you own?", lead: `Accounts, home, other property and life insurance, at roughly what they're worth today.${props.planned.size > 0 ? " What your freedom plan buys later isn't here until you own it." : ""}`, body: <Things {...props} show="facts" />, next: "Next: What matters" },
    { heading: "What is this plan for?", lead: "The advice comes from these answers. You can change any of them later.", body: <div className="es-blocks"><MattersFields {...props} /></div>, next: "Next: Our advice" },
  ][current];
  return (
    <Wizard
      title="Set up your estate"
      intro="Four steps, about 20 minutes, then our advice. Each saves as you go."
      steps={steps}
      current={current}
      reached={reached}
      onStep={go}
      // Who it is for comes first: without that there is nothing to come back to.
      onExit={why ? undefined : onLater}
      exitLabel="Finish later"
      heading={view.heading}
      lead={view.lead}
      next={{ label: view.next, onClick: () => (current === STEPS.length - 1 ? onDone() : go(current + 1)), disabled: current === 0 && why !== null, reason: why ?? undefined }}
    >
      {view.body}
    </Wizard>
  );
}

function Settings({ files }: { files: string[] }) {
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!shown) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setShown(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [shown]);
  return (
    <div className="settings" ref={root}>
      <button type="button" className={`settings__button${shown ? " is-open" : ""}`} aria-expanded={shown} aria-label="Settings" onClick={() => setShown((s) => !s)}>
        <Gear size={18} strokeWidth={1.9} aria-hidden /> <span className="settings__label">Settings</span>
      </button>
      {shown && (
        <div className="settings__panel" role="dialog" aria-label="Settings">
          <p className="settings__title">Settings</p>
          <Appearance />
          <p className="es-note">
            Saved as <code>{files[0]}</code> and <code>{files[1]}</code> in the Kumiren folder, on this computer. Your freedom plan uses the first one too. Estate reads that plan to work out what a death would do to it, and never changes it. A copy of each is kept in the backups folder beside them every time the app starts.
          </p>
        </div>
      )}
    </div>
  );
}

type Save = { state: "waiting"; why: string } | SaveReport;

function Shell({ opened, today }: { opened: Opened; today: Date }) {
  const [doc, setDoc] = useState(opened.doc);
  const [at, setAt] = useState(route);
  const [save, setSave] = useState<Save | null>(null);
  const [offers, setOffers] = useState<(Undoable & { before: Doc })[]>([]);
  const latest = useRef(doc);
  const stale = useRef(false);
  const planned = useMemo(() => new Set(opened.planned), [opened]);
  const saver = useMemo(
    () =>
      createSaver<Doc>(
        async (body) => {
          try {
            await put(body);
          } catch (err) {
            stale.current = (err as { stale?: boolean }).stale === true;
            throw err;
          }
          keepDraft(null);
        },
        setSave,
      ),
    [],
  );

  const settle = useCallback(
    (next: Doc) => {
      latest.current = next;
      setDoc(next);
      keepDraft(next);
      const why = missing(next.household, today.getFullYear());
      if (why) setSave({ state: "waiting", why });
      else saver.save(next);
    },
    [saver, today],
  );
  const offer = useRef(0);
  const update: Update = useCallback(
    (change, options) => {
      const before = latest.current;
      setOffers((all) => (options?.undo ? [...all, { id: ++offer.current, text: options.undo, before }] : []));
      settle(change(before));
    },
    [settle],
  );
  // Typed earlier and never saved: saved now, or still waiting for what is missing.
  useEffect(() => {
    if (opened.unsaved) settle(latest.current);
  }, [opened, settle]);
  const undo = (id: number) => {
    const o = offers.find((x) => x.id === id);
    if (!o) return;
    setOffers((all) => all.slice(0, all.indexOf(o)));
    settle(o.before);
  };

  useEffect(() => {
    const onHash = () => {
      setAt(route());
      window.scrollTo(0, 0);
    };
    const onHide = () => void saver.flush();
    // The freedom app may have changed the same facts while this window was behind it.
    const onFocus = async () => {
      if (!saver.failed && localStorage.getItem("kumiren-estate-draft") === null && (await changedElsewhere())) location.reload();
    };
    addEventListener("hashchange", onHash);
    addEventListener("pagehide", onHide);
    addEventListener("focus", onFocus);
    return () => {
      removeEventListener("hashchange", onHash);
      removeEventListener("pagehide", onHide);
      removeEventListener("focus", onFocus);
    };
  }, [saver]);

  const fresh = !doc.estate.setupDone;
  const page = at.page === null ? (fresh ? "setup" : "overview") : at.page;
  useEffect(() => {
    if (at.page === null && !fresh) location.replace(`#/${page}`);
  }, [at.page, fresh, page]);
  const known = page === "setup" || PAGES.some((p) => p.id === page);
  const label = page === "setup" ? "Set up" : (PAGES.find((p) => p.id === page)?.label ?? "Not found");
  useEffect(() => {
    document.title = `${label} · Kumiren Estate`;
  }, [label]);
  const unready = missing(doc.household, today.getFullYear()) !== null;
  useEffect(() => {
    if (unready && page !== "setup" && page !== "people") location.replace("#/setup/you");
  }, [unready, page]);

  const things = useMemo(() => thingsIn(doc, today), [doc, today]);
  const view = useMemo(() => viewOf(doc, today, opened.freedom), [doc, today, opened]);
  const todos = useMemo(() => todosFor(doc, opened.freedom, today), [doc, opened, today]);
  const due = useMemo(() => countOf(todos.list, today), [todos, today]);
  const props: PlanProps = { doc, update, today, things, planned, view };
  const steps = view.blocked || !view.plan.design ? [] : stepsFor(view.s, doc.household, doc.estate, view.design).flatMap((g) => g.steps);
  // How it works asks for nothing, so moving on from it is going through it. Make it real is done when its list is.
  const gone = (id: PageId) => (id === "after" ? false : id === "handbook" ? steps.length > 0 && trialsFor(view.s, doc.estate, view.design, today).every((x) => x.state === "done") : id === "real" ? steps.length > 0 && steps.every((t) => t.state === "done") : id === "papers" ? view.papers !== null && finished(view.papers) && view.plan.agreed.includes(id) : id === "letter" ? view.plan.done.includes("letter") : id === "details" ? startAsks(view.s, doc.estate, view.design).every((g) => g.asks.every((a) => !a.first || answered(a, view.plan.start))) : view.plan.agreed.includes(id));
  const was = useRef(page);
  useEffect(() => {
    const left = was.current;
    was.current = page;
    if ((left === "plan" || left === "try") && left !== page && latest.current.estate.plan.design !== null && !latest.current.estate.plan.agreed.includes(left)) update((d) => ({ ...d, estate: { ...d.estate, plan: { ...d.estate.plan, agreed: [...d.estate.plan.agreed, left] } } }));
  }, [page, update]);
  // On a phone the tabs are one row that slides: the current one is brought into it.
  useEffect(() => {
    const bring = () => {
      for (const tab of document.querySelectorAll<HTMLElement>(".page-tabs [aria-current=page]")) {
        const row = tab.parentElement!;
        row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
      }
    };
    bring();
    // Turning the phone moves the row.
    addEventListener("resize", bring);
    return () => removeEventListener("resize", bring);
  }, [page, at.at, fresh]);
  // Until there is advice nothing says it will be wills alone.
  const trust = view.trust || (view.blocked !== null && view.plan.design === null);
  const group = GROUPS.find((g) => g.pages.some((p) => p.id === page));
  const open = useMemo(() => (fresh || Object.keys(doc.estate.plan.died).length > 0 ? 0 : toSettle(things, doc.household, doc.estate, today.getFullYear()).length), [fresh, things, doc, today]);

  return (
    <div className="app es-app">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        Skip to content
      </a>
      <aside className="sidebar">
        <a className="brand" href="#/">
          <span className="brand__mark" aria-hidden>
            <svg viewBox="0 0 32 32" width="34" height="34">
              <circle className="brand__track" cx="16" cy="16" r="9.6" />
              <circle className="brand__ring" cx="16" cy="16" r="9.6" strokeDasharray="45.05 60.32" transform="rotate(-90 16 16)" />
              <path d="M10.6 20.2 14.6 13.6l2.1 3.1 1.6-2.1 3.3 5.6Z" fill="currentColor" />
              <circle className="brand__sun" cx="6.57" cy="14.2" r="3" />
            </svg>
          </span>
          Kumiren Estate
        </a>
        {!fresh && (
          <a className="es-top-todo" href="#/todo" aria-current={page === "todo" ? "page" : undefined} aria-label={due.late ? `To do, ${due.late} late` : "To do"}>
            To do
            {due.late > 0 && (
              <span className="nav__count" aria-hidden>
                {due.late}
              </span>
            )}
          </a>
        )}
        {!fresh && (
          <nav aria-label="Sections" className="nav-groups">
            <ul className="nav es-nav">
              {GROUPS.map((g) => {
                const here = g === group;
                // Once nothing in a group is left, it says so once, on its own line. A guide for later is never done.
                const allDone = g.label !== "" && g.pages.every((p) => p.id === "after" || gone(p.id));
                const countOf = (id: PageId) => (id === "what-if" ? open : id === "todo" ? due.late : 0);
                const link = (p: Page) => {
                  const count = countOf(p.id);
                  return (
                    <a href={`#/${p.id}`} aria-current={page === p.id ? "page" : undefined} aria-label={count ? `${named(p, trust)}, ${count} ${p.id === "todo" ? "late" : "to settle"}` : undefined}>
                      <span className="nav__icon">
                        {p.icon && <p.icon size={19} strokeWidth={1.9} aria-hidden />}
                        {count > 0 && (
                          <span className="nav__count" aria-hidden>
                            {count}
                          </span>
                        )}
                        {gone(p.id) && !allDone && <span className="es-agreed">Done</span>}
                      </span>
                      <span className="nav__label">{named(p, trust)}</span>
                    </a>
                  );
                };
                if (!g.label) return g.pages.map((p, i) => <li key={p.id} data-lead={i === 0} data-current={here}>{link(p)}</li>);
                // Closed, a group says how much waits inside it.
                const count = here ? 0 : g.pages.reduce((n, p) => n + countOf(p.id), 0);
                return (
                  <li key={g.short} data-lead data-current={here}>
                    <a className="es-nav__group" href={`#/${g.pages[0].id}`} aria-expanded={here} aria-label={count ? `${g.label}, ${count} to settle` : g.label}>
                      <span className="nav__icon">
                        <g.icon size={19} strokeWidth={1.9} aria-hidden />
                        {count > 0 && (
                          <span className="nav__count" aria-hidden>
                            {count}
                          </span>
                        )}
                        {allDone && <span className="es-agreed">Done</span>}
                      </span>
                      <span className="nav__label">{g.label}</span>
                      <ChevronDown className="es-nav__fold" size={16} strokeWidth={1.9} aria-hidden />
                      <span className="es-short">{g.short}</span>
                    </a>
                    {here && <ul className="es-nav__pages">{g.pages.map((p) => <li key={p.id}>{link(p)}</li>)}</ul>}
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
        <div className="sidebar__foot es-foot">
          <b>
            <Lock size={13} strokeWidth={2.2} aria-hidden /> Private by design
          </b>
          <span className={`status status--${save === null ? "saved" : save.state === "waiting" ? "saving" : save.state}`} role="status">
            <i className="status__dot" aria-hidden />
            {save === null ? (opened.found ? "Saved" : "Nothing to save yet") : save.state === "error" ? "Not saved" : save.state === "saving" ? "Saving…" : save.state === "waiting" ? "Not saved yet" : "Saved"}
          </span>
        </div>
        <Settings files={opened.files} />
      </aside>
      <div className="workspace">
        <main className="main" id="main" tabIndex={-1}>
          {group && group.pages.length > 1 && !fresh && (
            <nav className="page-tabs es-phone-tabs no-print" aria-label={group.label}>
              {group.pages.map((p) => (
                <a key={p.id} className="page-tab" href={`#/${p.id}`} aria-current={page === p.id ? "page" : undefined}>
                  {named(p, trust)}
                </a>
              ))}
            </nav>
          )}
          {page === "overview" && !unready && <Overview {...props} went={gone} left={due.near} />}
          {page === "todo" && !unready && <ToDoPage {...props} todos={todos} port={opened.port} at={at.at} plan={opened.freedom !== null} />}
          {page === "matters" && !unready && <Matters {...props} />}
          {page === "advice" && !unready && <Advice {...props} />}
          {page === "plan" && !unready && <Works {...props} at={at.at} />}
          {page === "in" && !unready && <GoesIn {...props} />}
          {page === "who" && !unready && <Runs {...props} />}
          {page === "terms" && !unready && <Terms {...props} at={at.at} />}
          {page === "try" && !unready && <TryLife {...props} />}
          {page === "letter" && !unready && <Letter {...props} />}
          {page === "details" && !unready && <Details {...props} at={at.at} />}
          {page === "after" && !unready && <After {...props} at={at.at} />}
          {page === "handbook" && !unready && <Handbook {...props} at={at.at} sub={at.sub} />}
          {page === "papers" && !unready && <Papers {...props} at={at.at} />}
          {page === "real" && !unready && <Real {...props} at={at.at} sub={at.sub} />}
          {page === "setup" && (
            <Setup
              props={props}
              step={at.at}
              found={opened.found}
              // Every step has a page of its own, so leaving early lands on the first page still to answer.
              onLater={() => {
                update((d) => ({ ...d, estate: { ...d.estate, setupDone: true } }));
                location.hash = doc.estate.relatives.length === 0 ? "#/people" : things.length === 0 ? "#/things" : "#/matters";
              }}
              onDone={() => {
                update((d) => ({ ...d, estate: { ...d.estate, setupDone: true, plan: { ...d.estate.plan, agreed: [...new Set([...d.estate.plan.agreed, "matters"])] } } }));
                location.hash = "#/advice";
              }}
            />
          )}
          {page === "what-if" && !unready && <WhatIf {...props} at={at.at} />}
          {page === "people" && (
            <div className="stack">
              <header className="page-head">
                <h1>People</h1>
                <p>Whose estate this is, and everyone it could go to.</p>
              </header>
              <section className="sec" aria-label={doc.household.people.length > 1 ? "The two of you" : "You"}>
                <h2 className="sec__title">{doc.household.people.length > 1 ? "The two of you" : "You"}</h2>
                <You {...props} />
              </section>
              <section className="sec" aria-label="People in your life">
                <h2 className="sec__title">People in your life</h2>
                <Relatives {...props} open={at.at ?? undefined} />
              </section>
            </div>
          )}
          {page === "things" && !unready && <ThingsPage {...props} at={at.at} />}
          {!known && (
            <section className="sec es-start">
              <h1 className="sec__title">That page isn't here</h1>
              <a className="btn" href="#/">
                {fresh ? "Go to set up" : "Go to Overview"}
              </a>
            </section>
          )}
        </main>
        <footer className="foot">
          <p>Planning help, not legal advice. Nothing you type leaves this computer.</p>
        </footer>
      </div>
      <div className="toasts">
        {save?.state === "error" && (
          <div className="toast toast--error" role="alert">
            <div className="toast__body">
              <b>Not saved</b>
              <span>
                {stale.current ? "This was changed somewhere else since the page opened: in another window, or in your freedom plan. Save what's on this page over it, or reload to see the other version." : `${save.message} What you typed is kept in this browser.`}
              </span>
            </div>
            {stale.current ? (
              <span className="es-stale">
                <button type="button" className="toast__action" onClick={() => void saveOver().then(() => saver.flush())}>
                  Save this page
                </button>
                <button type="button" className="toast__action" onClick={() => { keepDraft(null); location.reload(); }}>
                  Reload
                </button>
              </span>
            ) : (
              <button type="button" className="toast__action" onClick={() => void saver.flush()}>
                Try again
              </button>
            )}
          </div>
        )}
        <UndoToast offers={offers} onUndo={undo} onDismiss={(id) => setOffers((all) => all.filter((o) => o.id !== id))} />
      </div>
    </div>
  );
}

function ThingsPage(props: PageProps & { at: string | null }) {
  const { at, doc } = props;
  const wills = useRef<HTMLElement>(null);
  useEffect(() => {
    if (at === "wills") wills.current?.scrollIntoView({ block: "start" });
  }, [at]);
  return (
    <div className="stack">
      <header className="page-head">
        <h1>What you own</h1>
        <p>What each thing is worth today, and where it goes as things are signed now.</p>
      </header>
      <section className="sec" aria-label="Accounts, property and life insurance">
        <div className="es-place__head">
          <h2 className="sec__title">Accounts, property and life insurance</h2>
          {props.things.length > 1 && <span className="num">{estimate(props.things.reduce((a, t) => a + t.value, 0))}</span>}
        </div>
        <Things {...props} show="both" open={at && at !== "wills" ? at : undefined} />
      </section>
      <section className="sec" ref={wills} aria-label="What you've signed">
        <h2 className="sec__title">{doc.household.people.length > 1 ? "Your wills and trusts" : "Your will or trust"}</h2>
        <Wills {...props} />
      </section>
    </div>
  );
}

export function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date());
  useEffect(() => {
    open().then(setOpened, (err: Error) => setError(err.message));
  }, []);
  if (error)
    return (
      <div className="boot" role="alert">
        <div className="boot__error">
          <h1>Your estate couldn't be opened</h1>
          <p>{error}</p>
          <button type="button" className="btn" onClick={() => location.reload()}>
            Reload the page
          </button>
        </div>
      </div>
    );
  if (!opened) return <div className="boot">Opening…</div>;
  return <Shell opened={opened} today={today} />;
}
