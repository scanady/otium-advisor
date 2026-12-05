import type { KeyboardEvent } from "react";
import "./FindField.css";

/** Does a name match what was typed? Case and surrounding spaces don't matter. */
export const matchesFind = (name: string, query: string) => name.toLowerCase().includes(query.trim().toLowerCase());

/**
 * "Find a goal" / "Find an account": a text field above a long list that narrows it by name as you type. It says when
 * nothing matches and offers the way back; the list's own add row is not part of it and stays.
 */
export function FindField({ label, nouns, value, onChange, none }: { label: string; nouns: string; value: string; onChange: (next: string) => void; none: boolean }) {
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && value) {
      e.preventDefault();
      onChange("");
    }
  };
  return (
    <div className="find">
      <label className="find__field">
        <span className="find__label">{label}</span>
        <input type="text" className="text-input find__input" value={value} placeholder="Type part of a name" autoComplete="off" onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} />
      </label>
      {value && (
        <button type="button" className="link find__clear" onClick={() => onChange("")}>
          Clear the search
        </button>
      )}
      <p className="find__none" role="status">
        {none ? `No ${nouns} match “${value.trim()}”.` : ""}
      </p>
    </div>
  );
}
