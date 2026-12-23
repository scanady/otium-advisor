import { heirWords, termOf } from "@kumiren/engine/estateAdvice";
import type { Term, TermGroup } from "@kumiren/engine/estateAdvice";
import { live, usualLife } from "@kumiren/engine/estateLife";
import { estimate, fundedPercent } from "@kumiren/engine/format";
import { Field, NumberField } from "@kumiren/ui/fields";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { listed } from "./model";
import { Choices, Head, NotYet, SoFar } from "./parts";
import { agree, cap, setPlan, type PlanProps } from "./view";

/** What a choice does, where the figures can say. */
function effectOf(t: Term, value: string, { view, doc }: PlanProps): string | undefined {
  const { s, design } = view;
  if (t.id !== "gift" && t.id !== "keepFor" && t.id !== "pay") return undefined;
  if (t.id === "pay" && value === "none") return "Our figures assume what they ask for comes to about 4% a year.";
  const usual = usualLife(s);
  // Beside a freedom plan, a gift is judged where it hurts most: a first death next year, with the rest of a life to pay for.
  const soon = t.id === "gift" && s.money?.own === true;
  const r = live(s, doc.estate, design, soon ? { ...usual, y1: 1 } : usual, { [t.id]: Number(value) });
  if (soon && r.core !== null) {
    const [dies, stays] = [s.people.find((p) => p.id === usual.first), s.people.find((p) => p.id !== usual.first)];
    return `If ${dies?.name} died next year: ${r.gift > 0 ? `about ${estimate(r.gift)} for them then, and ` : ""}${stays?.name}'s freedom ${fundedPercent(r.core)} funded.`;
  }
  if (t.id === "gift") return `${r.gift > 0 ? `About ${estimate(r.gift)} in all. ` : ""}${r.ranOut !== null ? "Whoever is left runs out of savings." : `Whoever is left still has ${estimate(r.savings)} in savings at the end.`}`;
  if (t.id === "keepFor") return r.fund > 0 ? `Takes about ${estimate(r.fund)}.` : "Takes nothing.";
  return `About ${estimate(r.passed * (Number(value) / 100))} a year between them. ${estimate(r.atEnd)} is left 30 years later.`;
}

const GROUPS: { id: TermGroup }[] = [{ id: "first" }, { id: "shares" }, { id: "place" }, { id: "later" }];

/** The instructions someone will follow when they can't be asked. */
export function Terms(props: PlanProps & { at: string | null }) {
  const { view, doc, update, at } = props;
  const { s, plan, trust, terms, design } = view;
  const [open, setOpen] = useState<string | null>(at);
  if (view.blocked) return <NotYet title="The terms" view={view} />;
  const next = () => agree(props, "terms", "#/try");
  if (!trust) {
    const who = [view.who("first"), view.who("next")].filter(Boolean).join(", then ");
    const rows: [boolean, string, string][] = [
      [true, "Who gets what", `${s.two ? "Each other, then " : ""}${heirWords(s)}. If someone has died, their children.`],
      [true, "Who settles it", who ? `${cap(who)}.` : "Whoever you choose."],
      [false, "Rules for a place you share", "Once they own it, it's up to them."],
      [false, "Protection from a divorce or a lawsuit", "It's theirs, and so are their problems."],
      ...(s.two ? [[false, "What the other does later", "Whoever is left can change their will."] as [boolean, string, string]] : []),
      [false, "Help if you're ill", "That needs powers of attorney."],
    ];
    return (
      <div className="stack">
        <Head title="What a will can say">Who gets what, and who is in charge. After that, it's finished.</Head>
        <section className="sec" aria-label="What a will can and can't do">
          <ul className="es-rows">
            {rows.map(([can, what, says]) => (
              <li className="es-row es-can" key={what}>
                <span className={`es-mark es-mark--${can ? "good" : "costs"}`}>{can ? <Check size={18} strokeWidth={2.6} aria-label="It can" /> : <X size={18} strokeWidth={2.6} aria-label="It can't" />}</span>
                <div>
                  <b>{what}</b>
                  <p>{says}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="es-foot-row">
            <button type="button" className="btn" onClick={next}>
              That's enough{s.two ? " for us" : ""}
            </button>
            <a className="link" href="#/advice">
              One of these matters: compare again
            </a>
          </div>
        </section>
      </div>
    );
  }
  const life = usualLife(s);
  const grown = s.heirs.filter((h) => !h.charity && !h.benefits && h.age !== null);
  const last = Number((terms.find((t) => t.id === "ages") ? termOf(terms.find((t) => t.id === "ages")!, doc.estate).value : "0").split(",").pop());
  return (
    <div className="stack">
      <Head title="The terms">The instructions someone will follow when you can't be asked. We've filled in what we'd suggest.</Head>
      <div className="es-split">
        <section className="sec" aria-label="Each term">
          {GROUPS.map((g) => ({ ...g, terms: terms.filter((t) => t.group === g.id) })).filter((g) => g.terms.length > 0).map((g) => (
          <div key={g.id} className="es-group">
          <h2 className="es-block__title">{g.id === "first" ? "When the first of you dies" : g.id === "shares" ? (s.heirs.length > 1 ? (design === "long" ? "Each person's trust" : "Each person's share") : "What they get") : g.id === "place" ? cap(s.place?.label ?? "") : "Later on"}</h2>
          {g.id === "shares" && design === "long" && <p className="es-note">Whoever runs a trust is called the trustee. It's really separate jobs: paying people, investing the money and doing the paperwork. You can give {listed(s.heirs.filter((h) => !h.benefits).map((h) => h.name)) || "them"} some of them and still keep it protected.</p>}
          <ul className="es-rows">
            {g.terms.map((t) => {
              const now = termOf(t, doc.estate);
              const isOpen = open === t.id;
              return (
                <li key={t.id} className="es-term">
                  <button type="button" className="es-term__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
                    <span>
                      <small>{t.title}</small>
                      <b>{now.label}</b>
                    </span>
                    <span className={`es-tag${now.value === t.suggested ? "" : " es-tag--yours"}`}>{now.value === t.suggested ? "Suggested" : "Your choice"}</span>
                    <span className="es-term__do">{isOpen ? "Close" : "Change"}</span>
                  </button>
                  {isOpen && (
                    <div className="es-term__body">
                      <p>{t.question}</p>
                      {t.id === "keepFor" && s.place && (
                        <Field label={`What ${s.place.called} costs a year`} hint={plan.upkeep === null ? (s.money?.own && s.money.plan.goals.some((g) => `asset:${g.asset}` === s.place!.key && g.frequency === "recurring") ? "From your freedom plan." : "Taxes, insurance and repairs. We've assumed 3% of its value until you say.") : "Taxes, insurance and repairs."}>
                          <NumberField kind="money" value={s.upkeep} onChange={(upkeep) => setPlan(update, { upkeep })} />
                        </Field>
                      )}
                      <Choices label={t.question} value={now.value} options={t.options.map((o) => ({ ...o, suggested: o.value === t.suggested, effect: effectOf(t, o.value, props) }))} onPick={(v) => { const { [t.id]: _was, ...rest } = plan.terms; setPlan(update, { terms: v === t.suggested ? rest : { ...rest, [t.id]: v } }); }} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          </div>
          ))}
          {design === "stage" && grown.length > 0 && grown.every((h) => h.age! + life.y2 >= last) && (
            <p className="es-callout">
              <b>Worth knowing:</b> if you live a long life, {listed(grown.map((h) => `${h.name} would be ${h.age! + life.y2}`))} by then. The ages above would be long past, and they'd own it all on the first day. To protect it then too, look at{" "}
              <a className="link" href="#/advice">
                the trust that carries on
              </a>
              .
            </p>
          )}
          <div className="es-foot-row">
            <button type="button" className="btn" onClick={next}>
              These sound like {s.two ? "us" : "me"}
            </button>
          </div>
        </section>
        <SoFar {...props} />
      </div>
    </div>
  );
}
