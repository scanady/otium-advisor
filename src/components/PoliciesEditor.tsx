import { ChevronDown, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { project, type PolicyOutlook, type Result } from "../engine";
import { money, monthLabelLong } from "../format";
import { useToday } from "./today";
import { newPolicy, policyLabel, type Plan, type Policy, type When } from "../plan";
import type { UpdatePlan } from "../pages/types";
import { AnnualField, AutoName, Field, NumberField, Segmented, WhenPicker } from "./fields";
import "./PoliciesEditor.css";

interface Props {
  plan: Plan;
  update: UpdatePlan;
  /** The plan before this session, to show "was" beside the death benefit (check-in). */
  before?: Plan;
  /** The projection of this plan, if the page already has one; otherwise it's worked out here. */
  result?: Result;
}

/**
 * Life insurance on one of you, or on both (pays at the second death). Premiums are a cost from
 * freedom; a payout joins savings, or goes to your heirs when it's the last death.
 */
export function PoliciesEditor({ plan, update, before, result }: Props) {
  const today = useToday();
  const computed = useMemo(() => (result ? null : project(plan, { today, runs: 0, skipEarliest: true })), [plan, result, today]);
  const outlook = (result ?? computed)?.policies ?? [];
  const couple = plan.people.length > 1;

  const patch = (id: string, change: Partial<Policy>) => update((p) => ({ ...p, policies: p.policies.map((x) => (x.id === id ? { ...x, ...change } : x)) }));
  const add = (insured: Policy["insured"]) => update((p) => ({ ...p, policies: [...p.policies, newPolicy(insured)] }));
  const remove = (id: string) => {
    const gone = plan.policies.find((x) => x.id === id);
    update((p) => ({ ...p, policies: p.policies.filter((x) => x.id !== id) }), { undo: gone ? `Removed ${policyLabel(gone, plan.people)}` : undefined });
  };
  const nameOf = (i: number) => plan.people[i]?.name?.trim() || `Person ${i + 1}`;

  return (
    <div className="pol">
      {plan.policies.length === 0 && <p className="pol__empty">No life insurance in the plan. Add a policy if you have one, through work or on your own.</p>}
      <ul className="pol__list">
        {plan.policies.map((pol) => (
          <li key={pol.id}>
            <PolicyCard
              policy={pol}
              plan={plan}
              was={before?.policies.find((x) => x.id === pol.id)}
              outlook={outlook.find((o) => o.id === pol.id)}
              patch={(change) => patch(pol.id, change)}
              remove={() => remove(pol.id)}
              nameOf={nameOf}
            />
          </li>
        ))}
      </ul>
      <div className="pol__add">
        <span>Add</span>
        {plan.people.map((_, i) => (
          <button key={i} type="button" className="pol__chip" onClick={() => add(i as 0 | 1)}>
            <Plus size={13} strokeWidth={2.4} aria-hidden /> Add a policy on {nameOf(i)}
          </button>
        ))}
        {couple && (
          <button type="button" className="pol__chip" onClick={() => add("both")}>
            <Plus size={13} strokeWidth={2.4} aria-hidden /> Second-to-die
          </button>
        )}
      </div>
    </div>
  );
}

interface CardProps {
  policy: Policy;
  plan: Plan;
  was?: Policy;
  outlook?: PolicyOutlook;
  patch: (change: Partial<Policy>) => void;
  remove: () => void;
  nameOf: (i: number) => string;
}

function PolicyCard({ policy: p, plan, was, outlook, patch, remove, nameOf }: CardProps) {
  const label = policyLabel(p, plan.people);
  const couple = plan.people.length > 1;
  const insuredValue = p.insured === "both" ? "both" : String(p.insured);

  const setInsured = (value: string) => {
    const insured: Policy["insured"] = value === "both" ? "both" : (Number(value) as 0 | 1);
    const ends: When | null = p.kind === "term" ? (insured === "both" ? null : { type: "age", person: insured, age: 65 }) : null;
    patch({ insured, ends });
  };
  const setKind = (kind: Policy["kind"]) => {
    if (kind === p.kind) return;
    patch({ kind, ends: kind === "term" ? newPolicy(p.insured).ends : null });
  };

  const gone = was && Math.abs(was.benefit - p.benefit) > 0.5 ? was.benefit : undefined;
  // New, empty policies open for entry; filled-in ones start as a one-line summary.
  const [open, setOpen] = useState(() => p.benefit === 0);
  const summary = [money(p.benefit), p.premium ? `${money(p.premium)} a year` : null, p.kind === "term" ? "term" : "permanent"].filter(Boolean).join(" · ");

  return (
    <div className="pol__card">
      <div className="pol__top">
        <span className="pol__icon" aria-hidden>
          <ShieldCheck size={18} strokeWidth={1.9} />
        </span>
        <span className="pol__name">
          <AutoName thing="Policy" value={p.name} auto={policyLabel({ ...p, name: "" }, plan.people)} onChange={(name) => patch({ name })} />
          {!open && <small className="pol__summary num">{summary}</small>}
        </span>
        <button type="button" className="icon-btn pol__toggle" aria-expanded={open} aria-label={open ? `Close ${label}` : `Open ${label}`} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={16} strokeWidth={1.8} aria-hidden className={open ? "is-open" : undefined} />
        </button>
        <button type="button" className="icon-btn" aria-label={`Remove ${label}`} onClick={remove}>
          <Trash2 size={16} strokeWidth={1.8} />
        </button>
      </div>

      {open && (
      <div className="pol__grid">
        <Field label="Insured">
          <select aria-label={`${label}: who is insured`} value={insuredValue} onChange={(e) => setInsured(e.target.value)}>
            {plan.people.map((_, i) => (
              <option key={i} value={String(i)}>
                {nameOf(i)}
              </option>
            ))}
            {(couple || p.insured === "both") && <option value="both">Both: second-to-die</option>}
          </select>
        </Field>
        <Field label="Kind" hint={p.kind === "term" ? "Pays only if they die before it ends." : "Pays whenever they die."}>
          <Segmented
            label={`${label}: kind`}
            size="sm"
            value={p.kind}
            options={[
              { value: "term", label: "Term" },
              { value: "permanent", label: "Permanent" },
            ]}
            onChange={setKind}
          />
        </Field>
        <Field label="Death benefit" hint="Paid when they die, in dollars of the day: it isn't raised for inflation.">
          <span className="pol__val">
            <NumberField label={`${label}: death benefit`} kind="money" min={0} value={p.benefit} onChange={(benefit) => patch({ benefit })} />
            {gone !== undefined && (
              <small className={p.benefit >= gone ? "pol__was is-up" : "pol__was is-down"}>
                was {money(gone)} ({p.benefit >= gone ? "+" : "−"}
                {money(Math.abs(p.benefit - gone))})
              </small>
            )}
          </span>
        </Field>
        <AnnualField label="Premium" amountLabel={`${label}: premium`} hint="Fixed dollars of the day. Counted as a cost from freedom; your pay covers it before." value={p.premium} onChange={(premium) => patch({ premium })} />
        {p.kind === "term" && (
          <Field label="Cover ends">
            {p.ends ? (
              <div className="pol__ends">
                <WhenPicker label={`${label}: cover ends`} value={p.ends} people={plan.people} onChange={(ends) => patch({ ends })} />
                <button type="button" className="btn btn--line btn--sm" onClick={() => patch({ ends: null })}>
                  No end date
                </button>
              </div>
            ) : (
              <div className="pol__ends">
                <span className="pol__none">No end date</span>
                <button type="button" className="btn btn--line btn--sm" onClick={() => patch({ ends: newPolicy(p.insured === "both" ? 0 : p.insured).ends })}>
                  Set an end
                </button>
              </div>
            )}
          </Field>
        )}
      </div>
      )}

      <Outlook policy={p} outlook={outlook} />
    </div>
  );
}

/** What the engine makes of the plan for this policy. */
function Outlook({ policy, outlook }: { policy: Policy; outlook?: PolicyOutlook }) {
  if (!outlook || policy.benefit <= 0) return null;
  if (outlook.pays === null) {
    return (
      <p className="pol__outlook">
        Cover ends before it would pay in the plan as it stands; its job is protecting the other of you if one dies early (see Explore).
      </p>
    );
  }
  return (
    <p className="pol__outlook">
      {outlook.toLegacy ? (
        <>
          Pays <b className="num">{money(outlook.benefit)}</b> at the second death, to your heirs.
        </>
      ) : (
        <>
          Pays <b className="num">{money(outlook.benefit)}</b> in {monthLabelLong(outlook.pays)} in the plan as it stands.
        </>
      )}
    </p>
  );
}
