import { useEffect, useRef } from "react";
import { CutOrderField } from "../../components/CutOrderField";
import { NumberField } from "@kumiren/ui/fields";
import { Slider } from "../../components/fields";
import { answerOf, type Result } from "@kumiren/engine";
import { chancePercent, fundedPercent, money } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import type { PageProps } from "../types";

/**
 * What matters to us: the two bars every option is held to, what goes first when money runs short,
 * and the most the household could save. Every suggestion on Decide follows these.
 */
export function WhatMatters({ plan, update, result, onClose }: { plan: Plan; update: PageProps["update"]; result: Result; onClose: () => void }) {
  const obj = plan.objective;
  const setObj = (patch: Partial<Plan["objective"]>) => update((p) => ({ ...p, objective: { ...p.objective, ...patch } }));
  // It opens in place of what you were reading: focus goes to its heading, and Escape goes back to the button that opened it.
  const closing = useRef(onClose);
  closing.current = onClose;
  useEffect(() => {
    document.getElementById("gd-choose-title")?.focus({ preventScroll: true });
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      closing.current();
      // The button stays on the page while this is open.
      document.querySelector<HTMLElement>('[aria-controls="gd-choose"]')?.focus();
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, []);
  const { onPlan, markets } = answerOf(result);
  const funded = onPlan.coreCoverage >= 1 - 1e-9;
  return (
    <>
      <section className="dc-group" aria-labelledby="dc-bars">
        <h3 id="dc-bars" className="dc-group__title">
          The two bars an option must clear
        </h3>
        <ol className="dc-rules">
          <li>
            <b>On your plan, freedom is funded.</b> Built-in costs, needs, wants and what you leave are all paid for on your assumptions.{" "}
            <span className="note">
              Today: the core is <b data-markets>{fundedPercent(onPlan.coreCoverage)}</b> funded{funded ? "." : ", short of all of it."}
            </span>
          </li>
          <li>
            <b>In a worse market, needs still last to the end.</b> Built-in costs and needs last to the end in at least the share of market runs you set below.{" "}
            {markets && (
              <span className="note">
                Today: <b data-markets>{chancePercent(markets.needsHold)}</b> of market runs.
              </span>
            )}
          </li>
        </ol>
        <p className="note">
          A worse market is one of the worst 10 in 100; a better market beats three in four. When options tie on both bars, the advisor picks the one that funds the most in a worse market, then the sooner freedom date, then the one that adds the most in a better market. If none clears both, it picks the closest: the core funded on your plan first, then how often needs last.
        </p>
      </section>

      <section className="dc-group" aria-labelledby="dc-safe">
        <h3 id="dc-safe" className="dc-group__title">
          How often must needs last to the end?
        </h3>
        <div className="dc-ask">
          <Slider label="Needs last to the end in this share of market runs" value={obj.needsHold} min={0.7} max={0.95} step={0.05} onChange={(v) => setObj({ needsHold: Math.round(v * 100) / 100, needsHoldSet: true })} format={chancePercent} />
          <p className="note">85% is a common bar: high enough to sleep at night, without working years longer for the last few bad markets, where you'd cut back anyway.</p>
        </div>
      </section>

      <section className="dc-group" aria-labelledby="dc-cut">
        <h3 id="dc-cut" className="dc-group__title">
          What goes first when money runs short?
        </h3>
        <div className="dc-ask">
          <CutOrderField plan={plan} result={result} update={update} />
          <p className="note">The same order as on Goals. Within wants or wishes, the goal listed last is cut first.</p>
        </div>
      </section>

      <section className="dc-group" aria-labelledby="dc-max">
        <h3 id="dc-max" className="dc-group__title">
          What's the most you could save a month?
        </h3>
        <div className="dc-ask">
          {obj.maxMonthlySaving === null ? (
            <div className="dc-row">
              <span className="note">Not said yet. Until it is, the advisor will not recommend saving more than you do now.</span>
              <button type="button" className="btn btn--line btn--sm" onClick={() => setObj({ maxMonthlySaving: Math.round(plan.savings.monthlyContribution) })}>
                Set an amount
              </button>
            </div>
          ) : (
            <div className="dc-row">
              <NumberField kind="money" label="Most you could save a month" value={obj.maxMonthlySaving} min={0} onChange={(n) => setObj({ maxMonthlySaving: n })} width="9rem" />
              <span className="note">a month, with employer matches. Today: {money(plan.savings.monthlyContribution)}.</span>
              <button type="button" className="link" onClick={() => setObj({ maxMonthlySaving: null })}>
                Not sure
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
