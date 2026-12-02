import { useState, type ReactNode } from "react";
import { nameOf } from "../../people";
import type { Plan } from "../../plan";

interface Props {
  plan: Plan;
  /** Whether there is something to agree to right now (a decision open for choosing). */
  signing: boolean;
  agreed: boolean[];
  onAgree: (agreed: boolean[]) => void;
  note: string;
  onNote: (note: string) => void;
  /** The button that records it, and why it can't yet. */
  decideLabel: string;
  canDecide: boolean;
  hint: string | null;
  onDecide: () => void;
  /** More ways to record it ("Keep what we have"). */
  more?: ReactNode;
  /** Not now, Ask a pro, Next. */
  actions: ReactNode;
}

/**
 * What stays at the foot of the item in focus: both of you agreeing and recording it, and the ways to
 * set it down and move on. It stays in reach however long the item is.
 */
export function Dock({ plan, signing, agreed, onAgree, note, onNote, decideLabel, canDecide, hint, onDecide, more, actions }: Props) {
  const couple = plan.people.length > 1;
  // The note is optional: out of the way until asked for.
  const [noting, setNoting] = useState(false);
  return (
    <div className="gd-dock no-print">
      {signing && (
        <div className="gd-dock__sign">
          <div className="gd-dock__agree" role="group" aria-label="Agreement">
            {plan.people.map((p, i) => (
              <label key={i} className="dc-agree">
                <input type="checkbox" checked={!!agreed[i]} onChange={(e) => onAgree(plan.people.map((_, k) => (k === i ? e.target.checked : !!agreed[k])))} />
                {couple ? `${nameOf(p, i)} agrees` : "I've decided"}
              </label>
            ))}
          </div>
          {noting || note ? (
            <input type="text" className="text-input gd-dock__note" placeholder="Why you chose it, in your words" aria-label="Note" value={note} onChange={(e) => onNote(e.target.value)} />
          ) : (
            <button type="button" className="link" onClick={() => setNoting(true)}>
              Add a note
            </button>
          )}
          <span className="gd-dock__decide">
            {more}
            <button type="button" className="btn" disabled={!canDecide} onClick={onDecide} title={canDecide ? undefined : (hint ?? undefined)} aria-describedby={hint ? "gd-dock-hint" : undefined}>
              {decideLabel}
            </button>
          </span>
        </div>
      )}
      {signing && hint && (
        <p className="sr-only" id="gd-dock-hint">
          {hint}
        </p>
      )}
      <div className="gd-dock__go">{actions}</div>
    </div>
  );
}
