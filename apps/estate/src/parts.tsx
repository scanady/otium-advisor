import { heirWords, termOf } from "@kumiren/engine/estateAdvice";
import { DESIGN, placeOf } from "@kumiren/engine/estateAdvice";
import { estimate } from "@kumiren/engine/format";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import type { ReactNode } from "react";
import { listed } from "./model";
import { cap, type PlanProps } from "./view";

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
          {o.suggested && <span className="es-tag">Suggested</span>}
          <b>{o.label}</b>
          <span className={o.warn ? "es-warn" : undefined}>{o.why}</span>
          {o.effect && <span className="es-choice__effect">{o.effect}</span>}
        </RadioCard>
      ))}
    </RadioGroup>
  );
}

/** Shown in place of a page that has nothing to stand on yet: what is missing, and the one way to fix it. */
export function NotYet({ title, view }: { title: string } & Pick<PlanProps, "view">) {
  const b = view.blocked!;
  return (
    <section className="sec es-start">
      <h1 className="es-start__title">{title}</h1>
      <p>{b.why}</p>
      <a className="btn" href={b.at}>
        {b.action}
      </a>
    </section>
  );
}

export function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="page-head">
      <h1>{title}</h1>
      <p>{children}</p>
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
        ...(inside - moved > 0 ? [["To move in", estimate(inside - moved)] as [string, string]] : []),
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
