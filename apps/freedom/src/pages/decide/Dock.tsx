import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { nameOf } from "@kumiren/engine/people";
import { usePhone } from "../../components/PhoneFold";
import type { Plan } from "@kumiren/engine/plan";

interface Props {
  plan: Plan;
  /** Whether there is something to agree to right now (a decision open for choosing). */
  signing: boolean;
  agreed: boolean[];
  /** The ticks wait while the figures they agree to are still being worked out. */
  agreeDisabled?: boolean;
  /** There is a choice to agree to: without one, nobody is offered a tick. */
  ticking?: boolean;
  onAgree: (agreed: boolean[]) => void;
  note: string;
  onNote: (note: string) => void;
  /** The option on the table, by name: what the ticks agree to, said beside them. */
  choosing?: string | null;
  /** The button that records it, naming what it applies, and why it can't yet. */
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
 * Keeps scrolled-to controls clear of whatever sticks to the foot of the page: the page reads the height
 * from `--dock-h` (see `scroll-padding-bottom` in styles.css). Zero while nothing sticks.
 */
function useClearance(els: RefObject<HTMLElement | null>[], rebuilt: unknown) {
  useEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      const stuck = els
        .map((r) => r.current)
        .find(
          (el) =>
            el &&
            getComputedStyle(el).position === "sticky" &&
            getComputedStyle(el).display !== "contents",
        );
      // The bar's own height: the tab bar under it on a phone is `--tabbar`, which the page adds itself.
      root.style.setProperty(
        "--dock-h",
        stuck ? `${Math.ceil(stuck.getBoundingClientRect().height)}px` : "0px",
      );
    };
    const watch = new ResizeObserver(measure);
    for (const r of els) if (r.current) watch.observe(r.current);
    addEventListener("resize", measure);
    measure();
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      // The next item's dock may already have measured itself: only clear when none is left.
      requestAnimationFrame(() => {
        if (!document.querySelector(".gd-dock"))
          root.style.removeProperty("--dock-h");
      });
    };
    // The refs are stable objects; what is measured changes when the signing part comes or goes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rebuilt]);
}

/**
 * What stays at the foot of the item in focus: both of you agreeing and recording it, with the button
 * naming what it applies, and the ways to set it down and move on. On a wide screen the whole of it sticks to the
 * foot; on a phone the ticks and the button that records it stick together (the ticks never sit far from the button
 * they unlock), and the note and the ways out stay in the page.
 */
export function Dock({
  plan,
  signing,
  agreed,
  agreeDisabled,
  ticking = true,
  onAgree,
  note,
  onNote,
  choosing,
  decideLabel,
  canDecide,
  hint,
  onDecide,
  more,
  actions,
}: Props) {
  const couple = plan.people.length > 1;
  // The note is optional: out of the way until asked for.
  const [noting, setNoting] = useState(false);
  const dock = useRef<HTMLDivElement>(null);
  const noteField = useRef<HTMLInputElement>(null);
  const noteButton = useRef<HTMLButtonElement>(null);
  // Swapping the button for the field (and back) would drop focus to the page: it goes where the person was working.
  const moveFocus = useRef<"field" | "button" | null>(null);
  useEffect(() => {
    if (moveFocus.current) (moveFocus.current === "field" ? noteField : noteButton).current?.focus();
    moveFocus.current = null;
  }, [noting]);
  const decide = useRef<HTMLSpanElement>(null);
  const phone = usePhone();
  // On a phone the ticks stick once the choices have been reached: nobody is asked to agree above what they'd be agreeing to.
  const [reached, setReached] = useState(false);
  useEffect(() => {
    const choices = dock.current?.parentElement?.querySelector(".gd-options");
    if (!choices) return setReached(true);
    const seen = new IntersectionObserver(([e]) => setReached(e.isIntersecting || e.boundingClientRect.top < 0), { rootMargin: "0px 0px -35% 0px" });
    seen.observe(choices);
    return () => seen.disconnect();
  }, [signing]);
  useClearance([dock, decide], `${signing} ${reached}`);
  const ticks = (
    <div className="gd-dock__agree" role="group" aria-label="Agreement">
      {plan.people.map((p, i) => (
        <label key={i} className="dc-agree">
          <input
            type="checkbox"
            disabled={agreeDisabled}
            checked={!!agreed[i]}
            onChange={(e) => onAgree(plan.people.map((_, k) => (k === i ? e.target.checked : !!agreed[k])))}
          />
          <span className="dc-agree__who">{couple ? `${nameOf(p, i)} agrees` : "I've decided"}</span>
        </label>
      ))}
    </div>
  );
  return (
    <div className="gd-dock no-print" ref={dock}>
      {signing && (
        <div className="gd-dock__sign">
          {!phone && choosing && !canDecide && (
            <p className="gd-dock__what">
              Your choice: <b>{choosing}</b>
            </p>
          )}
          {!phone && ticking && ticks}
          {(noting || note) && (
            <input
              type="text"
              className="text-input gd-dock__note"
              placeholder="Why you chose it, in your words"
              aria-label="Note"
              ref={noteField}
              value={note}
              onChange={(e) => onNote(e.target.value)}
              onKeyDown={(e) => {
                // Escape puts the button back, when there is nothing written to lose.
                if (e.key !== "Escape" || note) return;
                moveFocus.current = "button";
                setNoting(false);
              }}
            />
          )}
          <span className={`gd-dock__decide${reached ? "" : " is-early"}`} ref={decide}>
            {phone && choosing && !canDecide && (
              <p className="gd-dock__what">
                Your choice: <b>{choosing}</b>
              </p>
            )}
            {phone && ticking && ticks}
            {more}
            {/* Why it can't be pressed yet is the button's own words ("Each of you ticks…"): one thing to read, not two. */}
            <button
              type="button"
              className="btn gd-dock__button"
              disabled={!canDecide}
              onClick={onDecide}
            >
              {!canDecide && hint ? hint : decideLabel}
            </button>
          </span>
        </div>
      )}
      <div className="gd-dock__go">
        {signing && !noting && !note && (
          <button
            type="button"
            className="btn btn--quiet gd-dock__addnote"
            ref={noteButton}
            onClick={() => {
              moveFocus.current = "field";
              setNoting(true);
            }}
          >
            Add a note
          </button>
        )}
        {actions}
      </div>
    </div>
  );
}
