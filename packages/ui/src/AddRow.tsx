import { Plus, type LucideIcon } from "lucide-react";
import "./AddRow.css";

export interface AddOption {
  key: string;
  label: string;
  /** The button's accessible name; defaults to "Add <label>". */
  name?: string;
  title?: string;
  icon?: LucideIcon;
  onAdd: () => void;
}

/** The one way to add to a list: the last row of the list it adds to, a label and a choice of what to add. */
export function AddRow({ label, options }: { label: string; options: AddOption[] }) {
  return (
    <div className="addrow" role="group" aria-label={label}>
      <span className="addrow__label" aria-hidden>
        <Plus size={15} strokeWidth={2.2} />
        {label}
      </span>
      {options.map(({ key, label: text, name, title, icon: Icon, onAdd }) => (
        <button key={key} type="button" className="addrow__btn" aria-label={name ?? `Add ${text}`} title={title} onClick={onAdd}>
          {Icon && <Icon size={14} strokeWidth={2} aria-hidden />}
          {text}
        </button>
      ))}
    </div>
  );
}
