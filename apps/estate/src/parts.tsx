import { heirWords, termOf } from "@kumiren/engine/estateAdvice";
import { DESIGN } from "@kumiren/engine/estateAdvice";
import { placeOf } from "@kumiren/engine/rules/placing";
import { estimate } from "@kumiren/engine/format";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { Scene } from "@kumiren/ui/Scene";
import { ChevronDown, CircleAlert, Printer } from "lucide-react";
import type { ReactNode } from "react";
import { listed } from "./model";
import { after, nameOf, type PageId } from "./pages";
import { agree, cap, type PlanProps } from "./view";

/** One line of a sheet: what is asked, what was said, and the fields it opens on. Every line keeps its place. */
export function Entry({ id, label, said, has, first, open, title, next, quiet, onOpen, onClose, children }: { id: string; label: string; said: ReactNode; has: boolean; /** Matters most, so it asks for attention while it's empty. */ first: boolean; open: boolean; title: string; /** What comes after it; the button closes it when there is nothing. */ next?: { short: string; go: () => void }; /** Something inside is the better thing to press. */ quiet?: boolean; onOpen: () => void; onClose: () => void; children: ReactNode }) {
  return (
    <li className="es-entry" data-ask={id} data-empty={!has} data-first={first} data-open={open}>
      <button type="button" className="es-entry__head" aria-expanded={open} onClick={open ? onClose : onOpen}>
        <span className="es-entry__label">{label}</span>
        <span className="es-entry__said">
          {said}
          {!has && first && !open && <span className="es-entry__need no-print">Needed first</span>}
        </span>
        <span className="es-entry__do no-print">{has || open ? <ChevronDown size={18} aria-hidden /> : "Add"}</span>
      </button>
      {open && (
        <form
          className="es-entry__body no-print"
          aria-label={title}
          onSubmit={(e) => {
            e.preventDefault();
            (next?.go ?? onClose)();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
        >
          {children}
          <button type="submit" className={quiet ? "btn btn--line btn--sm" : "btn btn--sm"}>
            {next ? `Next: ${next.short}` : "Close"}
          </button>
        </form>
      )}
    </li>
  );
}

/** Something to be careful of: the mark is amber, the words are not. */
export const Warn = ({ children }: { children: ReactNode }) => (
  <span className="es-mark es-mark--check">
    <CircleAlert size={16} strokeWidth={2.2} aria-hidden />
    <span>{children}</span>
  </span>
);

/**
 * The last thing on every page they go through: its button names the page that comes next. `open` says what is left
 * here, and then going on doesn't count the page as gone through. `quiet` when the page has something better to press.
 */
export function NextPage({ from, open, quiet, children, ...props }: PlanProps & { from: PageId; open?: string; quiet?: boolean; children?: ReactNode }) {
  const to = after(from);
  return (
    <div className="es-foot-row es-foot-row--page no-print">
      <button type="button" className={quiet ? "btn btn--line" : "btn"} onClick={() => (open ? void (location.hash = `#/${to}`) : agree(props, from, `#/${to}`))}>
        Next: {nameOf(to, props.view.trust)}
      </button>
      {open && <span className="es-note">{open}</span>}
      {children}
    </div>
  );
}

/** A tab inside a page: a phone shows the short name, so every tab is in sight, and the full one is still read out. */
export const TabName = ({ label, short }: { label: string; short: string }) => (
  <>
    <span className="page-tab__full">{label}</span>
    <span className="page-tab__short" aria-hidden>
      {short}
    </span>
  </>
);

export const PrintIt = ({ label = "Print" }: { label?: string }) => (
  <button type="button" className="btn btn--line no-print" onClick={() => print()}>
    <Printer size={16} strokeWidth={2} aria-hidden /> {label}
  </button>
);

export interface Option<V extends string> {
  value: V;
  label: string;
  why: string;
  warn?: boolean;
  suggested?: boolean;
  /** What choosing it does, in figures. */
  effect?: string;
}

/** Choices side by side, each with what it means; the suggested one first and marked. */
export function Choices<V extends string>({ label, value, options, onPick }: { label: string; value: V | null; options: Option<V>[]; onPick: (v: V) => void }) {
  return (
    <RadioGroup label={label} className="es-choices">
      {[...options].sort((a, b) => Number(b.suggested ?? false) - Number(a.suggested ?? false)).map((o) => (
        <RadioCard key={o.value} className="es-choice" checked={o.value === value} onSelect={() => onPick(o.value)}>
          <span className="choice__top">
            <b>{o.label}</b>
            <span className="choice__dot" aria-hidden />
          </span>
          {o.suggested && <span className="es-tag">Suggested</span>}
          {o.warn ? <Warn>{o.why}</Warn> : <span>{o.why}</span>}
          {o.effect && <span className="es-choice__effect">{o.effect}</span>}
        </RadioCard>
      ))}
    </RadioGroup>
  );
}

/** Shown in place of a page that has nothing to stand on yet: what it will hold, what is missing, and the one way to fix it. */
export function NotYet({ title, holds, view, opening }: { title: string; holds: string; /** The page this app opens on: it gets the sky. */ opening?: boolean } & Pick<PlanProps, "view">) {
  const b = view.blocked!;
  return (
    <div className="stack">
      <Head title={title}>{holds}</Head>
      <section className={opening ? "sky sky--start" : "sec sec--start"} aria-labelledby="es-not-yet">
        {opening && <Scene />}
        <h2 className={opening ? "sky__title" : "sec__title"} id="es-not-yet">
          Nothing to show yet
        </h2>
        <p>{b.why}</p>
        <a className="btn" href={b.at}>
          {b.action}
        </a>
      </section>
    </div>
  );
}

/** `action` sits at the top right: Print, on every page meant for paper. */
export function Head({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <header className={`page-head${action ? " es-head" : ""}`}>
      <div>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </header>
  );
}

/** The plan in a few lines, beside whatever is being decided about it. */
export function SoFar({ view, doc }: PlanProps) {
  const { s, design, trust, terms, who, plan } = view;
  const term = (id: string) => { const t = terms.find((x) => x.id === id); return t ? termOf(t, doc.estate) : null; };
  const inside = s.things.filter((t) => placeOf(t, s, doc.estate).place === "in").reduce((a, t) => a + t.value, 0);
  // Filled only by what has been ticked as moved in.
  const moved = s.things.filter((t) => placeOf(t, s, doc.estate).place === "in" && plan.done.includes(`move-${t.key}`)).reduce((a, t) => a + t.value, 0);
  const helped = plan.terms.special === "same" ? [] : s.heirs.filter((h) => h.benefits).map((h) => h.name);
  const others = s.heirs.filter((h) => !helped.includes(h.name)).map((h) => h.name);
  const heirs = helped.length ? listed(others) : heirWords(s);
  const line = [who("first"), who("next")].filter((x): x is string => x !== null);
  const kept = term("keepFor");
  const rows: [string, string][] = trust
    ? [
        ["Kind", DESIGN[design].type],
        ...(moved > 0 ? [["Holds now", estimate(moved)] as [string, string]] : []),
        ...(inside - moved > 0 ? [["To move in, today", estimate(inside - moved)] as [string, string]] : []),
        ["Runs it", [s.two ? "You both" : "You", ...line].join(", then ")],
        ...(s.two ? [["First death", term("first")?.value === "income" ? "Whoever is left is looked after, and part of it is locked" : "Whoever is left gets everything"] as [string, string]] : []),
        ...(helped.length ? [[`For ${listed(helped)}`, "A special needs trust. It pays for things, never money to them"] as [string, string]] : []),
        ...(others.length === 0 ? [] : [[s.two ? "After you both" : "After you", design === "long" ? `A trust each for ${heirs}, paid ${term("pay")?.value === "none" ? "when they ask" : `${term("pay")?.label.toLowerCase()} a year`}` : `${cap(heirs)}: ${term("ages")?.label.toLowerCase()}`] as [string, string]]),
        ...(s.place && kept ? [[cap(s.place.called), kept.value === "0" ? "Kept, with no money set aside" : `Kept, with money for ${kept.label.toLowerCase()}`] as [string, string]] : []),
      ]
    : [
        ["Kind", DESIGN.will.type],
        ...(s.two ? [["First death", "The other gets everything, outright"] as [string, string]] : []),
        [s.two ? "After you both" : "After you", `${cap(heirs)}, outright`],
        ["In charge", line.length ? cap(line.join(", then ")) : "Not chosen yet"],
      ];
  return (
    <section className="sec" aria-label="Your plan so far">
      <h2 className="sec__title">Your plan so far</h2>
      <dl className="es-dl">
        {rows.map(([a, b]) => (
          <div key={a}>
            <dt>{a}</dt>
            <dd>{b}</dd>
          </div>
        ))}
      </dl>
      {plan.design !== null && view.advice && plan.design !== view.advice.design && (
        <p className="es-note">
          We suggested {DESIGN[view.advice.design].name.toLowerCase()}.{" "}
          <a className="link" href="#/advice">
            Compare again
          </a>
        </p>
      )}
    </section>
  );
}
