import { heirWords, termOf } from "@kumiren/engine/estateAdvice";
import type { Term, TermGroup } from "@kumiren/engine/estateAdvice";
import { live, usualLife } from "@kumiren/engine/estateLife";
import { estimate, fundedPercent } from "@kumiren/engine/format";
import { Field, NumberField } from "@kumiren/ui/fields";
import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useState } from "react";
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
  const run = (first: string) => live(s, doc.estate, design, soon ? { ...usual, first, y1: 1, y2: Math.max(2, first === usual.first ? usual.y2 : usual.y1) } : usual, { [t.id]: Number(value) });
  // Whichever of them it would leave worse off: a gift has to be affordable either way.
  const r = soon ? s.people.map((p) => run(p.id)).sort((a, b) => (a.core ?? 1) - (b.core ?? 1))[0] : run(usual.first);
  if (soon && r.core !== null) {
    const [dies, stays] = [s.people.find((p) => p.id === r.life.first), s.people.find((p) => p.id !== r.life.first)];
    const apart = s.heirs.filter((h) => h.benefits).map((h) => h.name);
    return `If ${dies?.name} died next year, the harder of the two: ${r.gift > 0 ? `about ${estimate(r.gift)} for the family then${apart.length ? ` (${listed(apart)}'s part in the special needs trust)` : ""}, and ` : ""}${stays?.name}'s freedom ${fundedPercent(r.core)} funded.`;
  }
  if (t.id === "gift") return `${r.gift > 0 ? `About ${estimate(r.gift)} in all. ` : ""}${r.ranOut !== null ? "Whoever is left runs out of savings." : `Whoever is left still has ${estimate(r.savings)} in savings at the end.`}`;
  if (t.id === "keepFor") return r.fund > 0 ? `Takes about ${estimate(r.fund)}.` : "Takes nothing.";
  return `About ${estimate(r.passed * (Number(value) / 100))} a year between them. ${estimate(r.atEnd)} is left 30 years later.`;
}

const GROUPS: { id: TermGroup }[] = [{ id: "first" }, { id: "shares" }, { id: "place" }, { id: "later" }];

/** The few that decide most: who is protected, from what, and how they live on it. */
const KEY: readonly string[] = ["special", "first", "ages", "pay", "extra", "keepFor"];

/** The instructions someone will follow when they can't be asked. */
export function Terms(props: PlanProps & { at: string | null }) {
  const { view, doc, update, at } = props;
  const { s, plan, trust, terms, design } = view;
  const [open, setOpen] = useState<string | null>(at);
  const [parts, setParts] = useState<Partial<Record<TermGroup, boolean>>>({});
  // An address that names a term opens it, from wherever they are.
  useEffect(() => {
    if (at !== null) setOpen(at);
  }, [at]);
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
          {[true, false].map((side) => (
            <div key={String(side)} className="es-group">
              <h2 className="es-block__title">{side ? "What it does" : `What ${s.two ? "simple wills like these won't" : "a simple will like this won't"} do`}</h2>
              <ul className="es-rows">
                {rows.filter(([can]) => can === side).map(([can, what, says]) => (
                  <li className="es-row es-can" key={what}>
                    <span className={`es-mark es-mark--${can ? "good" : "costs"}`}>{can ? <Check size={18} strokeWidth={2.6} aria-label="It does" /> : <X size={18} strokeWidth={2.6} aria-label="It doesn't" />}</span>
                    <div>
                      <b>{what}</b>
                      <p>{says}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="es-note">A will can also set up a trust when you die, which could do some of these. Ask the attorney if you want that.</p>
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
  const changed = (t: Term) => termOf(t, doc.estate).value !== t.suggested;
  const key = terms.filter((t) => KEY.includes(t.id));
  const yours = terms.filter(changed).length;
  const TITLE: Record<TermGroup, string> = { first: "When the first of you dies", shares: s.heirs.length > 1 ? (design === "long" ? "Each person's trust" : "Each person's share") : "What they get", place: cap(s.place?.label ?? ""), later: "Later on" };
  const groups = GROUPS.map((g) => ({ ...g, title: TITLE[g.id], terms: terms.filter((t) => t.group === g.id && !KEY.includes(t.id)) })).filter((g) => g.terms.length > 0);
  const row = (t: Term) => {
    const now = termOf(t, doc.estate);
    const chosen = t.options.find((o) => o.value === now.value);
    const isOpen = open === t.id;
    return (
      <li key={t.id} className="es-term">
        <button type="button" className="es-term__head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t.id)}>
          <span>
            <small>{t.title}</small>
            <b>{now.label}</b>
            {!isOpen && chosen?.why && <span className={chosen.warn ? "es-term__why es-warn" : "es-term__why"}>{chosen.why}</span>}
          </span>
          {changed(t) && <span className="es-tag es-tag--yours">Your choice</span>}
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
  };
  const life = usualLife(s);
  const grown = s.heirs.filter((h) => !h.charity && !h.benefits && h.age !== null);
  const last = Number((terms.find((t) => t.id === "ages") ? termOf(terms.find((t) => t.id === "ages")!, doc.estate).value : "0").split(",").pop());
  return (
    <div className="stack">
      <Head title="The terms">The instructions someone will follow when you can't be asked. Each starts as we'd suggest.</Head>
      <div className="es-split">
        <section className="sec" aria-label="Each term">
          <h2 className="es-block__title">The main decisions</h2>
          <ul className="es-rows es-terms__key">{key.map(row)}</ul>
          <h2 className="es-block__title es-terms__rest">The rest</h2>
          <p className="es-note">{yours === 0 ? "All as we'd suggest. Open any part to read it or change it." : `You've changed ${yours} of the ${terms.length}. The others are as we'd suggest.`}</p>
          <ol className="es-stages es-terms__folds">
            {groups.map((g) => {
              const isOpen = parts[g.id] ?? g.terms.some((t) => t.id === open);
              const mine = g.terms.filter(changed).length;
              return (
                <li key={g.id} className="es-stage" data-open={isOpen}>
                  <h3>
                    <button type="button" className="es-stage__head" aria-expanded={isOpen} onClick={() => setParts((was) => ({ ...was, [g.id]: !isOpen }))}>
                      <span>{g.title}</span>
                      <small>{mine > 0 ? `${mine} of ${g.terms.length} changed` : `${g.terms.length} as suggested`}</small>
                      <ChevronDown size={18} aria-hidden />
                    </button>
                  </h3>
                  <div className="es-stage__body">
                    {g.id === "shares" && design === "long" && <p className="es-note">Whoever runs a trust is called the trustee. It's really separate jobs: paying people, investing the money and doing the paperwork. You can give {listed(s.heirs.filter((h) => !h.benefits).map((h) => h.name)) || "them"} some of them and still keep it protected.</p>}
                    <ul className="es-rows">{g.terms.map(row)}</ul>
                  </div>
                </li>
              );
            })}
          </ol>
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
              {yours === 0 ? "Go with these" : `Go with ${s.two ? "our" : "my"} choices`}
            </button>
          </div>
        </section>
        <SoFar {...props} />
      </div>
    </div>
  );
}
