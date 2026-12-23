import { ChevronDown, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { project, type PolicyOutlook, type Result } from "@kumiren/engine";
import { estimate, money, monthLabelLong } from "@kumiren/engine/format";
import { useToday } from "./today";
import { newPolicy, policyLabel, type Plan, type Policy, type When } from "@kumiren/engine/plan";
import type { UpdatePlan } from "../pages/types";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { AnnualField, AutoName, WhenPicker } from "./fields";
import { AddRow } from "@kumiren/ui/AddRow";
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
  const root = useRef<HTMLDivElement>(null);
  /** After an add or a removal the control that was pressed is gone or moved: land on the new benefit, or on the next policy (or the add row). */
  const pending = useRef<{ add: string } | { next: string | null } | null>(null);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const card = (id: string | null) => (id ? root.current?.querySelector<HTMLElement>(`[data-policy="${id}"]`) : null);
    if ("add" in p) {
      const input = card(p.add)?.querySelector<HTMLElement>('[data-ctl="benefit"] input');
      input?.focus();
      input?.scrollIntoView({ block: "center" });
    } else {
      (card(p.next)?.querySelector<HTMLElement>('[data-ctl="remove"]') ?? root.current?.querySelector<HTMLElement>(".addrow__btn"))?.focus();
    }
  }, [plan.policies]);

  const add = (insured: Policy["insured"]) => {
    const made = newPolicy(insured);
    pending.current = { add: made.id };
    update((p) => ({ ...p, policies: [...p.policies, made] }));
  };
  const remove = (id: string) => {
    const at = plan.policies.findIndex((x) => x.id === id);
    const gone = plan.policies[at];
    pending.current = { next: (plan.policies[at + 1] ?? plan.policies[at - 1])?.id ?? null };
    update((p) => ({ ...p, policies: p.policies.filter((x) => x.id !== id) }), { undo: gone ? `Removed ${policyLabel(gone, plan.people)}` : undefined });
  };
  const nameOf = (i: number) => plan.people[i]?.name?.trim() || `Person ${i + 1}`;

  return (
    <div className="pol" ref={root}>
      {plan.policies.length === 0 && <p className="pol__empty">No life insurance in the plan. Add a policy if you have one, through work or on your own.</p>}
      <ul className="pol__list">
        {plan.policies.map((pol) => (
          <li key={pol.id} id={pol.id} data-policy={pol.id}>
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
      <AddRow
        label="Add a policy"
        options={[
          ...plan.people.map((_, i) => ({ key: `on-${i}`, label: `On ${nameOf(i)}`, name: `Add a policy on ${nameOf(i)}`, onAdd: () => add(i as 0 | 1) })),
          ...(couple ? [{ key: "both", label: "Second-to-die", name: "Add a second-to-die policy", onAdd: () => add("both") }] : []),
        ]}
      />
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
  const summary =
    p.benefit > 0
      ? [money(p.benefit), p.premium ? `${money(p.premium)} a year` : null, p.kind === "term" ? "term" : "permanent"].filter(Boolean).join(" · ")
      : [p.premium ? `${money(p.premium)} a year` : null, "no death benefit yet"].filter(Boolean).join(" · ");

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
        <button type="button" className="icon-btn" data-ctl="remove" aria-label={`Remove ${label}`} onClick={remove}>
          <Trash2 size={16} strokeWidth={1.8} />
        </button>
      </div>

      {open && (
      <div className="pol__grid">
        <Field label="Insured">
          <Segmented
            size="sm"
            label={`${label}: who is insured`}
            value={insuredValue}
            options={[
              ...plan.people.map((_, i) => ({ value: String(i), label: nameOf(i) })),
              ...(couple || p.insured === "both" ? [{ value: "both", label: "Both: second-to-die" }] : []),
            ]}
            onChange={setInsured}
          />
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
          <span className="pol__val" data-ctl="benefit">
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
          <Field label="Cover ends" hint={p.ends ? undefined : "Pays whenever they die, however old."}>
            <div className="pol__ends">
              <Segmented
                size="sm"
                label={`${label}: does the cover end`}
                value={p.ends ? "ends" : "none"}
                options={[
                  { value: "ends", label: "Ends" },
                  { value: "none", label: "No end date" },
                ]}
                onChange={(v) => patch({ ends: v === "none" ? null : newPolicy(p.insured === "both" ? 0 : p.insured).ends })}
              />
              {p.ends && <WhenPicker label={`${label}: cover ends`} value={p.ends} people={plan.people} onChange={(ends) => patch({ ends })} />}
            </div>
          </Field>
        )}
      </div>
      )}

      <Outlook policy={p} outlook={outlook} couple={plan.people.length > 1} />
    </div>
  );
}

/** What the engine makes of the plan for this policy. The engine's figure is in today's dollars; the typed benefit is not raised for prices. */
function Outlook({ policy, outlook, couple }: { policy: Policy; outlook?: PolicyOutlook; couple: boolean }) {
  // The premium is a cost in the plan either way; only the payout waits for a figure.
  if (policy.benefit <= 0) return <p className="pol__outlook">Its premium is counted; the payout isn't until you enter the death benefit.</p>;
  if (!outlook) return null;
  if (outlook.pays === null) {
    return (
      <p className="pol__outlook">
        {couple
          ? `In the plan as it stands this cover ends before it would pay. It is there in case one of you dies early, which the plan doesn't assume; "If one of you died early" above shows that case.`
          : "In the plan as it stands this cover ends before it would pay: it is there in case of an early death, which the plan doesn't assume. Explore can show that case."}
      </p>
    );
  }
  const when = outlook.toLegacy ? "at the second death" : `in ${monthLabelLong(outlook.pays)}`;
  const same = Math.abs(outlook.benefit - policy.benefit) < policy.benefit * 0.01;
  return (
    <p className="pol__outlook">
      {same ? (
        <>
          Pays <b className="num">{money(policy.benefit)}</b> {when}
          {outlook.toLegacy ? ", to your heirs" : " in the plan as it stands"}.
        </>
      ) : (
        <>
          Worth about <b className="num">{estimate(outlook.benefit)}</b> in today's dollars {when}
          {outlook.toLegacy ? ", to your heirs" : ""}: the <span className="num">{money(policy.benefit)}</span> doesn't rise with prices.
        </>
      )}
    </p>
  );
}
