import type { ReactNode } from "react";
import "./NextStep.css";

/** The one thing to do next on a page: what it is, one line on why, and the page's one blue button. Never two on a screen. */
export function NextStep({ who, kicker, title, says, href, cta, quiet }: { /** Who it is from, as an avatar. */ who?: ReactNode; kicker?: string; title: string; says?: ReactNode; href: string; cta: string; /** Something else on the page has the blue button. */ quiet?: boolean }) {
  return (
    <div className={`next${who ? "" : " next--plain"}`}>
      {who}
      <div className="next__text">
        {kicker && <small>{kicker}</small>}
        <b>{title}</b>
        {says && <span>{says}</span>}
      </div>
      <a className={quiet ? "btn btn--line" : "btn"} href={href}>
        {cta}
      </a>
    </div>
  );
}

/** Its shape while it is worked out, so nothing below it moves. */
export const NextStepWait = ({ children }: { children: ReactNode }) => (
  <p className="note next next--wait" role="status">
    {children}
  </p>
);
