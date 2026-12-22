import "./Switch.css";

/** An on/off switch. `label` names it for screen readers; the visible text sits beside it. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch__track" aria-hidden />
    </span>
  );
}
