import type { ReactNode } from "react";
import { checkSurface, dataOf, textOf, type Component, type Surface } from "../assistant/surface";
import type { Proposal } from "../assistant/types";
import "./A2uiSurface.css";

/**
 * Draws an assistant's layout (A2UI, in Kumiren's catalog: see src/assistant/surface.ts) with the app's own styles.
 * Nothing in it acts: no buttons, links or HTML, and words are text. A layout that no longer fits the catalog is not drawn.
 */
export function A2uiSurface({ proposal }: { proposal: Proposal }) {
  const checked = proposal.surface ? checkSurface(proposal.surface) : null;
  if (!checked?.surface) return null;
  const surface: Surface = checked.surface;
  const byId = new Map(surface.components.map((c) => [c.id, c]));
  const data = dataOf(proposal);
  const t = (d: Parameters<typeof textOf>[0]) => textOf(d, data);

  const draw = (c: Component): ReactNode => {
    switch (c.component) {
      case "Column":
      case "Row":
        return (
          <div className={`a2 a2--${c.component.toLowerCase()}`}>
            {c.children.map((id) => {
              const child = byId.get(id);
              return child ? <div key={id} className="a2__cell">{draw(child)}</div> : null;
            })}
          </div>
        );
      case "Heading":
        return <h3 className="a2__heading">{t(c.text)}</h3>;
      case "Text":
        return <p className="a2__text">{t(c.text)}</p>;
      case "Note":
        return <p className="a2__note">{t(c.text)}</p>;
      case "Figure":
        return (
          <p className="a2__figure">
            <span className="a2__label">{c.label}</span> <b>{t(c.value)}</b>
          </p>
        );
      case "Compare":
        return (
          <p className="a2__compare">
            <span className="a2__label">{c.label}</span>
            <span>
              <span className="a2__was">{t(c.before)}</span> <span aria-hidden>→</span>
              <span className="sr-only"> becomes </span> <b>{t(c.after)}</b>
            </span>
          </p>
        );
      case "List":
        return (
          <ul className="a2__list">
            {c.items.map((x, i) => (
              <li key={i}>{t(x)}</li>
            ))}
          </ul>
        );
    }
  };

  const root = byId.get("root");
  return root ? (
    <section className="a2-surface" aria-label="Laid out by your assistant">
      {draw(root)}
    </section>
  ) : null;
}
