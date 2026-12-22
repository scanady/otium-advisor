import { useState } from "react";
import { A2uiSurface } from "../../components/A2uiSurface";
import { approve } from "../../assistant/approve";
import { setDown } from "../../assistant/client";
import type { Figures } from "../../assistant/impact";
import { applyOps } from "../../assistant/ops";
import type { Proposal } from "../../assistant/types";
import { plural, whenWritten } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import type { Plan } from "@kumiren/engine/plan";
import type { ExploreProps } from "../types";
import { Behind, BehindPart, Suggestion } from "./ItemParts";
import "./Decide.css";
import "./AssistantPage.css";

const ROWS: { label: string; of: (f: Figures) => string }[] = [
  { label: "Freedom date", of: (f) => f.freedom },
  { label: "On your plan", of: (f) => f.onYourPlan },
  { label: "In market runs", of: (f) => f.inMarkets },
  { label: "Saving", of: (f) => f.savingNow },
  { label: "Left for heirs", of: (f) => f.toHeirs },
];

function Card({ proposal, props }: { proposal: Proposal; props: ExploreProps }) {
  const { plan, today, update, openWhatIf, suggestions } = props;
  const [kept, setKept] = useState<boolean[]>(() => proposal.ops.map(() => true));
  const [agreed, setAgreed] = useState<boolean[]>(() => plan.people.map(() => false));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const keptAt = proposal.ops.map((_, i) => i).filter((i) => kept[i]);
  const now = applyOps(plan, proposal.ops);
  // An op is stale when the plan no longer reads the way it did when this was suggested.
  const stale = proposal.saw.map((s, i) => s !== now.saw[i]);
  const changed = suggestions.revision !== null && suggestions.revision !== proposal.basedOn;
  const unfit = new Map(now.problems.map((p) => [p.at, p.why]));
  const everyoneAgrees = agreed.every(Boolean);
  const canApprove = keptAt.length > 0 && everyoneAgrees && keptAt.every((i) => !unfit.has(i)) && !busy;
  const why = keptAt.length === 0 ? "Keep at least one change." : !everyoneAgrees ? `${plan.people.length > 1 ? "Both of you need" : "You need"} to agree.` : null;

  const settle = async (status: "approved" | "declined") => {
    setBusy(true);
    setProblem(null);
    try {
      await setDown(proposal.id, status, note, status === "approved" ? keptAt : undefined);
      if (status === "approved") update((p: Plan) => approve(p, proposal, keptAt, agreed, note, today), { undo: `Made "${proposal.title}" the plan` });
      suggestions.reload();
    } catch (err) {
      setProblem((err as Error).message);
      setBusy(false);
    }
  };

  const skip = new Set(proposal.ops.map((_, i) => i).filter((i) => !kept[i]));
  const meets = proposal.after.meetsBars;

  return (
    <article className="gd-focus sec ast" aria-labelledby={`ast-${proposal.id}`}>
      <header className="ast__head">
        <h2 className="sec__title" id={`ast-${proposal.id}`}>
          {proposal.title}
        </h2>
        <span className="tag">From your assistant</span>
        <span className="ast__when">{whenWritten(new Date(proposal.created).getTime(), today)}</span>
      </header>

      <section aria-label="What was found">
        <p className="ast__said">Your assistant says: {proposal.rationale}</p>
      </section>

      <A2uiSurface proposal={proposal} />

      <Suggestion
        sure={{ kind: "yours", label: "Your call", text: "Your assistant suggested this and Kumiren priced it. It isn't the plan until both of you agree." }}
      >
        {meets ? "Priced on your plan, both bars are met." : proposal.before.meetsBars ? "Priced on your plan, this no longer meets both bars." : "Priced on your plan, this doesn't meet both bars yet."}
      </Suggestion>

      <table className="ast__figs">
        <caption className="ast__cap">
          Priced by Kumiren{changed ? ", on your plan as it was when this was suggested" : ""}
        </caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Figure</span>
            </th>
            <th scope="col">Now</th>
            <th scope="col">With this</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{r.of(proposal.before)}</td>
              <td>{r.of(proposal.after)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {changed && (
        <p className="comment">
          Your plan has changed since this was suggested. Try it in Explore to see it priced on the plan as it is now.
        </p>
      )}

      <fieldset className="ast__ops">
        <legend>Changes ({keptAt.length} of {proposal.ops.length} kept)</legend>
        {proposal.ops.map((_, i) => (
          <label key={i} className="ast__op">
            <input type="checkbox" checked={kept[i]} onChange={(e) => setKept(kept.map((k, j) => (j === i ? e.target.checked : k)))} />
            <span>
              {proposal.text[i]}
              {stale[i] && !unfit.has(i) && <span className="ast__flag"> Was: {proposal.saw[i]}. Now: {now.saw[i]}.</span>}
              {unfit.has(i) && <span className="ast__flag"> {unfit.get(i)}</span>}
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="ast__agree">
        <legend>Agree together</legend>
        {plan.people.map((p, i) => (
          <label key={i} className="ast__op">
            <input type="checkbox" checked={agreed[i]} onChange={(e) => setAgreed(agreed.map((a, j) => (j === i ? e.target.checked : a)))} />
            <span>{nameOf(p, i)} agrees</span>
          </label>
        ))}
      </fieldset>

      <label className="ast__note">
        <span>Add a note (your assistant can read it)</span>
        <textarea value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} />
      </label>

      <div className="ast__actions">
        <button type="button" className={`btn${canApprove ? " btn--primary" : ""}`} disabled={!canApprove} onClick={() => settle("approved")}>
          Make this the plan
        </button>
        {why && <span className="ast__why">{why}</span>}
        <button type="button" className="btn btn--line" disabled={busy || keptAt.length === 0} onClick={() => openWhatIf(applyOps(plan, proposal.ops, skip).plan, decideAssistant)}>
          Try it in Explore
        </button>
        <button type="button" className="btn btn--quiet" disabled={busy} onClick={() => settle("declined")}>
          Not now
        </button>
      </div>
      {problem && (
        <p className="comment" role="alert">
          {problem}
        </p>
      )}

      <Behind>
        <BehindPart title="What changes, in words">
          <ul>
            {proposal.changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </BehindPart>
        <BehindPart title="What it can't see">
          <p>Your assistant read your plan and Kumiren's figures. It doesn't know what you have talked through, and its words above are its own, not Kumiren's.</p>
        </BehindPart>
      </Behind>
    </article>
  );
}

const decideAssistant = "assistant";

/** What an assistant has suggested and is waiting on. Each is priced here and becomes the plan only when everyone in the plan agrees. */
export function AssistantPage(props: ExploreProps) {
  const { pending } = props.suggestions;
  if (pending.length === 0) {
    return (
      <section className="sec">
        <p className="comment">Nothing from your assistant is waiting. When it suggests changes they appear here, priced, and nothing changes until you agree.</p>
        <p className="comment">You can turn assistant access on or off in Settings.</p>
      </section>
    );
  }
  return (
    <div className="stack">
      <p className="comment">
        {pending.length} {plural(pending.length, "suggestion", "suggestions")} waiting. Nothing changes until you agree.
      </p>
      {pending.map((p) => (
        <Card key={p.id} proposal={p} props={props} />
      ))}
    </div>
  );
}
