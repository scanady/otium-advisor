import { DESIGN, otherKinds } from "@kumiren/engine/estateAdvice";
import { asides, compare, DESIGNS, type Mark } from "@kumiren/engine/estateNext";
import { isSigned } from "@kumiren/engine/estateSteps";
import type { Design } from "@kumiren/engine/estatePlan";
import { livesTo, usualLife } from "@kumiren/engine/estateLife";
import { Check, CircleAlert, X } from "lucide-react";
import { useMemo } from "react";
import { NextPage, NotYet } from "./parts";
import { Fold } from "@kumiren/ui/Fold";
import { Scene } from "@kumiren/ui/Scene";
import { setPlan, type PlanProps } from "./view";

const MARK: Record<Mark, { icon: typeof Check; says: string }> = { good: { icon: Check, says: "Good" }, check: { icon: CircleAlert, says: "Look at this" }, costs: { icon: X, says: "Costs you" } };

/** The recommendation: what to have, why, what would change it, and the others beside it. */
export function Advice(props: PlanProps) {
  const { view, doc, update } = props;
  const { s, advice, plan } = view;
  const rows = useMemo(() => (advice ? compare(s, doc.estate, advice.design) : []), [advice, s, doc.estate]);
  if (!advice) return <NotYet opening title="Our advice" holds="What kind of plan you need, why, and how it compares with the others." view={view} />;
  const order = [advice.design, ...DESIGNS.filter((d) => d !== advice.design)];
  const life = usualLife(s);
  const signed = plan.design === advice.design && isSigned(s, doc.estate, advice.design);
  /** The kind they went with, once they have. */
  const kept = plan.design !== null && plan.agreed.includes("advice") ? plan.design : null;
  const choose = (design: Design) => {
    // Changing kind changes what follows, so those pages are gone through again; choosing the same one keeps them.
    setPlan(update, { design, agreed: [...new Set([...(plan.design === null || plan.design === design ? plan.agreed : []), "matters", "advice"])] });
    location.hash = "#/plan";
  };
  return (
    <div className="stack">
      <section className="sky es-verdict">
        <Scene />
        <p className="sky__kind">{signed ? "You've signed this. Our advice" : "Our advice"}{s.two ? ` for ${s.people[0].name} and ${s.people[1].name}` : ""}</p>
        <h1 className="sky__title">{advice.headline}</h1>
        <p>{advice.summary}</p>
        {kept === null && (
          <button type="button" className="btn es-verdict__go" onClick={() => choose(advice.design)}>
            Go with this
          </button>
        )}
      </section>
      <div className="es-split">
        <section className="sec" aria-label="Why this one">
          <h2 className="sec__title">Why this one</h2>
          <ul className="es-bullets">
            {advice.why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
        <section className="sec" aria-label="What would change our advice">
          <h2 className="sec__title">What would change it</h2>
          <p>
            <b>{advice.sure === "clear" ? "A clear call." : "A close call."}</b> {advice.turn}
          </p>
          {asides(s, doc.estate, advice.design).map((a) => (
            <p key={a} className="es-note">
              {a}
            </p>
          ))}
        </section>
      </div>
      <section className="sec" aria-label="Next to the alternatives">
        <h2 className="sec__title">Next to the alternatives</h2>
        <p className="es-note">
          The same life on each{s.money?.own ? ", from your freedom plan" : ""}: {livesTo(s, life)}, unless a row says otherwise.{" "}
          <a className="link" href="#/try">
            Try another life
          </a>
        </p>
        <div className="es-compare" role="table" aria-label="The three kinds of plan">
          <div role="row" className="es-compare__head">
            <span role="columnheader" className="sr-only">
              About
            </span>
            {order.map((d) => (
              <div role="columnheader" key={d} data-on={d === advice.design}>
                {kept === d ? <span className="es-tag">Your plan</span> : d === advice.design && <span className="es-tag">Suggested</span>}
                <b>{DESIGN[d].name}</b>
                <small>{DESIGN[d].type}</small>
              </div>
            ))}
          </div>
          {rows.map((r) => (
            <div role="row" key={r.about}>
              <div role="rowheader">{r.about}</div>
              {order.map((d) => {
                const { mark, text } = r.says[d];
                const Icon = MARK[mark].icon;
                return (
                  <div role="cell" key={d} data-on={d === advice.design} data-name={DESIGN[d].name}>
                    <span className={`es-mark es-mark--${mark}`}>
                      <Icon size={16} strokeWidth={2.6} aria-label={MARK[mark].says} />
                      <span>{text}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
          <div role="row" className="es-compare__foot">
            <span role="cell" />
            {order.map((d) => (
              <div role="cell" key={d} data-on={d === advice.design} data-name={DESIGN[d].name}>
                {d === kept ? (
                  <span className="es-note">You've gone with this</span>
                ) : (
                  <button type="button" className="btn btn--line" aria-label={`Go with ${DESIGN[d].name.toLowerCase()}`} onClick={() => choose(d)}>
                    {d === advice.design ? "Go with this" : "Use this instead"}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <Fold label="Other kinds of trust we looked at">
        <table className="es-kinds">
          <thead>
            <tr>
              <th scope="col">Kind of trust</th>
              <th scope="col">Is it for you?</th>
            </tr>
          </thead>
          <tbody>
            {otherKinds(s).map((k) => (
              <tr key={k.name}>
                <th scope="row">{k.name}</th>
                <td>{k.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </Fold>
      </section>
      {kept !== null && <NextPage {...props} from="advice" />}
    </div>
  );
}
