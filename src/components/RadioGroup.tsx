import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

const RADIOS = '[role="radio"]:not(:disabled)';

/**
 * A group of choice cards that behave as one radio group: a single tab stop (the chosen card, or the
 * first), arrow keys move the choice, Home and End jump to the ends. Each card is a
 * `<button role="radio" aria-checked>` that picks itself on click.
 */
export function RadioGroup({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // Roving tabindex: the cards' own markup says what is checked; this sets which one Tab reaches.
  useLayoutEffect(() => {
    const radios = Array.from(ref.current?.querySelectorAll<HTMLElement>(RADIOS) ?? []);
    const stop = radios.find((r) => r.getAttribute("aria-checked") === "true") ?? radios[0];
    for (const r of radios) r.tabIndex = r === stop ? 0 : -1;
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const radios = Array.from(ref.current?.querySelectorAll<HTMLElement>(RADIOS) ?? []);
    const at = radios.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? radios.length - 1 : step ? (at + step + radios.length) % radios.length : -1;
    if (to < 0) return;
    e.preventDefault();
    radios[to].focus();
    radios[to].click();
  };

  return (
    <div ref={ref} className={className} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}
