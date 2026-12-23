import { Download, FileText, Settings as Gear } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { whenWritten } from "@kumiren/engine/format";
import type { UpdatePlan } from "../pages/types";
import { blankFor } from "../pages/setup/plan-edits";
import { getPlanInfo, planCopyName, type PlanInfo } from "../persist";
import type { Plan } from "@kumiren/engine/plan";
import { Appearance } from "@kumiren/ui/Appearance";
import { AssistantAccess } from "./AssistantAccess";

/** How many earlier copies the panel lists; the server keeps more. */
const COPIES_SHOWN = 5;

interface Props {
  /** The plan as it is now; null while it opens. */
  plan: Plan | null;
  today: Date;
  update: UpdatePlan;
  /** Puts an earlier copy back as the plan (with Undo, from the app); `when` is how the copy is dated, for the notice. */
  onRestore: (name: string, when: string) => Promise<void>;
}

/** The settings menu at the foot of the navigation: preferences for this browser, and the plan file itself. */
export function Settings({ plan, today, update, onRestore }: Props) {
  const [open, setOpen] = useState(false);
  // Where the plan file is and its earlier copies: asked for each time the panel opens, so a new one shows.
  const [info, setInfo] = useState<PlanInfo | { error: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let current = true;
    setInfo(null);
    setProblem(null);
    getPlanInfo().then(
      (i) => current && setInfo(i),
      (err: Error) => current && setInfo({ error: err.message }),
    );
    return () => {
      current = false;
    };
  }, [open]);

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

  const download = () => {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(plan, null, 2)}\n`], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = planCopyName(today);
    a.click();
    URL.revokeObjectURL(url);
  };

  const startOver = () => {
    if (!plan) return;
    update(() => blankFor(plan.people.length > 1 ? 2 : 1, today), { undo: "Started over" });
    setOpen(false);
    button.current?.focus();
  };

  const restore = async (name: string, when: string) => {
    setBusy(name);
    setProblem(null);
    try {
      await onRestore(name, when);
      setOpen(false);
      button.current?.focus();
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copies = info && "backups" in info ? info.backups.slice(0, COPIES_SHOWN) : null;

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
          <section className="planfile" aria-labelledby={`${id}-file`}>
            <b id={`${id}-file`}>
              <FileText size={13} strokeWidth={2.2} aria-hidden /> Your plan file
            </b>
            <p className="planfile__where">
              {info && "files" in info ? (
                <>
                  Saved as{" "}
                  {info.files.map((f, i) => (
                    <Fragment key={f}>
                      {i > 0 && " and "}
                      <code>{f}</code>
                    </Fragment>
                  ))}{" "}
                  in the Kumiren folder, on this computer.
                </>
              ) : (
                "Saved in the Kumiren folder, on this computer."
              )}
            </p>
            <div className="planfile__actions">
              <button type="button" className="btn btn--line btn--sm" onClick={download} disabled={!plan}>
                <Download size={14} strokeWidth={2.2} aria-hidden /> Download a copy
              </button>
              <button type="button" className="btn btn--quiet btn--sm" onClick={startOver} disabled={!plan}>
                Start over
              </button>
            </div>
            <p className="planfile__note">Start over gives you a blank plan, and you can undo it right after.</p>
            <p className="planfile__sub" id={`${id}-copies`}>
              Earlier copies
            </p>
            {info === null && <p className="planfile__note">Looking for them…</p>}
            {info && "error" in info && <p className="planfile__note">{info.error}</p>}
            {copies && copies.length === 0 && <p className="planfile__note">None yet. Kumiren keeps one each time it starts.</p>}
            {copies && copies.length > 0 && (
              <ul className="planfile__copies" aria-labelledby={`${id}-copies`}>
                {copies.map((c) => {
                  const when = whenWritten(new Date(c.date).getTime(), today);
                  return (
                    <li key={c.name}>
                      <span>{when}</span>
                      <button type="button" className="btn btn--line btn--sm" aria-label={`Restore the plan from ${when}`} disabled={busy !== null} onClick={() => restore(c.name, when)}>
                        {busy === c.name ? "Restoring…" : "Restore"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {problem && (
              <p className="planfile__note planfile__note--problem" role="alert">
                {problem}
              </p>
            )}
            {copies && copies.length > 0 && <p className="planfile__note">Restoring keeps what you have now as another copy, and you can undo it right after.</p>}
          </section>
          <AssistantAccess today={today} />
          <p className="settings__note">Kept in this browser only, never in your plan: your theme, changes you haven't kept, a recovery copy of an unsaved plan, your place in set up and check-ins, what you set aside or ticked on Decide, and figures worked out for your plan. Nothing leaves this computer unless you let an assistant read your plan, above.</p>
        </div>
      )}
    </div>
  );
}
