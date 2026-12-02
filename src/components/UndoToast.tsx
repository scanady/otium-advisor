import { useEffect, useRef, useState } from "react";

/** How long an undo stays on offer if nothing else happens. */
const LINGER_MS = 6000;

export interface Undoable {
  /** A new value for each offer, so a second removal restarts the clock. */
  id: number;
  text: string;
}

/**
 * "Removed Big trips · Undo": a polite notice at the foot of the content, above the phone tab bar.
 * It stays while the pointer or focus is on it, and goes after a few seconds or when the plan changes again.
 * The live region is always in the page so a screen reader announces the text when it arrives.
 */
export function UndoToast({ offer, onUndo, onDismiss }: { offer: Undoable | null; onUndo: () => void; onDismiss: () => void }) {
  const [held, setHeld] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (!offer || held) return;
    const timer = setTimeout(() => dismiss.current(), LINGER_MS);
    return () => clearTimeout(timer);
  }, [offer?.id, held]);

  useEffect(() => {
    if (!offer) setHeld(false);
  }, [offer]);

  return (
    <div className="toast-region" role="status" aria-live="polite">
      {offer && (
        <div className="toast" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <span className="toast__text">{offer.text}</span>
          <button type="button" className="toast__undo" onClick={onUndo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
