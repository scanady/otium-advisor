import { availableLevers } from "../engine";
import { estimate, money, percent } from "../format";
import { r2 } from "./helpers";
import { safe, pct, firstSafe } from "./objective";
import type { Decision, DecisionContext, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan } = ctx;
  const out: Decision[] = [];

  /* --- home and legacy */

  const legacyOrder = plan.legacy.mode === "preserve" ? ["preserve", "half", "spend"] : plan.legacy.mode === "target" ? ["target", "spend"] : ["spend"];
  const half = availableLevers({ ...plan, legacy: { ...plan.legacy, mode: "preserve" } }, ctx.today).find((l) => l.id === "legacy-half");
  out.push({
    key: "legacy",
    stage: "legacy",
    question: "How much do you mean to leave?",
    why: `Today the plan ${plan.legacy.mode === "preserve" ? "keeps your savings intact for the next generation" : plan.legacy.mode === "target" ? `leaves ${money(plan.legacy.target)}` : "spends your savings over your lives"}. A legacy is a goal like any other, and it costs.`,
    advisor: "estate",
    needs: ["savings", "asset", "policy"],
    after: ["freedom-date"],
    provisional: null,
    priced: true,
    options: [
      { id: "preserve", label: "Keep the savings intact", detail: "Live off returns; pass the principal on.", apply: (p) => ({ ...p, legacy: { ...p.legacy, mode: "preserve" } }), current: plan.legacy.mode === "preserve" },
      ...(plan.legacy.mode === "target" ? [{ id: "target", label: `Leave ${money(plan.legacy.target)}`, detail: "Your target as it stands.", current: true }] : []),
      ...(half ? [{ id: "half", label: "Leave half the principal", detail: "Still passes on wealth, and lets you spend part of it.", apply: half.apply }] : []),
      { id: "spend", label: "Spend it over your lives", detail: "Whatever's left, plus the home, passes on.", apply: (p) => ({ ...p, legacy: { ...p.legacy, mode: "spend" } }), current: plan.legacy.mode === "spend" },
    ],
    advise: (ev, obj) => firstSafe(ev, obj, legacyOrder, (e) => `It's what you intend, and needs are still safe in ${percent(e.metrics!.needsLast)} of market histories. Heirs would get about ${estimate(e.metrics!.legacy)} after their tax.`),
    basisOf: ({ plan: p }) => JSON.stringify([p.legacy, r2(p.savings.balance)]),
    revisitMonths: 24,
  });

  const home = plan.assets.find((a) => a.kind === "home" && a.purchaseGoal === null && !a.sale && a.value > 0);
  const downsizeLever = home ? availableLevers(plan, ctx.today).find((l) => l.id === "downsize") : undefined;
  if (home && downsizeLever) {
    out.push({
      key: "home",
      stage: "legacy",
      question: "Stay in the home, or downsize later?",
      why: `The home is worth about ${estimate(home.value - (home.loan?.balance ?? 0))} to you after the loan. The plan never spends it unless you sell.`,
      advisor: "you",
      needs: ["asset", "spending"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: [
        { id: "stay", label: "Stay", detail: "Keep it for life; it passes on with everything else.", current: true },
        { id: "downsize", label: downsizeLever.label, detail: downsizeLever.detail, apply: downsizeLever.apply },
      ],
      advise: (ev, obj) => firstSafe(ev, obj, ["stay", "downsize"], (e) => `Needs are safe staying put (${percent(e.metrics!.needsLast)} of market histories). Downsizing is a choice about how you want to live, not one the money forces.`),
      urgency: "later",
      leverId: "downsize",
      questions: [
        "Would we move closer to family, or somewhere easier to live in as we age?",
        "Does our state let us carry a property-tax cap or homestead benefit to the next home (Florida's \"portability\", for example)?",
        "Would we rather keep the home for the family, or spend what's in it?",
      ],
      basisOf: ({ plan: p }) => JSON.stringify(p.assets.filter((a) => a.kind === "home").map((a) => [a.id, a.sale, r2(a.value)])),
      revisitMonths: 36,
    });
  }

  const delay = availableLevers(plan, ctx.today).find((l) => l.id === "delay-purchase");
  if (delay) {
    out.push({
      key: "purchase-timing",
      stage: "legacy",
      question: delay.label.replace(/^Buy (.+) five years later$/, "When to buy $1?"),
      why: "A large purchase at the start of freedom takes money out just when a bad market would hurt most. Buying later keeps it invested and shortens the years of upkeep.",
      advisor: "planner",
      needs: ["spending", "savings"],
      after: ["freedom-date"],
      provisional: null,
      priced: true,
      options: [
        { id: "planned", label: "As planned", detail: "", current: true },
        { id: "later", label: "Five years later", detail: delay.detail, apply: delay.apply },
      ],
      advise: (ev, obj) => {
        const planned = ev.find((e) => e.option.id === "planned")?.metrics;
        const later = ev.find((e) => e.option.id === "later")?.metrics;
        if (!planned || !later) return { recommended: null, reason: "Working out the figures…", flip: null };
        if (safe(planned, obj) && planned.fundedRatio >= 1) return { recommended: "planned", reason: `Everything is funded and needs are safe (${percent(planned.needsLast)} of market histories) buying when you planned. Enjoy it sooner.`, flip: `Waiting raises the share of market histories with everything funded from ${percent(planned.lasts)} to ${percent(later.lasts)}.` };
        return { recommended: "later", reason: `Buying five years later takes funding from ${pct(planned.fundedRatio)} to ${pct(later.fundedRatio)}, and needs are safe in ${percent(later.needsLast)} of market histories.`, flip: "Renting there for a few summers first is a way to test the place before buying." };
      },
      basisOf: ({ plan: p }) => JSON.stringify(p.goals.filter((g) => g.frequency === "once").map((g) => [g.id, r2(g.amount * g.count), g.start])),
      revisitMonths: 12,
      leverId: "delay-purchase",
    });
  }

  return out;
}

export const legacy: StageModule = {
  id: "legacy", title: "Home and legacy", heading: "The home, and what you leave", lead: "Where you'll live, what you'll buy, and how much you mean to pass on.",
  decide,
};
