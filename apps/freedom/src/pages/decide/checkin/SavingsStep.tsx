import { Define, Delta } from "../../../components/answer";
import { Fold } from "@kumiren/ui/Fold";
import { DEFINITIONS } from "../../../narrative";
import { trackingOf } from "../../../review";
import { ImportExport } from "../../../components/ImportExport";
import { SavingsEditor } from "../../../components/SavingsEditor";
import { AssetsEditor } from "../../../components/AssetsEditor";
import { PoliciesEditor } from "../../../components/PoliciesEditor";
import { setSavings, switchDetail } from "@kumiren/engine/accounts";
import { NumberField } from "@kumiren/ui/fields";
import { estimate, money, plural, rate, signed } from "@kumiren/engine/format";
import { type Ctx, health, small } from "./shared";

export function SavingsStep({ plan, before, last, today, update, sameOk, setSameOk }: Ctx & { sameOk: boolean; setSameOk: (v: boolean) => void }) {
  const h = health(plan, last, today);
  const then = last?.snapshot;
  const track = trackingOf(plan, today);
  const ownChanged = JSON.stringify([plan.assets, plan.policies]) !== JSON.stringify([before.assets, before.policies]);
  const needsEntry = h !== null && h.months >= 1 && h.untouched && !sameOk;
  const scale = h ? Math.max(h.expected, h.actual, 1) : 1;
  return (
    <>
      {plan.savings.detail === "total" ? (
        <section className="ci-group" aria-label="Invested total">
          <div className="ci-ask">
            <span className="ci-ask__label">
              Everything you have invested today
              <small>Add up every account for {plan.people.length > 1 ? "both of you" : "you"}: retirement accounts and brokerage. Leave out your home and cash you'd spend this year.</small>
            </span>
            <NumberField kind="money" label="Invested total today" min={0} width="13rem" value={plan.savings.balance} onChange={(balance) => update((p) => ({ ...p, savings: { ...p.savings, balance } }))} />
          </div>
          <p className="note">
            Just use what the statements say today. The plan works in today's dollars, so there's nothing to adjust for inflation.{" "}
            <button type="button" className="link" onClick={() => update((p) => setSavings(p, (x) => switchDetail(x, "accounts")))}>
              Track each account instead
            </button>{" "}
            makes the next check-in a matter of copying each statement.
          </p>
        </section>
      ) : (
        <section className="ci-group" aria-label="Your accounts">
          <h3 className="ci-group__title">{plan.savings.detail === "accounts" ? "Update each account from its latest statement" : "Update each group from your latest statements"}</h3>
          <SavingsEditor plan={plan} update={update} before={before} />
        </section>
      )}

      {plan.savings.detail !== "accounts" && (
        <section className="ci-group" aria-label="Saving a month">
        <div className="ci-ask">
          <span className="ci-ask__label">
            Still saving {money(plan.savings.monthlyContribution)} a month?
            <small>
              Count what you both put in: contributions, employer match, automatic transfers.
              {then && <> Last time you planned {money(then.monthlyContribution)}.</>}
            </small>
          </span>
          <span className="ci-ask__control">
            <NumberField kind="money" label="Saving a month" min={0} width="10rem" value={plan.savings.monthlyContribution} onChange={(monthlyContribution) => update((p) => ({ ...p, savings: { ...p.savings, monthlyContribution } }))} />
            <small>a month</small>
            {then && <Delta value={plan.savings.monthlyContribution - then.monthlyContribution} format={(n) => signed(n)} better="up" immaterial={small(then.monthlyContribution)} />}
          </span>
        </div>
      </section>
      )}

      {h && (
        <section className="ci-group ci-health" aria-label="Portfolio health" aria-live="polite">
          <h3 className="ci-group__title">How your savings are doing</h3>
          {needsEntry ? (
            <>
              <p className="comment">
                The total above is last time's figure. Change it only if your statements differ; then you'll see whether you're ahead of or behind what the plan expected.
              </p>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setSameOk(true)}>
                Keep last time's balance
              </button>
            </>
          ) : (
            <>
              <div className="ci-health__top">
                <b className={`ci-health__figure ci-health__figure--${h.state} num`}>
                  {h.state === "on" ? "As planned" : `${h.state === "ahead" ? "Ahead" : "Behind"} by ${estimate(Math.abs(h.diff))}`}
                </b>
                {h.state !== "on" && (
                  <>
                    <Delta value={h.pct * 100} format={(n) => signed(n / 100, rate)} better="up" immaterial={1} />
                  </>
                )}
              </div>
              <div className="ci-bars" role="img" aria-label={`Expected ${estimate(h.expected)}, actual ${estimate(h.actual)}`}>
                <div className="ci-bar">
                  <span className="ci-bar__label">Plan expected</span>
                  <span className="ci-bar__track">
                    <i className="ci-bar__fill ci-bar__fill--expected" style={{ width: `${(h.expected / scale) * 100}%` }} />
                  </span>
                  <b className="num">{estimate(h.expected)}</b>
                </div>
                <div className="ci-bar">
                  <span className="ci-bar__label">You have</span>
                  <span className="ci-bar__track">
                    <i className={`ci-bar__fill ci-bar__fill--${h.state}`} style={{ width: `${(h.actual / scale) * 100}%` }} />
                  </span>
                  <b className="num">{estimate(h.actual)}</b>
                </div>
              </div>
              <p className="comment">
                {h.state === "on" && "Within 2% of what last time's plan expected. Markets and your saving have gone about as assumed."}
                {h.state === "ahead" && "Ahead of plan. Markets did better than the plan assumed, you saved more than planned, or both. Don't count on the extra repeating; treat it as a cushion."}
                {h.state === "behind" &&
                  "Behind plan. Markets did worse than the plan assumed, you saved less than planned, or you took some money out. One stretch of markets isn't a verdict; the numbers on the right show what it does to your chances."}
              </p>
              {track && (
                <div className={`ci-warn${track.under ? " ci-warn--under" : ""}`} aria-live="polite">
                  <p>
                    <b>{track.under ? "Under the warning line." : "On or above the warning line."}</b>{" "}
                    <Define term="Warning line">{DEFINITIONS.warning}</Define>
                  </p>
                  <p>
                    {track.under
                      ? `Your invested total, ${estimate(track.balance)}, is under the ${estimate(track.line)} the line asks for today. That is the path of a worse market, not a verdict. The moves that help are on the agenda, under Now.`
                      : `Your invested total, ${estimate(track.balance)}, is at or above the ${estimate(track.line)} the line asks for today: you are on or near your plan's path.`}
                  </p>
                </div>
              )}
              {h.months >= 1 && then && (
                <p className="note">
                  Last time's plan started from {money(then.balance)}, added {money(then.monthlyContribution)} a month for {Math.round(h.months)} {plural(Math.round(h.months), "month", "months")}
                  {h.contributed > 0 && <> ({estimate(h.contributed)})</>}, and grew it at {rate(then.returnBefore)} a year after fees.
                </p>
              )}
            </>
          )}
        </section>
      )}

      <Fold className="ci-expand" open={ownChanged} label="Anything changed with what you own or your cover?">
        <section className="ci-group" aria-label="Your home and anything else you own">
          <h3 className="ci-group__title">Your home and anything else you own</h3>
          <p className="note">Update what each is worth today, what you still owe, and any plans to sell.</p>
          <AssetsEditor plan={plan} update={update} before={before} />
        </section>
        <section className="ci-group" aria-label="Life insurance">
          <h3 className="ci-group__title">Life insurance</h3>
          <p className="note">Update each policy's death benefit and premium, and add or remove any that changed.</p>
          <PoliciesEditor plan={plan} update={update} before={before} />
        </section>
      </Fold>

      <ImportExport plan={plan} update={update} />
    </>
  );
}
