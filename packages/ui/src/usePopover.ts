import { useEffect, useRef, useState } from "react";

/**
 * A native popover (`popover="auto"`, in the top layer) held beside the button that opens it. The browser does the
 * light dismiss (Escape, a click elsewhere) and gives focus back; this places the card on the preferred side of its
 * button, flips it when there is no room there, keeps it on screen, and follows the button while the page scrolls.
 */
export function usePopover<A extends HTMLElement, C extends HTMLElement>(prefer: "below" | "above" = "below") {
  const anchor = useRef<A>(null);
  const card = useRef<C>(null);
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      const now = (e as ToggleEvent).newState === "open";
      setOpen(now);
      if (now) setOpened(true);
    };
    el.addEventListener("toggle", onToggle);
    return () => el.removeEventListener("toggle", onToggle);
  }, []);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const b = anchor.current?.getBoundingClientRect();
      const c = card.current;
      if (!b || !c) return;
      const gap = 8;
      const edge = 8;
      const w = c.offsetWidth;
      const h = c.offsetHeight;
      const left = Math.min(Math.max(edge, prefer === "below" ? b.left + b.width / 2 - 24 : b.left), window.innerWidth - w - edge);
      const below = b.bottom + gap;
      const above = b.top - gap - h;
      const fitsBelow = below + h <= window.innerHeight - edge;
      const fitsAbove = above >= edge;
      const top = prefer === "below" ? (fitsBelow ? below : fitsAbove ? above : null) : fitsAbove ? above : fitsBelow ? below : null;
      c.style.left = `${left}px`;
      c.style.top = `${top ?? Math.max(edge, window.innerHeight - h - edge)}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const grows = new ResizeObserver(place);
    if (card.current) grows.observe(card.current);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      grows.disconnect();
    };
  }, [open, prefer]);

  return { anchor, card, open, opened };
}
