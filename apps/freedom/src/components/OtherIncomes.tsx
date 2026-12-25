import { ChevronDown, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { money, percent } from "@kumiren/engine/format";
import { INCOME_SOURCES, SURVIVOR_SOURCES, incomeLabel, newIncome, type IncomeSource, type IncomeStream, type Plan } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import { AddRow } from "@kumiren/ui/AddRow";
import type { UpdatePlan } from "../pages/types";
import { OtherIncomeFields } from "./OtherIncomeFields";
import "./OtherIncomes.css";

type OtherIncome = Extract<IncomeStream, { kind: "other" }>;

const SOURCES: IncomeSource[] = ["pension", "work", "annuity", "other"];

/** Pensions, part-time work, annuities and the like: a row each, opened to change, and one way to add. Money and Set up both use it. */
export function OtherIncomes({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const { people } = plan;
  const others = plan.income.filter((s): s is OtherIncome => s.kind === "other");
  /** The rows open now. One just added opens for entry. */
  const [open, setOpen] = useState<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  /** After adding, focus the new amount; after removing, the next row (or the add row), never the page. */
  const pending = useRef<string[] | null>(null);
  useEffect(() => {
    const css = pending.current;
    if (!css) return;
    pending.current = null;
    const el = css.map((c) => root.current?.querySelector<HTMLElement>(c)).find(Boolean);
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  }, [plan.income]);

  /** What a couple hasn't said yet about this income, for its closed row. */
  const gap = (s: OtherIncome) => {
    if (people.length < 2) return null;
    if (s.owner === undefined) return "whose is it?";
    if (s.owner === "joint" || s.payout === "once" || s.survivor !== undefined || !SURVIVOR_SOURCES.includes(s.source)) return null;
    const other = s.owner === 0 ? 1 : 0;
    return `what would ${nameOf(people[other], other)} keep?`;
  };

  const patch = (id: string, change: Partial<OtherIncome>) => update((p) => ({ ...p, income: p.income.map((s) => (s.id === id ? ({ ...s, ...change } as IncomeStream) : s)) }));
  const add = (source: IncomeSource) => {
    const added = newIncome(source);
    pending.current = [`[data-income="${added.id}"] input[inputmode="decimal"]`];
    setOpen((all) => [...all, added.id]);
    update((p) => ({ ...p, income: [...p.income, added] }));
  };
  const remove = (s: OtherIncome) => {
    const at = others.findIndex((x) => x.id === s.id);
    const next = others[at + 1] ?? others[at - 1];
    pending.current = [...(next ? [`[data-income="${next.id}"] .item__head`] : []), ".addrow button"];
    update((p) => ({ ...p, income: p.income.filter((x) => x.id !== s.id) }), { undo: `Removed ${incomeLabel(s, people)}` });
  };

  return (
    <div className="incomes" ref={root}>
      {others.length > 0 && (
        <ul className="items">
          {others.map((s) => {
            const label = incomeLabel(s, people);
            const isOpen = open.includes(s.id);
            return (
              <li key={s.id} id={s.id} data-income={s.id}>
                <button type="button" className="item__head" aria-expanded={isOpen} onClick={() => setOpen((all) => (isOpen ? all.filter((id) => id !== s.id) : [...all, s.id]))}>
                  <span className="item__name">
                    <b>{label}</b>
                    <small>
                      {[s.name.trim() && INCOME_SOURCES[s.source].label, s.payout === "once" ? "Lump sum" : s.indexed ? "Rises with inflation" : s.rise ? `Rises ${percent(s.rise)} a year` : "Fixed amount", gap(s)].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <span className="item__value num">{s.amount > 0 ? `${money(s.amount)}${s.payout === "once" ? " once" : " a year"}` : "No amount yet"}</span>
                  <ChevronDown size={18} aria-hidden />
                </button>
                {isOpen && (
                  <div className="item__body">
                    <div className="incomes__fields">
                      <OtherIncomeFields income={s} people={people} onChange={(change) => patch(s.id, change)} />
                    </div>
                    <button type="button" className="btn btn--quiet btn--sm item__remove" onClick={() => remove(s)}>
                      <Trash2 size={15} aria-hidden /> Remove {label}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <AddRow label="Add income" options={SOURCES.map((k) => ({ key: k, label: INCOME_SOURCES[k].label, onAdd: () => add(k) }))} />
    </div>
  );
}
