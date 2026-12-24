import { lawNotice } from "../lawNotice";
import { Fold } from "@kumiren/ui/Fold";
import type { Plan } from "@kumiren/engine/plan";
import "./LawNote.css";

/**
 * Which year's tax law the plan uses, with its sources behind an expander, and an amber warning
 * in its place once the rules are older than the year it is now. `quiet` says nothing while the
 * rules are current (the check-in only speaks up when something has changed).
 */
export function LawNote({ plan, today, quiet = false }: { plan: Pick<Plan, "tax">; today: Date; quiet?: boolean }) {
  const law = lawNotice(today, plan);
  if (quiet && !law.stale) return null;
  const lines = [law.federal, ...law.states];
  const warn = lines.filter((l) => l.stale);
  const shown = quiet ? warn : lines;
  const sources = lines.flatMap((l) => l.sources);
  return (
    <div className="law">
      {shown.map((l, i) => (
        <p key={i} className={l.stale ? "law--stale" : undefined}>
          {l.text}
        </p>
      ))}
      {!quiet && sources.length > 0 && (
        <Fold className="law__sources" small label="Where these rules come from">
          <ul>
            {sources.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Fold>
      )}
    </div>
  );
}
