import { DESIGN, termOf } from "@kumiren/engine/estateAdvice";
import { CARE_A_YEAR, live, usualLife, type Life, type Outcome, type Tried } from "@kumiren/engine/estateLife";
import { DESIGNS } from "@kumiren/engine/estateNext";
import { estimate, percent } from "@kumiren/engine/format";
import { Segmented } from "@kumiren/ui/fields";
import { useMemo, useState, type CSSProperties } from "react";
import { LifeChart } from "./LifeChart";
import { Head, NotYet } from "./parts";
import { agree, setPlan, type PlanProps } from "./view";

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
  const usual = useMemo(() => usualLife(s), [s]);
  const [life, setLife] = useState<Life>(usual);
  const [tried, setTried] = useState<Tried>({});
  const runs = useMemo(() => (view.blocked ? null : (Object.fromEntries(DESIGNS.map((d) => [d, live(s, doc.estate, d, life, tried)])) as Record<(typeof DESIGNS)[number], Outcome>)), [view.blocked, s, doc.estate, life, tried]);
  const before = useMemo(() => (view.blocked ? null : live(s, doc.estate, design, usual)), [view.blocked, s, doc.estate, design, usual]);
  if (!runs || !before) return <NotYet title="What if" view={view} />;
  const now = runs[design];
  const first = s.people.find((p) => p.id === life.first)!;
  const left = s.people.find((p) => p.id !== life.first) ?? null;
  const people = s.heirs.filter((h) => !h.charity);
  const splits = people.filter((h) => !h.benefits).sort((a, b) => (a.age ?? 99) - (b.age ?? 99))[0];
  const set = (patch: Partial<Life>) => setLife((l) => ({ ...l, ...patch }));
  const agreed = (id: (typeof TRIED)[number]) => { const t = terms.find((x) => x.id === id); const n = t ? Number(termOf(t, doc.estate).value) : NaN; return Number.isFinite(n) ? n : null; };
  const value = (id: (typeof TRIED)[number]) => tried[id] ?? agreed(id) ?? 0;
  const changed = TRIED.filter((id) => agreed(id) !== null && tried[id] !== undefined && tried[id] !== agreed(id));
  const isUsual = JSON.stringify(life) === JSON.stringify(usual) && changed.length === 0;
  const each = (r: Outcome) => (people.length === 0 ? r.passed : r.gets.filter((g) => people.some((h) => h.id === g.id)).reduce((a, g) => a + g.amount, 0) / people.length);
  const savings = (r: Outcome) => (r.ranOut !== null ? `Run out in ${r.ranOut} years` : `${estimate(r.savings)} left`);
  const place = (r: Outcome) => (r.placeLost ? "Could be lost" : !r.kept ? "No rules, no money" : r.fundYears >= 30 ? "Kept for 30 years" : r.fundYears > 0 ? `Paid for ${r.fundYears} years` : "Kept, unpaid for");
  const owner = left ? `${left.name}'s savings` : "Your savings";
  const figures: { label: string; now: string; was: string; bad?: boolean }[] = [
    { label: owner, now: savings(now), was: savings(before), bad: now.ranOut !== null },
    { label: people.length > 1 ? "Each person gets" : "They get", now: estimate(each(now)), was: estimate(each(before)) },
    { label: "Held in trust then", now: estimate(now.inTrust), was: estimate(before.inTrust) },
    ...(s.place ? [{ label: s.place.label, now: place(now), was: place(before), bad: now.placeLost }] : []),
  ];
  const says: { bad: boolean; text: string }[] = [];
  if (now.ranOut !== null) says.push({ bad: true, text: `${left ? left.name : "You"} would run out of savings${left ? "" : " while you're still living"}. ${value("gift") > 0 ? "Giving the family less at the first death would help most." : "Taking less each year would help most."} Any home or property is still there.` });
  if (life.again && left) says.push(now.locked > 1 ? { bad: false, text: `What ${left.name} controls, about ${estimate(now.lostAgain)}, could go to someone new. The locked part still reaches the family.` } : { bad: true, text: `Nothing stops ${left.name} leaving it all to someone new: about ${estimate(now.lostAgain)}.` });
  if (life.again && now.placeLost && now.locked > 1 && s.place) says.push({ bad: true, text: `Not all of ${s.place.called} is in the locked part, so it isn't safe.` });
  if (life.split && splits) says.push(now.lostSplit > 1 ? { bad: true, text: `${splits.name} could lose up to ${estimate(now.lostSplit)}, ${now.inTrust > 1 && design === "long" ? "because they can take it at any time" : "because it's in their own hands and could be mixed with shared money"}.` } : { bad: false, text: `${splits.name}'s share is still in trust, so it is much harder to reach.` });
  if (life.care) says.push({ bad: false, text: `Four years of care is counted at ${estimate(CARE_A_YEAR)} a year. ${now.ranOut === null ? `${left ? left.name : "You"} can pay for it.` : ""}` });
  if (now.kept && now.fundYears < 20 && s.place) says.push({ bad: false, text: `The money for ${s.place.called} lasts ${now.fundYears} years. After that they find ${estimate(s.upkeep)} a year themselves.` });
  if (design === "stage" && now.passed > 1 && now.inTrust < 1) says.push({ bad: false, text: "Everyone is past every age you set, so it's all handed over at once." });
  if (says.length === 0) says.push({ bad: false, text: left ? "The plan holds. Try something harder: a new marriage, years of care, or an early death." : "The plan holds. Try something harder: years of care, or a longer life." });
  const maxDraw = Math.max(20_000, Math.ceil((usual.draw * 4) / 10_000) * 10_000);
  const maxY = Math.max(45, usual.y2 + 5);
  return (
    <div className="stack">
      <Head title="What if">Try a life on your plan. Nothing here is saved unless you say so.</Head>
      <div className="es-split es-split--try">
        <div className="stack">
          <section className="sec" aria-label="Who holds the money">
            <h2 className="sec__title">Who holds the money</h2>
            <LifeChart out={now} names={{ first: first.name, left: left?.name ?? null }} marker={splits && splits.age !== null ? { name: splits.name, age: splits.age } : null} />
            <dl className="es-figures">
              {figures.map((f) => (
                <div key={f.label}>
                  <dt>{f.label}</dt>
                  <dd className={f.bad ? "is-bad" : undefined}>
                    <b className="num">{f.now}</b>
                    {f.now !== f.was && <small>{f.was} in your plan</small>}
                  </dd>
                </div>
              ))}
            </dl>
            <div aria-live="polite" className="es-says">
              {says.map((x) => (
                <p key={x.text} className={x.bad ? "is-bad" : undefined}>
                  {x.text}
                </p>
              ))}
            </div>
          </section>
          <section className="sec" aria-label="The same life on each kind of plan">
            <h2 className="sec__title">The same life on each kind of plan</h2>
            <ul className="es-same">
              {DESIGNS.map((d) => {
                const r = runs[d];
                const lost = r.lostAgain + r.lostSplit;
                return (
                  <li key={d} data-on={d === design}>
                    <b>
                      {DESIGN[d].name} {d === design && <span className="es-tag">Yours</span>}
                    </b>
                    <dl>
                      <div><dt>{owner}</dt><dd className={r.ranOut !== null ? "is-bad" : undefined}>{savings(r)}</dd></div>
                      <div><dt>{people.length > 1 ? "Each person gets" : "They get"}</dt><dd>{estimate(each(r))}{r.passed > 1 ? (r.inTrust > (each(r) * Math.max(1, people.length)) / 2 ? " in trust" : " outright") : ""}</dd></div>
                      <div><dt>Lost to a marriage or divorce</dt><dd className={lost > 1 ? "is-bad" : undefined}>{lost > 1 ? `Up to ${estimate(lost)}` : "Nothing"}</dd></div>
                      {s.place && <div><dt>{s.place.label}</dt><dd className={r.placeLost ? "is-bad" : undefined}>{r.placeLost ? "Could be lost" : r.kept ? "Kept" : people.length > 1 ? "Anyone can force a sale" : "Theirs to sell"}</dd></div>}
                    </dl>
                  </li>
                );
              })}
            </ul>
          </section>
          <details className="sec es-how">
            <summary>What this assumes, and leaves out</summary>
            <ul>
              <li>Today's dollars, a year at a time. Property holds its value and is never sold to live on.</li>
              <li>Until you change it, you take what your savings earn: about {estimate(usual.draw)} a year. {left ? "Whoever is left takes 80% of that. " : ""}Your freedom plan isn't used here.</li>
              <li>A new marriage takes everything it could. A divorce takes half of what someone holds in their own hands.</li>
              <li>Left out: income tax, court and funeral costs, state estate tax, Social Security, and what a husband or wife can claim by law.</li>
            </ul>
          </details>
        </div>
        <section className="sec es-try" aria-label="Try a life">
          <div className="es-try__head">
            <h2 className="sec__title">Try a life</h2>
            {!isUsual && (
              <button type="button" className="btn btn--quiet btn--sm" onClick={() => { setLife(usual); setTried({}); }}>
                Start again
              </button>
            )}
          </div>
          {left && (
            <div className="field">
              <span className="field__label">Who dies first?</span>
              <Segmented size="sm" label="Who dies first?" value={life.first} options={s.people.map((p) => ({ value: p.id, label: p.name }))} onChange={(id) => set({ first: id })} />
            </div>
          )}
          {left ? (
            <>
              <Slide label={`${first.name} dies in`} says={`${life.y1} years, at ${first.age + life.y1}`} min={0} max={maxY} step={1} value={life.y1} onChange={(y1) => set({ y1, y2: Math.max(y1, life.y2) })} />
              <Slide label={`${left.name} dies in`} says={`${life.y2} years, at ${left.age + life.y2}`} min={0} max={maxY} step={1} value={life.y2} onChange={(y2) => set({ y2, y1: Math.min(life.y1, y2) })} />
            </>
          ) : (
            <Slide label="You die in" says={`${life.y2} years, at ${first.age + life.y2}`} min={0} max={maxY} step={1} value={life.y2} onChange={(y2) => set({ y1: y2, y2 })} />
          )}
          <Slide label="Taken from savings" says={`${estimate(life.draw)} a year`} min={0} max={maxDraw} step={1000} value={life.draw} onChange={(draw) => set({ draw })} />
          <Slide label="Growth above inflation" says={`${Math.round(life.growth * 1000) / 10}% a year`} min={0} max={0.06} step={0.005} value={life.growth} onChange={(growth) => set({ growth })} />
          <fieldset className="es-side">
            <legend>And something hard happens</legend>
            <div className="es-chips">
              {([left && ["again", `${left.name} marries again`], splits && ["split", `${splits.name} divorces`], ["care", `${left ? left.name : "You"} need${left ? "s" : ""} years of care`]] as const).flatMap((x) => (x ? [x] : [])).map(([id, label]) => (
                <label key={id} className="es-chip" data-checked={life[id as "again"]}>
                  <input type="checkbox" className="sr-only" checked={life[id as "again"]} onChange={() => set({ [id]: !life[id as "again"] })} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {trust && terms.some((t) => (TRIED as readonly string[]).includes(t.id)) && (
            <>
              <h3 className="es-sub">Try different terms</h3>
              {agreed("gift") !== null && <Slide label="To the family at the first death" says={percent(value("gift") / 100)} min={0} max={50} step={5} value={value("gift")} onChange={(gift) => setTried((t) => ({ ...t, gift }))} />}
              {agreed("keepFor") !== null && <Slide label={`Money to run ${s.place!.called}`} says={value("keepFor") === 0 ? "None" : `${value("keepFor")} years, ${estimate(now.fund)}`} min={0} max={40} step={5} value={value("keepFor")} onChange={(keepFor) => setTried((t) => ({ ...t, keepFor }))} />}
              {agreed("pay") !== null && <Slide label="Paid out each year" says={`${value("pay")}%`} min={2} max={8} step={0.5} value={value("pay")} onChange={(pay) => setTried((t) => ({ ...t, pay }))} />}
            </>
          )}
          <div className="es-foot-row">
            {changed.length > 0 ? (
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
            ) : (
              <button type="button" className="btn" onClick={() => agree(props, "try", "#/real")}>
                Go on to make it real
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
