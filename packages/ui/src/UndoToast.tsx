import { useEffect, useRef, useState } from "react";

/** How long an undo stays on offer if nothing else happens. */
const LINGER_MS = 6000;

export interface Undoable {
  /** A new value for each offer; each one has its own clock. */
  id: number;
  text: string;
}

/** Inputs where Ctrl+Z means "undo my typing", which is the browser's to do. */
const NOT_TEXT = /^(checkbox|radio|range|button|submit|reset|file|color|image)$/;

/** Whether a key press landed where it edits text. */
function inTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NOT_TEXT.test(target.type);
}

const onMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * "Removed Big trips · Undo": polite notices at the foot of the content, above the phone tab bar.
 * Each removal keeps its own notice (newest last), so two removals in a row can both be undone. A notice stays while
 * the pointer or focus is on it, and goes after a few seconds or when the plan is changed some other way. After a removal
 * made from the keyboard it stays until the pointer moves or focus has visited it, since Tab to it can take longer than
 * the clock; Ctrl+Z (Cmd+Z on a Mac) undoes the latest one from wherever focus is, except while typing in a text field.
 * The live region is always in the page so a screen reader announces the text when it arrives.
 */
export function UndoToast({ offers, onUndo, onDismiss }: { offers: Undoable[]; onUndo: (id: number) => void; onDismiss: (id: number) => void }) {
  // Whether the last thing done was a key press: a removal made then is a keyboard's.
  const keyboard = useRef(false);
  const latest = useRef<Undoable | undefined>(undefined);
  latest.current = offers.at(-1);
  const undo = useRef(onUndo);
  undo.current = onUndo;

  useEffect(() => {
    const key = () => (keyboard.current = true);
    const pointer = () => (keyboard.current = false);
    const shortcut = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.shiftKey || e.key.toLowerCase() !== "z" || !(onMac() ? e.metaKey : e.ctrlKey)) return;
      if (inTextEntry(e.target) || !latest.current) return;
      e.preventDefault();
      undo.current(latest.current.id);
    };
    addEventListener("keydown", key, true);
    addEventListener("pointerdown", pointer, true);
    addEventListener("keydown", shortcut);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("pointerdown", pointer, true);
      removeEventListener("keydown", shortcut);
    };
  }, []);

  const last = offers.at(-1)?.id;
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {offers.map((offer) => (
        <Offer key={offer.id} offer={offer} showKey={offer.id === last} byKeyboard={keyboard} onUndo={onUndo} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function Offer({ offer, showKey, byKeyboard, onUndo, onDismiss }: { offer: Undoable; showKey: boolean; byKeyboard: { current: boolean }; onUndo: (id: number) => void; onDismiss: (id: number) => void }) {
  const [held, setHeld] = useState(false);
  // Made from the keyboard: the clock waits until the pointer moves or focus has been to the notice.
  const [waiting, setWaiting] = useState(() => byKeyboard.current);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (!waiting) return;
    const moved = (e: PointerEvent) => {
      if (e.movementX !== 0 || e.movementY !== 0) setWaiting(false);
    };
    addEventListener("pointermove", moved);
    return () => removeEventListener("pointermove", moved);
  }, [waiting]);

  useEffect(() => {
    if (held || waiting) return;
    const timer = setTimeout(() => dismiss.current(offer.id), LINGER_MS);
    return () => clearTimeout(timer);
  }, [offer.id, held, waiting]);

  const mac = onMac();
  return (
    <div
      className="toast"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => {
        setWaiting(false);
        setHeld(true);
      }}
      onBlur={() => setHeld(false)}
    >
      <span className="toast__text">{offer.text}</span>
      <button type="button" className="toast__undo" aria-keyshortcuts={showKey ? (mac ? "Meta+Z" : "Control+Z") : undefined} onClick={() => onUndo(offer.id)}>
        Undo
        {showKey && (
          <span className="toast__key" aria-hidden>
            {" "}
            · {mac ? "⌘Z" : "Ctrl+Z"}
          </span>
        )}
      </button>
    </div>
  );
}
