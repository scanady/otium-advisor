import type { ReactNode } from "react";
import { Fold } from "@kumiren/ui/Fold";

/**
 * Every item on Decide is laid out the same way: its title, what was found, our suggestion, your
 * choices, one fold for what lies behind the suggestion, then the dock. These are the shared parts.
 */

export interface Sure {
  kind: string;
  label: string;
  text: string;
}

/**
 * Our suggestion, said before the choices it is about: the one tinted block on an item. How sure it
 * is, and the unchecked figures it rests on, are part of it rather than notes under the options. One bold line, one text
 * style and links: nothing else in it is coloured or bold, or everything shouts and nothing is heard.
 */
export function Suggestion({ children, sure, rests, action }: { children: ReactNode; sure?: Sure | null; rests?: ReactNode; action?: ReactNode }) {
  return (
    <section className="gd-suggest" aria-label="Our suggestion">
      <p className="gd-suggest__what">{children}</p>
      {sure && (
        <p className="gd-suggest__sure">
          {sure.label}. {sure.text}
        </p>
      )}
      {action}
      {rests}
    </section>
  );
}

/** One part of "Behind this": a small heading and what it says. Nothing is rendered without content. */
export function BehindPart({ title, children }: { title: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="gd-behind__part">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/**
 * Everything behind a suggestion, in one closed fold: what would change it, what it can't see, who can
 * help and what to ask them, what follows, a way to try it. It replaces a tail of separate links.
 */
export function Behind({ title = "Behind this suggestion", open, children }: { title?: string; open?: boolean; children: ReactNode }) {
  return (
    <Fold className="gd-behind" label={title} open={open}>
      <div className="gd-behind__body">{children}</div>
    </Fold>
  );
}
