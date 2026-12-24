import { createContext, useContext, useId, type ReactNode } from "react";

const GroupName = createContext("");

/**
 * A group of choice cards that behave as one native radio group: a fieldset with a (visually hidden)
 * legend, so the browser supplies the single tab stop and the arrow keys. Fill it with `RadioCard`s.
 */
export function RadioGroup({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const name = useId();
  return (
    <GroupName.Provider value={name}>
      <fieldset className={className ? `radio-group ${className}` : "radio-group"}>
        <legend className="sr-only">{label}</legend>
        {children}
      </fieldset>
    </GroupName.Provider>
  );
}

interface RadioCardProps {
  checked: boolean;
  /** Called when the card becomes the chosen one (click, or arrow key landing on it). */
  onSelect?: () => void;
  disabled?: boolean;
  /** What this card holds and how it is laid out; the outline and the picked state are every card's. It is a label around a visually hidden native radio. */
  className: string;
  children: ReactNode;
}

/** One choice card in a `RadioGroup`. Style the chosen state with `[data-checked="true"]`. */
export function RadioCard({ checked, onSelect, disabled, className, children }: RadioCardProps) {
  const name = useContext(GroupName);
  return (
    <label className={`radio-card choice ${className}`} data-checked={checked} data-disabled={disabled === true}>
      <input type="radio" className="sr-only" name={name} checked={checked} disabled={disabled} onChange={() => onSelect?.()} />
      {children}
    </label>
  );
}
