import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { nameOf } from "../../people";
import type { Plan } from "../../plan";

interface Props {
  plan: Plan;
  /** Whether there is something to agree to right now (a decision open for choosing). */
  signing: boolean;
  agreed: boolean[];
  /** The ticks wait while the figures they agree to are still being worked out. */
  agreeDisabled?: boolean;
  onAgree: (agreed: boolean[]) => void;
  note: string;
  onNote: (note: string) => void;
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

/** Whether the viewport is a phone's, where the ticks sit in the page above the button that records. */
function usePhone(): boolean {
  const query = "(max-width: 860px)";
  const [phone, setPhone] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setPhone(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/**
 * What stays at the foot of the item in focus: both of you agreeing and recording it, with the button
 * naming what it applies, and the ways to set it down and move on. On a wide screen the whole of it sticks to the
 * foot; on a phone only the button that records it does, so it takes a slice of the screen and not a quarter.
 */
export function Dock({
  plan,
  signing,
  agreed,
  agreeDisabled,
  onAgree,
  note,
  onNote,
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
  const decide = useRef<HTMLSpanElement>(null);
  const agree = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  // On a phone the ticks are far above the button: the hint that asks for them takes you there.
  const toTicks = phone && !agreeDisabled && agreed.some((a) => !a);
  useClearance([dock, decide], signing);
  return (
    <div className="gd-dock no-print" ref={dock}>
      {signing && (
        <div className="gd-dock__sign">
          <div
            className="gd-dock__agree"
            role="group"
            aria-label="Agreement"
            ref={agree}
          >
            {plan.people.map((p, i) => (
              <label key={i} className="dc-agree">
                <input
                  type="checkbox"
                  disabled={agreeDisabled}
                  checked={!!agreed[i]}
                  onChange={(e) =>
                    onAgree(
                      plan.people.map((_, k) =>
                        k === i ? e.target.checked : !!agreed[k],
                      ),
                    )
                  }
                />
                {couple ? `${nameOf(p, i)} agrees` : "I've decided"}
              </label>
            ))}
          </div>
          {(noting || note) && (
            <input
              type="text"
              className="text-input gd-dock__note"
              placeholder="Why you chose it, in your words"
              aria-label="Note"
              value={note}
              onChange={(e) => onNote(e.target.value)}
            />
          )}
          <span className="gd-dock__decide" ref={decide}>
            {more}
            {/* On a wide screen the reason it can't be pressed yet is the button's own words ("Each of you ticks…"), so
                the row stays one line; on a phone the ticks are far above, so the reason sits under it and takes you there. */}
            <button
              type="button"
              className="btn gd-dock__button"
              disabled={!canDecide}
              onClick={onDecide}
              aria-describedby={hint && phone ? "gd-dock-hint" : undefined}
            >
              {!canDecide && hint && !phone ? hint : decideLabel}
            </button>
            {phone && hint && toTicks ? (
              <button
                type="button"
                className="gd-dock__hint gd-dock__hint--go link"
                id="gd-dock-hint"
                onClick={() => {
                  const first =
                    [...(agree.current?.querySelectorAll("input") ?? [])].find(
                      (i) => !i.checked,
                    ) ?? agree.current?.querySelector("input");
                  first?.scrollIntoView({ block: "center" });
                  first?.focus({ preventScroll: true });
                }}
              >
                {hint}
              </button>
            ) : (
              phone &&
              hint && (
                <span className="gd-dock__hint note" id="gd-dock-hint">
                  {hint}
                </span>
              )
            )}
          </span>
        </div>
      )}
      <div className="gd-dock__go">
        {signing && !noting && !note && (
          <button type="button" className="btn btn--quiet gd-dock__addnote" onClick={() => setNoting(true)}>
            Add a note
          </button>
        )}
        {actions}
      </div>
    </div>
  );
}
