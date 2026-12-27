import { planShortYear } from "../narrative";
import { useDeferredValue, useMemo } from "react";
import { project, type Result } from "@kumiren/engine";
import { estimate, money, percent, plural } from "@kumiren/engine/format";
import { isBlankPlan, type LegacyMode, type Plan } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { hrefTo } from "../routes";
import { AssetWarnings } from "./AssetsEditor";
import { DecidedNote } from "./DecidedNote";
import { Field, NumberField } from "@kumiren/ui/fields";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { charityFirst, heirsStanding, heirsTaxWords, type HeirsTax } from "@kumiren/engine/taxplan";
import { useToday } from "./today";
import "./choice-cards.css";
import "./LegacyGoal.css";

const LEGACY: { mode: LegacyMode; title: string; text: string }[] = [
  {
    mode: "preserve",
    title: "Live off the returns",
    text: "Spend what the money earns and leave the nest egg you start freedom with untouched, in today's dollars. The safest for your heirs and the most expensive for you.",
  },
  {
    mode: "target",
    title: "Leave a set amount",
    text: "Plan to end with an amount you choose, in today's dollars. Everything above it is yours to spend.",
  },
  {
    mode: "spend",
    title: "Spend it all",
    text: "Plan to end at zero by the last age in the plan. The smallest nest egg needed, with no cushion if you live longer or markets disappoint.",
  },
];

/**
 * The income tax heirs pay on pre-tax accounts and HSAs: worked out from the plan, with what it rests on said in words and the two
 * inputs beside it, or your own rate, with the way back. Typing a rate is the only thing that turns the worked-out one off.
 */
function HeirsTaxField({ plan, h, update }: { plan: Plan; h: HeirsTax; update: UpdatePlan }) {
  const set = (patch: Partial<Plan["tax"]>) => update((p) => ({ ...p, tax: { ...p.tax, ...patch } }));
  if (!h.auto) {
    return (
      <div className="as-heirs">
        <Field
          label="Your heirs' income tax rate"
          hint={`On inherited pre-tax accounts and HSAs. Most heirs must empty them within 10 years, on top of their own income; Roth money passes tax-free. ${h.inherited > 0 ? `Worked out from your plan it would be about ${percent(h.worked)}.` : "Nothing is left in either at the end of the plan as it stands, so the rate changes nothing yet."}`}
        >
          <NumberField kind="percent" label="Heirs' tax rate" value={plan.tax.heirsRate} min={0} max={0.5} width="8rem" onChange={(heirsRate) => set({ heirsRate })} />
        </Field>
        <p className="comment">
          <button type="button" className="link" onClick={() => set({ heirsRateAuto: true })}>
            Use the worked-out rate
          </button>
        </p>
      </div>
    );
  }
  return (
    <div className="as-heirs">
      <p className="comment">
        <b>Your heirs' income tax.</b> {heirsTaxWords(h)} Most heirs must empty an inherited pre-tax account or HSA within 10 years; Roth money passes tax-free.{" "}
        <button type="button" className="link" onClick={() => set({ heirsRateAuto: false, heirsRate: h.inherited > 0 ? Math.round(h.worked * 100) / 100 : plan.tax.heirsRate })}>
          Use my own rate
        </button>
      </p>
      <div className="as-heirs__fields">
        <label className="as-heirs__field">
          <span>Heirs sharing it</span>
          <NumberField label="Heirs sharing it" value={plan.tax.heirCount} min={1} max={12} width="6rem" onChange={(n) => set({ heirCount: Math.round(n) })} />
        </label>
        <label className="as-heirs__field">
          <span>Each heir's own taxable income a year</span>
          <NumberField label="Each heir's own taxable income a year" kind="money" value={plan.tax.heirIncome} min={0} max={10_000_000} width="10rem" onChange={(heirIncome) => set({ heirIncome })} />
        </label>
      </div>
    </div>
  );
}

/** What the heirs' rate means in dollars on today's path, and whether moving the money yourself would cost less: shown only when the bill matters. */
function HeirsTaxMeans({ h }: { h: HeirsTax }) {
  const s = heirsStanding(h);
  if (!s.material) return null;
  return (
    <p className="comment as-heirs__means">
      On today's path about <b>{estimate(h.inherited)}</b> is left in pre-tax accounts and HSAs, so about <b>{estimate(s.tax)}</b> of it would go to their tax.{" "}
      {s.bracket !== null ? (
        <>
          Converting some of it to Roth while you are in the {percent(s.bracket)} federal bracket or lower would cost less than that.{" "}
          <a className="link" href={hrefTo("decide", "drawdown")}>
            Weigh the order you draw on your accounts
          </a>
        </>
      ) : (
        <>That is close to what you would pay to move it out yourself, so converting to Roth gains little.</>
      )}
    </p>
  );
}

/** What the estate plan knows that changes the heirs' tax: how many share it, and a charity, which owes none. */
function FromEstate({ plan, result, named, estateUrl, update }: { plan: Plan; result: Result; named: { people: number; charity: number }; estateUrl: string; update: UpdatePlan }) {
  const saves = charityFirst(result.heirsTax, named.charity, result.toHeirs);
  const differ = named.people > 0 && plan.tax.heirsRateAuto && named.people !== plan.tax.heirCount;
  return (
    <>
      {differ && (
        <p className="comment as-heirs__means">
          Your estate plan names {named.people} {plural(named.people, "person", "people")}, and this counts {plan.tax.heirCount}.{" "}
          <button type="button" className="link" onClick={() => update((p) => ({ ...p, tax: { ...p.tax, heirCount: Math.min(12, named.people) } }), { undo: `Counting ${named.people} ${plural(named.people, "heir", "heirs")}` })}>
            Count {named.people}
          </button>
        </p>
      )}
      {named.people > 0 && saves >= WORTH_SAYING && (
        <p className="comment as-heirs__means">
          Your estate plan leaves {percent(named.charity)} to charity. Paid from pre-tax accounts first, that saves your other heirs about <b>{estimate(saves)}</b> in tax, because a charity owes none.{" "}
          <a className="link" href={`${estateUrl}/#/things`}>
            Name the charity in Kumiren Estate
          </a>
        </p>
      )}
    </>
  );
}

/** Less than this isn't worth changing a form for. */
const WORTH_SAYING = 10_000;

/**
 * What you want left at the end: a goal like any other, priced by the nest egg each choice needs,
 * with what heirs would actually receive on today's path, after their tax.
 */
export function LegacyGoal({ plan, result, update, named, estateUrl }: { plan: Plan; result: Result; update: UpdatePlan; /** Who the estate plan names; null when it names nobody. */ named?: { people: number; charity: number } | null; estateUrl?: string }) {
  const today = useToday();
  const deferred = useDeferredValue(plan);
  // What each choice asks of the nest egg, on today's other numbers.
  const needed = useMemo(() => {
    const out = {} as Record<LegacyMode, number>;
    for (const l of LEGACY) out[l.mode] = project({ ...deferred, legacy: { ...deferred.legacy, mode: l.mode } }, { runs: 0, skipEarliest: true, today }).requirement.nestEgg;
    return out;
  }, [deferred, today]);
  const blank = isBlankPlan(plan);
  const lastAge = Math.max(...plan.people.map((p) => p.lifeExpectancy));
  const funded = result.onPlan.layers.find((l) => l.layer === "legacy")?.items[0]?.funded ?? 1;
  const worse = result.odds.markets?.worse.leave ?? null;

  return (
    <section className="sec" id="legacy" aria-labelledby="ge-legacy">
      <div className="sec__head">
        <h2 className="sec__title" id="ge-legacy">
          What you want left at the end
        </h2>
        <span className="sec__aside">The plan runs to age {lastAge}{plan.people.length > 1 ? ", the later of your life expectancies" : ""}</span>
      </div>
      <DecidedNote plan={plan} decision="legacy" />
      <RadioGroup className="as-cards" label="What to leave behind">
        {LEGACY.map((l) => (
          <RadioCard key={l.mode} className="as-card as-card--legacy" checked={plan.legacy.mode === l.mode} onSelect={() => update((p) => ({ ...p, legacy: { ...p.legacy, mode: l.mode } }))}>
            <span className="as-card__top">
              <b className="as-card__title">{l.title}</b>
              <span className="choice__dot" aria-hidden />
            </span>
            <span className="as-card__text">{l.text}</span>
            {!blank && (
              <span className="as-figure">
                <i>
                  Nest egg needed at freedom
                  {l.mode === "target" && plan.legacy.target > 0 && ` to leave ${estimate(plan.legacy.target)}${needed.target - needed.spend < 1 ? ". With every goal met, what you own besides savings leaves that much, so this takes no more than spending it all" : ""}`}
                </i>
                {l.mode === "target" && plan.legacy.target <= 0 ? <span>Choose an amount to see this</span> : <b className="num">{estimate(needed[l.mode])}</b>}
              </span>
            )}
          </RadioCard>
        ))}
      </RadioGroup>
      <div className="as-target">
        {plan.legacy.mode === "target" && (
          <label className="as-target__field">
            <span>Amount to leave, in today's dollars</span>
            <NumberField kind="money" label="Amount to leave" value={plan.legacy.target} min={0} onChange={(n) => update((p) => ({ ...p, legacy: { ...p.legacy, target: n } }))} />
          </label>
        )}
        <HeirsTaxField plan={plan} h={result.heirsTax} update={update} />
        <HeirsTaxMeans h={result.heirsTax} />
        {named && <FromEstate plan={plan} result={result} named={named} estateUrl={estateUrl ?? ""} update={update} />}
      </div>
      {blank ? (
        <p className="comment as-legacy-comment">Price a goal and add what you have saved to see what each choice asks of the nest egg and what your heirs would receive.</p>
      ) : (
      <p className="comment as-legacy-comment">
        {plan.legacy.mode === "spend" ? (
          <>
            You're planning to end at zero, so there is nothing to leave and nothing to cut here; anything left is incidental.
          </>
        ) : (
          <>
            You plan to leave <b>{plan.legacy.mode === "target" ? money(plan.legacy.target) : estimate(result.requirement.nestEgg)}</b> in today's dollars.{" "}
            On your plan {funded >= 0.995 ? "that is funded" : `${percent(funded)} of it is funded`}.{" "}
            {worse && (
              <span data-markets>
                {worse.funded < 0.995 ? (
                  <>
                    In a worse market you'd leave <b>{estimate(worse.amount)}</b> instead.
                  </>
                ) : (
                  <>Even in a worse market you'd still leave it.</>
                )}
              </span>
            )}
          </>
        )}{" "}
        {planShortYear(result) !== null ? (
          <>
            Your plan falls short of your needs in {planShortYear(result)}, so no savings would reach your heirs{result.toHeirs > 0 ? <>. They'd receive only what isn't savings, about <b>{estimate(result.toHeirs)}</b>, if you never had to sell or use it to live on</> : ""}.
          </>
        ) : (
          <>
            On your plan your heirs would receive about <b>{estimate(Math.max(0, result.toHeirs))}</b> after tax{result.heirsProperty > 0 ? <>, of which {estimate(result.heirsProperty)} is your home, other assets and life insurance</> : ""}.
          </>
        )}{" "}
        <a className="link" href={hrefTo("decide")}>
          See what to do next
        </a>
      </p>
      )}
      <AssetWarnings plan={plan} assets={result.assets} toHeirs={result.toHeirs} />
    </section>
  );
}
