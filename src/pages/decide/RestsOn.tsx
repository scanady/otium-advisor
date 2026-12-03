import { Check as CheckIcon } from "lucide-react";
import { FIGURES_ID } from "../../decide/agenda";
import { figureStatus, isoDay, listFigures, type Check } from "../../figures";
import { money, plural } from "../../format";
import type { PageProps } from "../types";
import { hrefTo } from "../../routes";
import { plainLabel } from "./FiguresPane";

/** Most rows shown under a decision; the rest are one click away in the figures check. */
const SHOWN = 3;

/**
 * The figures a suggestion rests on that nobody has checked, where it is made: what each says, how
 * old it is, and one click to say it's right. Nothing is shown when everything it rests on is checked.
 */
export function RestsOn({ checks, plan, update, today, hrefOf }: { checks: Check[]; plan: PageProps["plan"]; update: PageProps["update"]; today: Date; hrefOf: (id: string) => string }) {
  if (!checks.length) return null;
  const figures = new Map(listFigures(plan).map((f) => [f.key, f]));
  const shown = checks.slice(0, SHOWN);
  const more = checks.length - shown.length;
  return (
    <section className="gd-rests" aria-label="Figures this rests on">
      <p>
        <b>
          This rests on {checks.length} {plural(checks.length, "figure", "figures")} you haven't checked.
        </b>{" "}
        If one is off, the suggestion may change.
      </p>
      <ul>
        {shown.map((c) => {
          const fig = c.figure ? figures.get(c.figure) : undefined;
          const status = fig ? figureStatus(plan.sources[fig.key], today) : "unchecked";
          return (
            <li key={c.id}>
              <span className="gd-rests__what">
                <b>{fig ? plainLabel(fig) : c.title}</b>
                <small>{fig ? `${money(fig.value)}${fig.unit === "year" ? " a year" : ""} · ${status === "stale" ? "last checked over a year ago" : "not checked yet"}` : c.detail}</small>
              </span>
              {fig ? (
                <button
                  type="button"
                  className="btn btn--line btn--sm"
                  aria-label={`It's right: ${plainLabel(fig)}`}
                  onClick={() => update((p) => ({ ...p, sources: { ...p.sources, [fig.key]: { kind: p.sources[fig.key]?.kind ?? "estimate", asOf: isoDay(today) } } }), { undo: `Checked ${fig.label}` })}
                >
                  <CheckIcon size={13} aria-hidden /> It's right
                </button>
              ) : (
                <a className="btn btn--line btn--sm" href={hrefTo(c.where.page, c.where.section)}>
                  {c.where.page === "goals" ? "Open Goals" : "Open Money"}
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {more > 0 && (
        <a className="link" href={hrefOf(FIGURES_ID)}>
          Check {more} more
        </a>
      )}
    </section>
  );
}
