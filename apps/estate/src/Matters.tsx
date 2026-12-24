import { AIMS, DESIGN, MATTER } from "@kumiren/engine/estateAdvice";
import { keepable, MATTERS, type Aim } from "@kumiren/engine/estatePlan";
import { Field, Segmented } from "@kumiren/ui/fields";
import { choices, namer, type PageProps } from "./model";
import { Choices, Head, NextPage } from "./parts";
import { RuleEditor } from "./RuleEditor";
import { heirsOf, setPlan, type PlanProps } from "./view";

/** What the plan is for. The same questions as a step of set-up and on their own page. */
export function MattersFields(props: PlanProps) {
  const { doc, update, view } = props;
  const { s, plan } = view;
  const name = namer(doc);
  const candidates = keepable([...s.things, ...s.planned]);
  const children = doc.estate.relatives.some((r) => r.relation === "child");
  return (
    <>
      <section className="es-block" aria-label="What should the money do?">
        <h2 className="es-block__title">What should the money do once {s.two ? "you're both" : "you're"} gone?</h2>
        <p className="es-note">This decides most of the plan, including whether you need a trust at all.</p>
        <Choices<Aim> label="What should the money do?" value={plan.aim} options={(Object.keys(AIMS) as Aim[]).map((value) => ({ value, label: AIMS[value].label, why: AIMS[value].means }))} onPick={(aim) => setPlan(update, { aim, design: null, agreed: [] })} />
      </section>
      <section className="es-block" aria-label="Who it goes to">
        <h2 className="es-block__title">Who should it go to in the end?</h2>
        <RuleEditor rule={heirsOf(doc)} options={choices(doc, doc.household.people.map((p) => p.id), false)} shortcuts={[]} name={name} last onChange={(heirs) => setPlan(update, { heirs })} />
        {s.two && children && (
          <div className="field">
            <span className="field__label">Does either of you have children from another relationship?</span>
            <Segmented label="Children from another relationship?" value={plan.blended === null ? null : plan.blended ? "yes" : "no"} options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} onChange={(v) => setPlan(update, { blended: v === "yes" })} />
          </div>
        )}
      </section>
      <section className="es-block" aria-label="What matters most">
        <h2 className="es-block__title">What matters most along the way?</h2>
        <p className="es-note">{s.two ? "Up to three each. Choose on your own first: where you differ is worth talking about." : "Up to three."}</p>
        {s.people.map((p) => {
          const mine = plan.matters[p.id] ?? [];
          return (
            <fieldset className="es-side" key={p.id}>
              <legend>{s.two ? p.name : "Your priorities"}</legend>
              <div className="chips">
                {MATTERS.filter((m) => (s.two || m !== "secure") && (m !== "keep" || candidates.length > 0)).map((m) => {
                  const on = mine.includes(m);
                  return (
                    <label key={m} className="chip" data-checked={on} data-disabled={!on && mine.length >= 3}>
                      <input type="checkbox" className="sr-only" checked={on} disabled={!on && mine.length >= 3} onChange={() => setPlan(update, { matters: { ...plan.matters, [p.id]: on ? mine.filter((x) => x !== m) : [...mine, m] } })} />
                      {MATTER[m]}
                    </label>
                  );
                })}
              </div>
              <Field label={s.two ? `What worries ${p.name} most?` : "What worries you most?"}>
                <textarea className="text-input own-words" rows={2} value={plan.worries[p.id] ?? ""} onChange={(e) => setPlan(update, { worries: { ...plan.worries, [p.id]: e.target.value } })} />
              </Field>
            </fieldset>
          );
        })}
        {s.place && candidates.length > 1 && (
          <Field label="Which one stays in the family?">
            <select value={s.place.key} onChange={(e) => setPlan(update, { keep: e.target.value })}>
              {candidates.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                  {s.planned.includes(t) ? " (planned)" : ""}
                </option>
              ))}
            </select>
          </Field>
        )}
      </section>
    </>
  );
}

/** What this points to, following each answer. */
export function PointsTo({ view }: Pick<PlanProps, "view">) {
  const { advice, blocked } = view;
  return (
    <section className="sec es-next" aria-label="What we suggest so far" aria-live="polite">
      <span className="es-tag">{advice ? "We suggest" : "Nothing to suggest yet"}</span>
      {advice ? (
        <>
          <h2 className="es-next__title">{DESIGN[advice.design].name}</h2>
          <p>{advice.why[0]}</p>
        </>
      ) : (
        <p>{blocked?.why}</p>
      )}
    </section>
  );
}

export function Matters(props: PlanProps & PageProps) {
  return (
    <div className="stack">
      <Head title="What matters">Everything Kumiren suggests comes back to these answers. Change one and the advice follows.</Head>
      <div className="es-split">
        <div className="sec es-blocks">
          <MattersFields {...props} />
        </div>
        <PointsTo {...props} />
      </div>
      {props.view.advice && <NextPage {...props} from="matters" />}
    </div>
  );
}
