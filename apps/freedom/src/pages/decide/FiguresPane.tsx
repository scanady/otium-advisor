import { Check as CheckIcon } from "lucide-react";
import { useRef } from "react";
import { Segmented } from "@kumiren/ui/fields";
import type { AgendaItem } from "../../decide/agenda";
import type { Parking } from "../../decide/parking";
import { OPEN_WHERE, figureStatus, listFigures, type Check, type Figure } from "../../figures";
import { isoDay } from "@kumiren/engine/days";
import { money, pointsEither } from "@kumiren/engine/format";
import { setSavings } from "@kumiren/engine/accounts";
import { nameOf } from "@kumiren/engine/people";
import type { PersonIndex, Plan, SourceKind } from "@kumiren/engine/plan";
import type { PageProps } from "../types";
import { hrefTo } from "../../routes";

/** A figure as it would be said out loud, not as it is filed. */
export function plainLabel(fig: Figure): string {
  const clean = fig.label.replace(/,\s*as today$/i, "");
  switch (fig.kind) {
    case "savings":
      return fig.key === "savings" ? (fig.label.includes("groups") ? "Your savings, in three groups" : "Your savings total") : `Balance: ${fig.label}`;
    case "social-security":
      return `${fig.label} estimate`;
    case "asset":
      return `Worth today: ${clean}`;
    case "policy":
      return `Cover: ${clean}`;
    case "spending":
      return fig.unit === "year" ? `Yearly cost: ${clean}` : `Cost: ${clean}`;
    case "income":
      return `Income: ${clean}`;
    default:
      return fig.label;
  }
}

interface Props {
  item: AgendaItem;
  plan: Plan;
  update: PageProps["update"];
  today: Date;
  /** How many points of funding each figure moves at ±10%. */
  material: Map<string, number> | null;
  parking: Parking;
  /** Every row is confirmed or set aside. */
  onDone: () => void;
}

/**
 * Every figure the plan rests on that needs a look, as rows in one place: what it is, what it says,
 * why it matters, and one click to say it's right. The item is done when each is confirmed or set aside.
 */
export function FiguresPane({ item, plan, update, today, material, parking, onDone }: Props) {
  // Rows stay while the pane is open, so a confirmed one shows as checked rather than vanishing.
  const shown = useRef(new Map<string, Check>());
  for (const c of item.checks ?? []) shown.current.set(c.id, c);
  const checks = [...shown.current.values()];
  const figures = new Map(listFigures(plan).map((f) => [f.key, f]));
  const liveIds = new Set((item.checks ?? []).map((c) => c.id));

  const deferred = (c: Check) => c.id in parking.parked.later;
  const settled = (c: Check) => {
    const fig = c.figure ? figures.get(c.figure) : undefined;
    if (deferred(c)) return true;
    // A check raised because a figure looks wrong stays until that is answered, however recently the figure was typed.
    return fig && !c.verify && c.severity !== "fix" ? figureStatus(plan.sources[fig.key], today) === "checked" : !liveIds.has(c.id);
  };
  // After `c` is dealt with, is anything left?
  const finishIfLast = (c: Check) => {
    if (checks.every((x) => x.id === c.id || settled(x))) onDone();
  };
  const confirm = (fig: Figure, kind: SourceKind, asOf: string) => update((p) => ({ ...p, sources: { ...p.sources, [fig.key]: { kind, asOf } } }), { undo: `Checked ${fig.label}` });

  return (
    <article className="gd-figures" aria-labelledby="gd-figures-h">
      <header className="gd-head">
        <div>
          <h2 id="gd-figures-h">{item.title}</h2>
          <p className="gd-head__tags">
            <span>Check each against its statement; one click if it's right</span>
          </p>
        </div>
      </header>
      <p className="gd-finding">{item.why}</p>
      {checks.length === 0 ? (
        <p className="comment">Every figure is checked.</p>
      ) : (
        <ul className="gd-figrows">
          {checks.map((c) => {
            const fig = c.figure ? figures.get(c.figure) : undefined;
            const source = fig ? plan.sources[fig.key] : undefined;
            const status = fig ? figureStatus(source, today) : "unchecked";
            // An account that can't be joint: the answer is whose it is, never "it's right".
            const jointIn = c.id.startsWith("joint-") ? c.id.slice("joint-".length) : null;
            const isDeferred = deferred(c);
            const done = settled(c);
            const pts = fig ? material?.get(fig.key) : undefined;
            return (
              <li key={c.id} className={`gd-figrow${done ? " is-done" : ""}`}>
                <div className="gd-figrow__what">
                  <b>{fig && c.severity !== "fix" && !c.verify ? plainLabel(fig) : c.title}</b>
                  <span className="note">{fig && c.severity !== "fix" && !c.verify ? `Compare it with ${fig.statement}.` : c.detail}</span>
                  {fig && c.severity !== "fix" && fig.kind !== "tax" && pts !== undefined && <span className="note">{pts < 0.5 ? "Moves funding by less than a point" : `Moves funding by about ${pointsEither(pts)} if it's 10% off`}.</span>}
                </div>
                {fig && (
                  <span className="gd-figrow__value num">
                    {money(fig.value)}
                    {fig.unit === "year" && <small> a year</small>}
                  </span>
                )}
                <div className="gd-figrow__act">
                  {jointIn && !done && (
                    <span className="gd-figrow__btns">
                      {plan.people.map((p, i) => (
                        <button key={i} type="button" className="btn btn--line btn--sm" onClick={() => {
                          update((q) => setSavings(q, (x) => ({ ...x, accounts: x.accounts.map((a) => (a.id === jointIn ? { ...a, owner: i as PersonIndex } : a)) })), { undo: `Made it ${nameOf(p, i)}'s` });
                          finishIfLast(c);
                        }}>
                          It's {nameOf(p, i)}'s
                        </button>
                      ))}
                    </span>
                  )}
                  {fig && !done && !jointIn && (
                    <span className="gd-figrow__source">
                      <Segmented
                        size="sm"
                        label={`Where ${plainLabel(fig)} comes from`}
                        value={source?.kind ?? ("" as SourceKind)}
                        options={[{ value: "statement", label: "Statement" }, { value: "estimate", label: "Estimate" }]}
                        onChange={(k) => confirm(fig, k, source?.asOf ?? isoDay(today))}
                      />
                      <input
                        type="date"
                        className="text-input dc-fig__date"
                        aria-label={`Date of ${plainLabel(fig)}`}
                        value={source?.asOf ?? ""}
                        max={isoDay(today)}
                        onChange={(e) => e.target.value && confirm(fig, source?.kind ?? "statement", e.target.value)}
                      />
                    </span>
                  )}
                  {!fig && !done && (
                    <a className="btn btn--line btn--sm" href={hrefTo(c.where.page, c.where.section)}>
                      {OPEN_WHERE[c.where.page]}
                    </a>
                  )}
                  {done && !isDeferred && (
                    <span className="tag dc-tag--ok">
                      <CheckIcon size={12} strokeWidth={3} aria-hidden /> {fig ? "Checked" : "Fixed"}
                    </span>
                  )}
                  {isDeferred && (
                    <>
                      <span className="tag">Set aside</span>
                      <button type="button" className="link" onClick={() => parking.clear(c.id)}>
                        Put back
                      </button>
                    </>
                  )}
                  {!done && (
                    <span className="gd-figrow__btns">
                      {fig && c.verify && (
                        <a className="btn btn--line btn--sm" href={hrefTo(c.where.page, c.where.section)}>
                          {OPEN_WHERE[c.where.page]}
                        </a>
                      )}
                      {fig && !jointIn && (
                        <button
                          type="button"
                          className="btn btn--line btn--sm"
                          onClick={() => {
                            confirm(fig, c.verify ? "statement" : (source?.kind ?? "estimate"), isoDay(today));
                            finishIfLast(c);
                          }}
                        >
                          {status === "stale" ? "Still right" : "It's right"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--line btn--sm"
                        onClick={() => {
                          parking.later(c.id);
                          finishIfLast(c);
                        }}
                      >
                        Set this one aside
                      </button>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}
