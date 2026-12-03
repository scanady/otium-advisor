import { X } from "lucide-react";
import { discardDrafts, isAt, setAsideDrafts, useLeftDrafts } from "../drafts";
import { whenWritten } from "../format";

/** The page while the plan opens: the frame is already there, and these blocks stand where the content will be. */
export function LoadingPage() {
  return (
    <div className="skel" role="status" aria-busy="true">
      <p className="skel__say">Opening your plan…</p>
      <div className="skel__block skel__block--hero" aria-hidden>
        <i className="skel__line" style={{ ["--w" as string]: "30%" }} />
        <i className="skel__line" style={{ ["--w" as string]: "55%" }} />
      </div>
      <div className="skel__pair" aria-hidden>
        {[0, 1].map((i) => (
          <div className="skel__block" key={i}>
            <i className="skel__line" style={{ ["--w" as string]: "40%" }} />
            <i className="skel__line" style={{ ["--w" as string]: "80%" }} />
            <i className="skel__line" style={{ ["--w" as string]: "65%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** How safe the plan is and the earliest date come from background work; when it stops before the first answer there is nothing honest to show yet. */
export function StalledPage({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="stalled" role="alert">
      <h1>Your figures couldn't be worked out</h1>
      <p>Otium stopped partway through working out how safe the plan is. Your plan is unchanged and saved.</p>
      <div className="stalled__actions">
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
        <button type="button" className="btn btn--line" onClick={() => location.reload()}>
          Reload the page
        </button>
      </div>
    </div>
  );
}

/** Background work stopped while the page already had figures: they stay, marked as possibly out of date, with a way to start again. */
export function StalledNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="sample" role="alert">
      <div className="sample__inner sample__inner--alert">
        <p className="sample__body">
          <b>Some figures couldn't be worked out.</b>
          <span>The ones on screen may be out of date. Your plan itself is unchanged.</span>
        </p>
        <span className="sample__actions">
          <button type="button" className="btn btn--line btn--sm" onClick={onRetry}>
            Try again
          </button>
        </span>
      </div>
    </div>
  );
}

/** Changes that could not be saved were kept in this browser; offered on the next open, so a stopped server never costs typed work. */
export function RecoveredNotice({ time, onRestore, onDiscard }: { time: number; onRestore: () => void; onDiscard: () => void }) {
  return (
    <div className="sample" role="alert">
      <div className="sample__inner">
        <p className="sample__body">
          <b>Changes from {whenWritten(time)} weren't saved.</b>
          <span>Otium couldn't write them to your plan file, so it kept a copy in this browser.</span>
        </p>
        <span className="sample__actions">
          <button type="button" className="btn btn--sm" onClick={onRestore}>
            Restore them
          </button>
          <button type="button" className="btn btn--line btn--sm" onClick={onDiscard}>
            Discard
          </button>
        </span>
      </div>
    </div>
  );
}

const list = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * "You haven't kept your changes in Overview · Keep editing / Discard", for what the household started and left (a what-if
 * on sliders, a note) when they are somewhere else. Nothing is lost either way: the drafts are kept in this browser until
 * kept or discarded. Autosaved edits to the plan are not drafts and never show here.
 */
export function KeptDraftsNotice({ path }: { path: string }) {
  const drafts = useLeftDrafts(path);
  if (drafts.length === 0) return null;
  const places = [...new Set(drafts.map((d) => d.place))];
  const [first] = drafts;
  return (
    <div className="toast toast--draft" role="status">
      <span className="toast__text">You haven't kept your changes in {list(places)}</span>
      <button
        type="button"
        className="toast__undo"
        onClick={() => {
          // Back to the very place it was left, when that is under the draft's own address.
          location.hash = `#/${isAt(first.from, first.at) ? first.from : first.at}`;
        }}
      >
        Keep editing
      </button>
      <button type="button" className="toast__action" onClick={() => discardDrafts(drafts)}>
        Discard
      </button>
      <button type="button" className="toast__action toast__action--icon" aria-label="Hide this for now; the changes stay kept" title="Hide this for now; the changes stay kept" onClick={() => setAsideDrafts(drafts)}>
        <X size={16} strokeWidth={2.2} aria-hidden />
      </button>
    </div>
  );
}
