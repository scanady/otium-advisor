import { freedomMonth, monthOf } from "@kumiren/engine";
import { duration, estimate, monthLabelLong } from "@kumiren/engine/format";
import type { Plan } from "@kumiren/engine/plan";
import type { Extra, ExtraUse } from "@kumiren/engine/scoreboard";
import { RadioCard, RadioGroup } from "@kumiren/ui/RadioGroup";
import { usePlanJob } from "../../usePlanJob";
import type { UpdatePlan } from "../types";
import "../../components/choice-cards.css";

const spawn = () => new Worker(new URL("../../extra.worker.ts", import.meta.url), { type: "module" });

/** Money beyond every goal, once there is some: what each use of it comes to, and theirs to choose. Choosing changes nothing by itself; Explore tries it. */
export function ExtraMoney({ plan, today, atRisk, update, openWhatIf, quiet }: { plan: Plan; today: Date; /** Something above it has the blue button. */ quiet: boolean; /** How many goals a worse market would take. */ atRisk: number; update: UpdatePlan; openWhatIf: (draft: Plan, from?: string) => void }) {
  const done = usePlanJob<Extra | null>(spawn, plan, today, { delayMs: 200, interrupt: true });
  const extra = done?.value;
  if (!extra) return null;
  const { sooner, spend } = extra;
  const now = monthOf(today.getFullYear(), today.getMonth() + 1);
  const uses: { id: ExtraUse; title: string; text: string; draft?: Plan }[] = [
    { id: "keep", title: "Keep it in hand", text: `${atRisk > 0 ? "A worse market would still cut some of your goals, and this is there for that." : "It's there if markets do worse."} If you never need it, about ${estimate(extra.left)} more goes to your heirs.` },
    ...(sooner ? [{ id: "sooner" as const, title: "Stop work sooner", text: freedomMonth(sooner.plan) <= now ? "You could stop now." : `About ${duration(sooner.months)} sooner, in ${monthLabelLong(freedomMonth(sooner.plan))}.`, draft: sooner.plan }] : []),
    ...(spend ? [{ id: "spend" as const, title: "Spend more each year", text: `About ${estimate(spend.yearly)} a year more, all through freedom.`, draft: spend.plan }] : []),
  ];
  const chosen = uses.find((u) => u.id === plan.extra);
  return (
    <section className="sec ge-extra" aria-labelledby="ge-extra" data-markets>
      <h2 className="sec__title" id="ge-extra">
        You have about {estimate(extra.amount)} to spare at freedom
      </h2>
      <p>
        That's after paying for everything above and setting aside 10% more than it needs. Where should it go?
      </p>
      <RadioGroup label="Where extra money goes" className="as-cards">
        {uses.map((u) => (
          <RadioCard key={u.id} className="as-card" checked={u.id === plan.extra} onSelect={() => update((p) => ({ ...p, extra: u.id }))}>
            <b className="as-card__title">{u.title} {u.id === "keep" && atRisk > 0 && <span className="tag tag--soon">Suggested</span>}</b>
            <span className="as-card__text">{u.text}</span>
          </RadioCard>
        ))}
      </RadioGroup>
      {chosen && (
        <p className="ge-extra__next">
          {chosen.draft ? (
            <>
              <button type="button" className={quiet ? "btn btn--line" : "btn"} onClick={() => openWhatIf(chosen.draft!)}>
                Try it in Explore
              </button>
              <span>See what a worse market does to it first. Your plan stays as it is until you make this the plan.</span>
            </>
          ) : (
            <span>That's how your plan works now, so there's nothing to change.</span>
          )}
        </p>
      )}
    </section>
  );
}
