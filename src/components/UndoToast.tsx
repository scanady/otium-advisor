import { useEffect, useRef, useState } from "react";

/** How long an undo stays on offer if nothing else happens. */
const LINGER_MS = 6000;

export interface Undoable {
  /** A new value for each offer; each one has its own clock. */
  id: number;
  text: string;
}

/**
 * "Removed Big trips · Undo": polite notices at the foot of the content, above the phone tab bar.
 * Each removal keeps its own notice (newest last), so two removals in a row can both be undone. A notice stays while
 * the pointer or focus is on it, and goes after a few seconds or when the plan is changed some other way.
 * The live region is always in the page so a screen reader announces the text when it arrives.
 */
export function UndoToast({ offers, onUndo, onDismiss }: { offers: Undoable[]; onUndo: (id: number) => void; onDismiss: (id: number) => void }) {
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {offers.map((offer) => (
        <Offer key={offer.id} offer={offer} onUndo={onUndo} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function Offer({ offer, onUndo, onDismiss }: { offer: Undoable; onUndo: (id: number) => void; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => dismiss.current(offer.id), LINGER_MS);
    return () => clearTimeout(timer);
  }, [offer.id, held]);

  return (
    <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <span className="toast__text">{offer.text}</span>
      <button type="button" className="toast__undo" onClick={() => onUndo(offer.id)}>
        Undo
      </button>
    </div>
  );
}
