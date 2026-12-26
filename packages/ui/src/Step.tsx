import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import "./Step.css";

/** One thing to carry out: a row that says what, who and when, and opens in place on how. On paper every one shows how. */
export function StepRow({ id, text, tag, who, when, open, onToggle, paper, children }: { id: string; text: string; tag?: ReactNode; who?: string; when?: string; open: boolean; onToggle: () => void; /** What prints while it is closed. */ paper?: ReactNode; children: ReactNode }) {
  return (
    <div data-step={id}>
      <button type="button" className="item__head" aria-expanded={open} onClick={onToggle}>
        <span className="item__name">
          <b>
            {text} {tag}
          </b>
        </span>
        <span className="item__value step__when">
          {who && <span>{who}</span>}
          {when && <small>{when}</small>}
        </span>
        <ChevronDown size={18} aria-hidden />
      </button>
      {open ? <div className="item__body step">{children}</div> : paper && <div className="step step--print">{paper}</div>}
    </div>
  );
}

/** What to do, in order, and what shows it is done. */
export const StepHow = ({ how, proof }: { how: string[]; proof: string }) => (
  <>
    <ol className="step__how">
      {how.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ol>
    <p className="step__proof">
      <b>Done when:</b> {proof}
    </p>
  </>
);
