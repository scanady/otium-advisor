import { removeGoal } from "@kumiren/engine/assets";
import { fundedPercent } from "@kumiren/engine/format";
import { nameOf } from "@kumiren/engine/people";
import { listedGoals, withPriority, PRIORITY_LABEL, type Priority, type Vote } from "@kumiren/engine/plan";
import { r2, PRIORITY_RANK } from "./helpers";
import { meetsBars } from "./answer";
import { barsText, standingText } from "./objective";
import type { Decision, DecisionContext, Option, StageModule } from "./types";

function decide(ctx: DecisionContext): Decision[] {
  const { plan, couple } = ctx;
  const out: Decision[] = [];

  /* --- goals */

  const names = plan.people.map((p, i) => nameOf(p, i));
  if (couple) {
    for (const g of listedGoals(plan)) {
      const [a, b] = g.votes;
      if (!a || !b || a === b) continue;
      const votes = [a, b] as Vote[];
      const given = votes.filter((v): v is Priority => v !== "skip");
      const options: Option[] = (["need", "want", "wish"] as Priority[]).map((p) => ({
        id: p,
        label: PRIORITY_LABEL[p],
        detail: votes.map((v, k) => (v === p ? names[k] : null)).filter(Boolean).join(" and ") + (votes.includes(p) ? "'s view" : "Neither of you said this"),
        apply: (q) => withPriority({ ...q, goals: q.goals.map((x) => (x.id === g.id ? { ...x, votes: x.votes.map(() => p) } : x)) }, g.id, p),
        current: g.priority === p,
      }));
      options.push({ id: "skip", label: "Leave it out", detail: votes.includes("skip") ? `${names[votes.indexOf("skip")]}'s view` : "Neither of you said this", apply: (q) => removeGoal(q, g.id) });
      // The two views, higher priority first; "skip" last.
      const order = [...given.sort((x, y) => PRIORITY_RANK[x] - PRIORITY_RANK[y]), ...(votes.includes("skip") ? ["skip"] : [])];
      out.push({
        key: `goal-priority:${g.id}`,
        stage: "goals",
        question: `What is ${g.name.trim() ? `"${g.name}"` : "this goal"} to the plan?`,
        why: `${names[0]} sees it as ${PRIORITY_LABEL[a].toLowerCase()}, ${names[1]} as ${PRIORITY_LABEL[b].toLowerCase()}. The plan uses one priority; a need is funded before anything else.`,
        advisor: "you",
        needs: ["spending"],
        after: [],
        provisional: null,
        priced: true,
        options,
        advise: (ev, obj) => {
          // Moving a goal down a tier makes needs look safer without funding anything more, so the
          // advice never trades a view for a better needs figure: it keeps the more cautious view and
          // says what that costs.
          const first = ev.find((x) => x.option.id === order[0]);
          const m = first?.metrics;
          if (!first || !m) return { recommended: null, reason: "Working out the figures…", flip: null };
          const lower = order[1] ? ev.find((x) => x.option.id === order[1])?.metrics : undefined;
          const reason = meetsBars(m, obj)
            ? `The higher of your two views, and both bars still hold. ${standingText(m)}`
            : `The higher of your two views. It misses a bar. ${barsText(obj)} Here: ${standingText(m)} Calling it something lower would raise those figures without funding anything more, so close the gap with the freedom date or saving instead.`;
          const flip = lower ? `As "${PRIORITY_LABEL[order[1] as Priority] ?? "left out"}", the plan funds ${fundedPercent(lower.coreOnPlan)} of the core on your plan, against ${fundedPercent(m.coreOnPlan)}.` : null;
          return { recommended: first.option.id, reason, flip };
        },
        urgency: "soon",
        questions: [`What would we each give up to keep ${g.name.trim() || "this goal"}?`, `On ${g.name.trim() || "this goal"}, do we differ about the goal itself, or its size or timing?`],
        basisOf: ({ plan: q }) => {
          const x = q.goals.find((y) => y.id === g.id);
          return JSON.stringify(x ? [r2(x.amount * x.count), x.frequency, x.everyYears, x.start, x.end] : null);
        },
        revisitMonths: null,
      });
    }
  }

  return out;
}

export const goals: StageModule = {
  id: "goals", title: "Goals", heading: "Agree what the plan funds", lead: "Where you see a goal differently, settle the priority the plan should use. Each choice shows what it does to the rest.",
  decide,
};
