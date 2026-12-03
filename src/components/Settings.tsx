import { Settings as Gear } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Appearance } from "./Appearance";

/** The settings menu at the foot of the navigation: preferences for this browser, never part of the plan. */
export function Settings() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // The chosen theme first (a comma selector would return whichever matches first in the page, the first radio).
    const first = panel.current?.querySelector<HTMLElement>("input:checked:not(:disabled)") ?? panel.current?.querySelector<HTMLElement>("input:not(:disabled)");
    first?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      className="settings"
      ref={root}
      onBlur={(e) => {
        // Tabbing past the panel closes it; clicks inside it that land on no control (no related target) don't.
        if (open && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className={`settings__button${open ? " is-open" : ""}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Gear size={18} strokeWidth={1.9} aria-hidden />
        <span>Settings</span>
      </button>
      {open && (
        <div className="settings__panel" id={id} ref={panel} role="dialog" aria-label="Settings">
          <p className="settings__title">Settings</p>
          <Appearance />
          <p className="settings__note">Kept in this browser only, never in your plan: your theme, changes you haven't kept, a recovery copy of an unsaved plan, your place in set up and check-ins, what you set aside or ticked on Decide, and figures worked out for your plan. Nothing leaves this computer.</p>
        </div>
      )}
    </div>
  );
}
