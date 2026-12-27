import { CalendarRange, Compass, Ellipsis, Gauge, Lightbulb, ListChecks, Milestone, Mountain, Sparkles, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { PAGES, type PageId } from "../pages/types";

const NAV_ICON: Record<PageId, LucideIcon> = {
  overview: Compass,
  goals: Mountain,
  money: Wallet,
  advice: Lightbulb,
  decide: Milestone,
  todo: ListChecks,
  years: CalendarRange,
  assumptions: Gauge,
  setup: Sparkles,
};

const MAIN: PageId[] = ["overview", "goals", "money", "advice", "decide", "todo"];
const DETAIL: PageId[] = ["years", "assumptions"];
/** The phone's tab bar has five places: Money and Advice open from More there, at the head of the short list. */
const PHONE_MORE: PageId[] = ["money", "advice"];

/**
 * The sections of the app. In the sidebar it is two labelled groups. Under 860px it becomes a bottom tab bar
 * (Overview, Goals, Decide, To do, More) so every destination is one tap away without sideways scrolling;
 * Money, Advice and the Detail pages open from More as a short list above the bar. While the count of what is open on Decide is still being worked
 * out (the first seconds after opening), a quiet placeholder holds its place so nothing shifts when it arrives.
 */
export function MainNav({ page, decideCount, late }: { page: PageId | null; decideCount: number | "working"; /** How many things to do are past their day. */ late: number }) {
  const [more, setMore] = useState(false);
  const id = useId();
  const root = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => setMore(false), [page]);

  useEffect(() => {
    if (!more) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setMore(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMore(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [more]);

  /** `only`: the link shows only in the sidebar (wide) or only in the phone's More list (phone). */
  const link = (pid: PageId, only?: "wide" | "phone") => {
    const meta = PAGES.find((p) => p.id === pid)!;
    const Icon = NAV_ICON[pid];
    const working = pid === "decide" && decideCount === "working";
    const count = pid === "todo" ? late : pid === "decide" && decideCount !== "working" ? decideCount : 0;
    return (
      <li key={pid} data-only={only}>
        <a href={`#/${pid}`} aria-current={page === pid ? "page" : undefined} aria-label={count > 0 ? `${meta.label}, ${count} ${pid === "todo" ? "late" : "open"}` : working ? `${meta.label}, counting what is open` : undefined} onClick={() => setMore(false)}>
          <span className="nav__icon">
            <Icon size={20} strokeWidth={1.9} aria-hidden />
            {count > 0 && (
              <span className="nav__count" aria-hidden>
                {count}
              </span>
            )}
            {working && <span className="nav__working" aria-hidden />}
          </span>
          <span className="nav__label">{meta.label}</span>
        </a>
      </li>
    );
  };

  const onDetail = page !== null && (DETAIL.includes(page) || PHONE_MORE.includes(page));
  const detailLabel = PAGES.find((p) => p.id === page)?.label;

  return (
    <nav aria-label="Sections" className={`nav-groups${more ? " is-more" : ""}`} ref={root}>
      <div className="nav-group nav-group--main">
        <p className="nav-group__label">Your plan</p>
        <ul className="nav">{MAIN.map((pid) => link(pid, PHONE_MORE.includes(pid) ? "wide" : undefined))}</ul>
      </div>
      <button
        ref={button}
        type="button"
        className="nav-more"
        data-current={onDetail ? "" : undefined}
        aria-expanded={more}
        aria-controls={id}
        onClick={() => setMore((m) => !m)}
      >
        <span className="nav__icon">
          <Ellipsis size={20} strokeWidth={1.9} aria-hidden />
        </span>
        <span className="nav__label">More{onDetail && <span className="sr-only">, on {detailLabel}</span>}</span>
      </button>
      <div className="nav-group nav-group--detail" id={id}>
        <p className="nav-group__label">Behind the plan</p>
        <ul className="nav">
          {PHONE_MORE.map((pid) => link(pid, "phone"))}
          {DETAIL.map((pid) => link(pid))}
        </ul>
      </div>
    </nav>
  );
}
