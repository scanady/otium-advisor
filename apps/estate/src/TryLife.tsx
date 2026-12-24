import { DESIGN, termOf } from "@kumiren/engine/estateAdvice";
import { CARE_A_YEAR, live, livesTo, usualLife, type Life, type Outcome, type Tried } from "@kumiren/engine/estateLife";
import { answerOf, DESIGNS } from "@kumiren/engine/estateNext";
import { estimate, fundedPercent, percent, plural } from "@kumiren/engine/format";
import { Segmented } from "@kumiren/ui/fields";
import { useMemo, useState, type CSSProperties } from "react";
import { LifeChart } from "./LifeChart";
import { Fold } from "@kumiren/ui/Fold";
import { Head, NextPage, NotYet, Warn } from "./parts";
import { setPlan, type PlanProps } from "./view";

function Slide({ label, says, min, max, step, value, onChange }: { label: string; says: string; min: number; max: number; step: number; value: number; onChange: (n: number) => void }) {
  return (
    <label className="es-slide">
      <span>{label}</span>
      <b className="num">{says}</b>
      <span className="slider" style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}>
        <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={says} onChange={(e) => onChange(Number(e.target.value))} />
      </span>
    </label>
  );
}

const TRIED = ["gift", "keepFor", "pay"] as const;

/** A life tried on the plan, and on the other two. Nothing is saved until a term is taken into the plan. */
export function TryLife(props: PlanProps) {
  const { view, doc, update } = props;
  const { s, design, trust, terms, plan } = view;
  const planned = s.money?.own === true;
  const usual = useMemo(() => usualLife(s), [s]);
  const [life, setLife] = useState<Life>(usual);
  const [tried, setTried] = useState<Tried>({});
  const runs = useMemo(() => (view.blocked ? null : (Object.fromEntries(DESIGNS.map((d) => [d, live(s, doc.estate, d, life, tried)])) as Record<(typeof DESIGNS)[number], Outcome>)), [view.blocked, s, doc.estate, life, tried]);
  const before = useMemo(() => (view.blocked ? null : live(s, doc.estate, design, usual)), [view.blocked, s, doc.estate, design, usual]);
  if (!runs || !before) return <NotYet title="What if" holds="Try a long life, a new marriage or a divorce on the plan, and see if it holds." view={view} />;
  const now = runs[design];
  const first = s.people.find((p) => p.id === life.first)!;
  const left = s.people.find((p) => p.id !== life.first) ?? null;
  const people = s.heirs.filter((h) => !h.charity);
  const splits = people.filter((h) => !h.benefits).sort((a, b) => (a.age ?? 99) - (b.age ?? 99))[0];
  /** How long someone is assumed to live, in years from now. */
  const longest = (id: string) => (id === usual.first ? usual.y1 : usual.y2);
  const set = (patch: Partial<Life>) => setLife((l) => ({ ...l, ...patch }));
  const agreed = (id: (typeof TRIED)[number]) => { const t = terms.find((x) => x.id === id); const n = t ? Number(termOf(t, doc.estate).value) : NaN; return Number.isFinite(n) ? n : null; };
  const value = (id: (typeof TRIED)[number]) => tried[id] ?? agreed(id) ?? 0;
  const changed = TRIED.filter((id) => agreed(id) !== null && tried[id] !== undefined && tried[id] !== agreed(id));
  const isUsual = JSON.stringify(life) === JSON.stringify(usual) && changed.length === 0;
  const others = people.filter((h) => !h.benefits);
  const who = others.length ? others : people;
  const each = (r: Outcome) => (who.length === 0 ? r.passed : r.gets.filter((g) => who.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0) / who.length);
  const savings = (r: Outcome) => (r.ranOut !== null ? `Run out in ${r.ranOut} ${plural(r.ranOut, "year", "years")}` : `${estimate(r.savings)} left`);
  const helped = plan.terms.special === "same" ? [] : people.filter((h) => h.benefits);
  const sumOf = (r: Outcome, of: typeof people) => r.gets.filter((g) => of.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0);
  /** A kept place is held apart, so a share says whether it counts it: the figures are compared side by side. */
  const withPlace = (r: Outcome) => (!s.place || r.place === 0 || r.placeLost ? "" : r.kept ? `, plus ${s.place.called}` : `, ${s.place.called} included`);
  const gets = (r: Outcome) => (each(r) < 1 ? "Nothing" : `${estimate(each(r))}${r.inTrust - sumOf(r, helped) > sumOf(r, who) / 2 ? " in trust" : " outright"}${withPlace(r)}`);
  const place = (r: Outcome) => (r.place === 0 ? "Not yours by then" : r.placeLost ? "Could be lost" : !r.kept ? (people.length > 1 ? "Any of them can force a sale" : "Theirs to sell") : r.fundYears >= 30 ? "Kept, paid for 30 years" : r.fundYears > 0 ? `Kept, paid for ${r.fundYears} years` : "Kept, with nothing set aside");
  const lost = (r: Outcome) => (r.lostAgain + r.lostSplit > 1 ? `Up to ${estimate(r.lostAgain + r.lostSplit)}${r.lostAgain > 1 ? "" : ", if it's mixed with shared money"}` : r.passed < 1 ? "Nothing left to reach" : "Much harder to reach, in trust");
  /** The facts of a life, the same ones for this life, the plan's, and each kind of plan. */
  const facts: { label: string; of: (r: Outcome) => string; bad: (r: Outcome) => boolean }[] = [
    ...(now.core !== null && before.core !== null ? [{ label: left ? "Freedom, for whoever is left" : "Your freedom", of: (r: Outcome) => (r.core === null ? "" : `${fundedPercent(r.core)} funded`), bad: (r: Outcome) => (r.core ?? 1) < Math.min(0.995, before.core! - 0.005) }] : []),
    { label: "Savings at the end", of: savings, bad: (r) => r.ranOut !== null },
    ...(people.length ? [{ label: `${who.length > 1 ? "Each person gets" : `${who[0].name} gets`}, ${isUsual ? livesTo(s, life) : "at the end of that life"}`, of: gets, bad: (r: Outcome) => each(r) < 1 }] : []),
    ...(helped.length ? [{ label: `${helped.map((h) => h.name).join(" and ")} ${helped.length > 1 ? "get" : "gets"}`, of: (r: Outcome) => `${estimate(sumOf(r, helped) / helped.length)}${helped.length > 1 ? " each" : ""} in a special needs trust`, bad: () => false }] : []),
    ...(s.place ? [{ label: s.place.label, of: place, bad: (r: Outcome) => r.placeLost }] : []),
    ...(life.again || life.split ? [{ label: life.again ? "At risk in a marriage or divorce" : "At risk in a divorce", of: lost, bad: (r: Outcome) => r.lostAgain + r.lostSplit > 1 }] : []),
  ];
  const answer = answerOf(s, now);
  const says: { bad: boolean; text: string }[] = [];
  if (now.core !== null && now.core < 0.995) says.push({ bad: false, text: `${left ? "The freedom you planned" : "Your freedom"} would be ${fundedPercent(now.core)} funded${left && now.ranOut === null ? ` for ${left.name}` : ""}.` });
  if (!answer.holds) {
    // Life insurance pays when someone dies, so it can't help while both are living.
    const helps = [left && now.ranOut! > life.y1 ? "more life insurance" : "", value("gift") > 0 ? "giving the family less at the first death" : "", "spending less", planned ? "a later freedom date" : ""].filter(Boolean);
    const list = helps.length > 1 ? `${helps.slice(0, -1).join(", ")} or ${helps.at(-1)}` : helps[0];
    says.push({ bad: false, text: `${list.charAt(0).toUpperCase() + list.slice(1)} would help. Any home or property would still be there.` });
  }
  if (life.again && left) says.push(now.locked > 1 ? { bad: false, text: `What ${left.name} controls, about ${estimate(now.lostAgain)}, could go to someone new. The locked part still reaches the family.` } : { bad: true, text: `Nothing stops ${left.name} leaving it all to someone new: about ${estimate(now.lostAgain)}.` });
  if (life.again && now.placeLost && now.locked > 1 && s.place) says.push({ bad: true, text: `Not all of ${s.place.called} is in the locked part, so it isn't safe.` });
  if (life.split && splits) says.push(now.lostSplit > 1 ? { bad: true, text: `${splits.name} could lose up to ${estimate(now.lostSplit)}, ${now.inTrust > 1 && design === "long" ? "because they can take it at any time" : "because it's in their own hands and could be mixed with shared money"}.` } : now.inTrust > 1 ? { bad: false, text: `${splits.name}'s share is still in trust, so it is much harder to reach.` } : { bad: false, text: `${splits.name} would have nothing from you to lose.` });
  if (now.ranOut !== null && each(now) > 1) says.push({ bad: false, text: "What's left for the family comes from your home, anything else you own and life insurance, not from savings." });
  if (life.care) says.push({ bad: false, text: `Four years of care is counted at ${estimate(CARE_A_YEAR)} a year.` });
  if (now.kept && now.fundYears < 20 && s.place) says.push({ bad: false, text: `The money for ${s.place.called} lasts ${now.fundYears} years. After that they find ${estimate(s.upkeep)} a year themselves.` });
  if (design === "stage" && now.passed > 1 && now.inTrust < 1) says.push({ bad: false, text: "Everyone is past every age you set, so it's all handed over at once." });
  /** Only what the kind of plan changes, in this life. */
  const order = [design, ...DESIGNS.filter((d) => d !== design)];
  const differ = facts.filter((f) => new Set(DESIGNS.map((d) => f.of(runs[d]))).size > 1);
  const lives = left ? s.people.map((p) => ({ label: `${p.name} dies next year`, on: life.first === p.id && life.y1 === 1 && life.y2 > 1, patch: { first: p.id, y1: 1, y2: Math.max(2, longest(s.people.find((x) => x.id !== p.id)!.id)) } })) : [{ label: "You die next year", on: life.y2 === 1, patch: { y1: 1, y2: 1 } }];
  const ages = { first: usual.first, y1: usual.y1, y2: usual.y2 };
  const longLife = life.first === ages.first && life.y1 === ages.y1 && life.y2 === ages.y2;
  const maxDraw = Math.max(20_000, Math.ceil((usual.draw * 4) / 10_000) * 10_000);
  const maxY = Math.max(45, usual.y2 + 5);
  return (
    <div className="stack">
      <Head title="What if">Try a life, and see if the plan holds. Nothing is saved unless you say so.</Head>
      <section className="sec es-band" aria-label="The life you're trying">
        <div className="es-lives">
          <fieldset className="es-side">
            <legend>What happens?</legend>
            <div className="es-chips">
              {[{ label: left ? "You both live long lives" : "You live a long life", on: longLife, patch: ages }, ...lives].map((c) => (
                <button key={c.label} type="button" className="es-chip" data-checked={c.on} aria-pressed={c.on} onClick={() => set(c.patch)}>
                  {c.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="es-side">
            <legend>And then?</legend>
            <div className="es-chips">
              {([left && ["again", `${left.name} marries again`], splits && ["split", `${splits.name} divorces`], ["care", `${left ? left.name : "You"} need${left ? "s" : ""} years of care`]] as const).flatMap((x) => (x ? [x] : [])).map(([id, label]) => (
                <label key={id} className="es-chip" data-checked={life[id as "again"]}>
                  <input type="checkbox" className="sr-only" checked={life[id as "again"]} onChange={() => set({ [id]: !life[id as "again"] })} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div aria-live="polite" className="es-says">
          <h2 className="es-answer__words">
            {answer.text}
          </h2>
          {says.map((x) => (
            <p key={x.text}>{x.bad ? <Warn>{x.text}</Warn> : x.text}</p>
          ))}
        </div>
        {!answer.holds && (planned ? life.spend > 0.55 : life.draw > 1000) && (
          <div className="es-foot-row">
            <button type="button" className="btn" onClick={() => set(planned ? { spend: Math.round((life.spend - 0.1) * 100) / 100 } : { draw: Math.round((life.draw * 0.9) / 1000) * 1000 })}>
              {planned ? `Try spending ${percent(1.1 - life.spend)} less` : "Try taking 10% less"}
            </button>
            {planned && life.spend < 1 && <span className="es-note">To keep it, change what you spend in your freedom plan.</span>}
          </div>
        )}
        <table className="es-life-facts" data-was={!isUsual}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Fact</span>
              </th>
              <th scope="col">{isUsual ? "On your plan" : "This life"}</th>
              {!isUsual && <th scope="col">On your plan</th>}
            </tr>
          </thead>
          <tbody>
            {facts.map((f) => (
              <tr key={f.label}>
                <th scope="row">{f.label}</th>
                <td className={f.bad(now) ? "is-bad" : undefined}>{f.of(now)}</td>
                {!isUsual && <td>{f.of(before)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="es-split es-split--try">
        <div className="stack es-try__main">
          <section className="sec" aria-label="Who holds the money">
            <h2 className="sec__title">Who holds the money</h2>
            <LifeChart out={now} names={{ first: first.name, left: left?.name ?? null }} marker={splits && splits.age !== null ? { name: splits.name, age: splits.age } : null} />
          </section>
          <section className="sec" aria-label="Would another kind of plan change it?">
            <h2 className="sec__title">Would another kind of plan change it?</h2>
            {differ.length === 0 ? (
              <p>No. This life comes out the same on all three.</p>
            ) : (
              <div className="es-compare" role="table" aria-label="This life on each kind of plan">
                <div role="row" className="es-compare__head">
                  <span role="columnheader" className="sr-only">
                    About
                  </span>
                  {order.map((d) => (
                    <div role="columnheader" key={d} data-on={d === design}>
                      {d === design && <span className="es-tag">Your plan</span>}
                      <b>{DESIGN[d].name}</b>
                    </div>
                  ))}
                </div>
                {differ.map((f) => (
                  <div role="row" key={f.label}>
                    <div role="rowheader">{f.label}</div>
                    {order.map((d) => (
                      <div role="cell" key={d} data-on={d === design} data-name={DESIGN[d].name}>
                        <span className={f.bad(runs[d]) ? "is-bad" : undefined}>{f.of(runs[d])}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
            <Fold className="es-how" label="What this assumes, and leaves out">
            <ul>
              {planned ? (
                <li>Your savings follow your freedom plan: what you earn, save, spend, buy and sell, Social Security, tax and life insurance. It assumes everything you planned is spent, and {left ? "that living and travel costs fall to 70% once one of you has died. Change the plan in Kumiren and this follows." : "changing the plan in Kumiren changes this."}</li>
              ) : (
                <li>There's no finished freedom plan here to go by. Until you change it, you take what your savings earn: about {estimate(usual.draw)} a year. {left ? "Whoever is left takes 80% of that." : ""}</li>
              )}
              <li>Today's dollars. Property holds its value{planned ? ", and is sold only if your freedom plan sells it" : " and is never sold to live on"}.</li>
              <li>What people get is after the income tax they'd owe on retirement accounts and HSAs, on top of about {estimate(100_000)} of their own income. A charity owes none.</li>
              <li>Life insurance counts only while its cover lasts, and buys less each year as prices rise.</li>
              <li>A new marriage takes everything it could. A divorce takes half of what someone holds in their own hands.</li>
              <li>Left out: court and funeral costs, state estate tax, {planned ? "" : "Social Security, "}and what a husband or wife can claim by law.</li>
            </ul>
            </Fold>
          </section>
        </div>
        <section className="sec es-try" aria-label="Change the details">
          {/* On a phone the answer is above, out of sight while a slider moves: this line stays with it. */}
          <p className="es-try__answer" aria-hidden>
            {answer.text}
          </p>
          <div className="es-try__head">
            <h2 className="sec__title">Change the details</h2>
            {!isUsual && (
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setLife(usual); setTried({}); }}>
                Start again
              </button>
            )}
          </div>
          {left && (
            <div className="field">
              <span className="field__label">Who dies first?</span>
              <Segmented size="sm" label="Who dies first?" value={life.first} options={s.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(id) => set(id === life.first ? {} : { first: id, y1: life.y1, y2: life.y2 })} />
            </div>
          )}
          {left ? (
            <>
              <Slide label={`${first.name} dies in`} says={`${life.y1} ${plural(life.y1, "year", "years")}, at ${first.age + life.y1}`} min={0} max={maxY} step={1} value={life.y1} onChange={(y1) => set({ y1, y2: Math.max(y1, life.y2) })} />
              <Slide label={`${left.name} dies in`} says={`${life.y2} ${plural(life.y2, "year", "years")}, at ${left.age + life.y2}`} min={0} max={maxY} step={1} value={life.y2} onChange={(y2) => set({ y2, y1: Math.min(life.y1, y2) })} />
            </>
          ) : (
            <Slide label="You die in" says={`${life.y2} ${plural(life.y2, "year", "years")}, at ${first.age + life.y2}`} min={0} max={maxY} step={1} value={life.y2} onChange={(y2) => set({ y1: y2, y2 })} />
          )}
          {planned ? (
            <Slide label="You spend" says={Math.abs(life.spend - 1) < 0.001 ? "What you planned" : `${percent(Math.abs(life.spend - 1))} ${life.spend < 1 ? "less" : "more"} than planned`} min={0.5} max={1.5} step={0.05} value={life.spend} onChange={(spend) => set({ spend })} />
          ) : (
            <Slide label="Taken from savings" says={`${estimate(life.draw)} a year`} min={0} max={maxDraw} step={1000} value={life.draw} onChange={(draw) => set({ draw })} />
          )}
          <Slide label="Growth above inflation" says={`${Math.round(life.growth * 1000) / 10}% a year`} min={0} max={0.08} step={planned ? 0.001 : 0.005} value={life.growth} onChange={(growth) => set({ growth })} />
          {trust && terms.some((t) => (TRIED as readonly string[]).includes(t.id)) && (
            <Fold className="es-try__terms" label="Try different terms" open={changed.length > 0 || undefined}>
              {agreed("gift") !== null && <Slide label="To the family at the first death" says={percent(value("gift") / 100)} min={0} max={50} step={5} value={value("gift")} onChange={(gift) => setTried((t) => ({ ...t, gift }))} />}
              {agreed("keepFor") !== null && <Slide label={`Money to run ${s.place!.called}`} says={value("keepFor") === 0 ? "None" : `${value("keepFor")} years, ${estimate(now.fund)}`} min={0} max={40} step={5} value={value("keepFor")} onChange={(keepFor) => setTried((t) => ({ ...t, keepFor }))} />}
              {agreed("pay") !== null && <Slide label="Paid out each year" says={`${value("pay")}%`} min={2} max={8} step={0.5} value={value("pay")} onChange={(pay) => setTried((t) => ({ ...t, pay }))} />}
            </Fold>
          )}
          {changed.length > 0 && (
            <div className="es-foot-row">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const next = { ...plan.terms };
                  for (const id of changed) next[id] = String(tried[id]);
                  setPlan(update, { terms: next }, "Changed the terms");
                  setTried({});
                }}
              >
                Use these terms in the plan
              </button>
            </div>
          )}
        </section>
      </div>
      <NextPage {...props} from="try" quiet={changed.length > 0 || !answer.holds} />
    </div>
  );
}
