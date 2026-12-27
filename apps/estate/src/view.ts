import type { Rule } from "@kumiren/engine/estate";
import { advise, roleOf, rolesFor, termsFor, type Advice, type RoleInfo, type Term } from "@kumiren/engine/estateAdvice";
import { COMPANY, draftFactsOf, heirsRule, situationOf, type Design, type EstatePlan, type Situation } from "@kumiren/engine/estatePlan";
import type { Packet } from "@kumiren/engine/estateDrafts";
import { draftsFor } from "@kumiren/engine/papers/states";
import type { Progress } from "@kumiren/engine/estateSteps";
import type { Raw } from "@kumiren/engine/household";
import { namer, type PageProps, type Update } from "./model";
import type { Doc } from "./store";

/** The plan as it stands, worked out from what they've said: suggestions where they haven't chosen. */
export interface View {
  s: Situation;
  plan: EstatePlan;
  advice: Advice | null;
  /** Theirs, or the one suggested. */
  design: Design;
  trust: boolean;
  roles: RoleInfo[];
  terms: Term[];
  name: (id: string) => string;
  /** Who has a job: a name, "a trust company", or null. */
  who: (role: RoleInfo["role"]) => string | null;
  /** The papers written from what they've said; null where there are no clauses for their state. */
  papers: Packet | null;
  /** What is still missing before there is anything to advise on, and where to say it. */
  blocked: { why: string; at: string; action: string } | null;
}

export interface PlanProps extends PageProps {
  view: View;
}

export function viewOf(doc: Doc, today: Date, freedom: Raw | null): View {
  const s = situationOf(doc.household, doc.estate, today.getFullYear(), freedom, today);
  const { plan } = doc.estate;
  const advice = advise(s, doc.estate);
  const design = plan.design ?? advice?.design ?? "will";
  const roles = rolesFor(s, doc.estate, design);
  const known = namer(doc);
  const name = (id: string) => (id === COMPANY ? "a trust company" : known(id));
  const others = doc.estate.relatives.length > 0;
  return {
    s, plan, advice, design, trust: design !== "will", roles, terms: termsFor(s, doc.estate, design), name,
    who: (role) => { const info = roles.find((r) => r.role === role); const id = info ? roleOf(info, doc.estate) : null; return id === null ? null : name(id); },
    papers: draftsFor(doc.household, doc.estate, draftFactsOf(doc.estate), today),
    blocked:
      s.heirs.length === 0
        ? others
          ? { why: "First say who it should go to in the end.", at: "#/matters", action: "Say who it goes to" }
          : { why: "First add the people in your life, or a charity: there's nobody listed yet for it to go to.", at: "#/people", action: "Add someone" }
        : plan.aim === null
          ? { why: "First say what the money should do once you're gone. That decides most of it.", at: "#/matters", action: "Start with what matters" }
          : null,
  };
}

export const setPlan = (update: Update, patch: Partial<EstatePlan>, undo?: string) => update((d) => ({ ...d, estate: { ...d.estate, plan: { ...d.estate.plan, ...patch } } }), undo ? { undo } : undefined);
/** Keeps what they said about one step to carry the plan out. */
export const setStep = (update: Update, id: string, patch: Partial<Progress>, undo?: string) =>
  update((d) => {
    const { plan } = d.estate;
    const next = Object.fromEntries(Object.entries({ ...plan.steps[id], ...patch }).filter(([, v]) => v !== undefined));
    return { ...d, estate: { ...d.estate, plan: { ...plan, steps: { ...plan.steps, [id]: next } } } };
  }, undo ? { undo } : undefined);
/** Marks a page as gone through, and moves on. */
export function agree({ update, view }: PlanProps, page: string, next: string) {
  if (!view.plan.agreed.includes(page)) setPlan(update, { agreed: [...view.plan.agreed, page] });
  location.hash = next;
}

/** A capital to start a sentence or stand as a label. */
export const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Who shares it in the end, as they've said or as assumed. */
export const heirsOf = (doc: Doc): Rule => heirsRule(doc.estate);
