import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Something that opens in place: its title at the left, a short note and a chevron at the right, the whole row opening
 * it. Blue words are for going somewhere, so a fold is never blue. `small` is for one inside a row of something else.
 */
export function Fold({ label, note, open, small, className, children }: { label: ReactNode; note?: ReactNode; open?: boolean; small?: boolean; className?: string; children: ReactNode }) {
  return (
    <details className={`fold${small ? " fold--small" : ""}${className ? ` ${className}` : ""}`} open={open}>
      <summary>
        <span>{label}</span>
        {note && <small>{note}</small>}
        <ChevronDown size={18} aria-hidden />
      </summary>
      {children}
    </details>
  );
}
