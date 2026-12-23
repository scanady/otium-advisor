import type { Relation, Relative } from "@kumiren/engine/estate";
import { newId } from "@kumiren/engine/plan";
import { AddRow } from "@kumiren/ui/AddRow";
import { Field, Segmented } from "@kumiren/ui/fields";
import { Switch } from "@kumiren/ui/Switch";
import { Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { ageIn, asOne, namer, RELATION, withoutRelative, type PageProps } from "./model";

/** A year as typed: empty until it is one, so nobody has to give it. */
export function YearField({ label, value, from = 1901, to, onChange }: { label: string; value: number | null; from?: number; to: number; onChange: (y: number | null) => void }) {
  return (
    <label className="field__label">
      <span>{label}</span>
      <input
        className="text-input es-year"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        defaultValue={value ? String(value) : ""}
        onChange={(e) => {
          const n = Number(e.target.value.trim());
          onChange(/^\d{4}$/.test(e.target.value.trim()) && n >= from && n <= to ? n : null);
        }}
      />
    </label>
  );
}

/** The one or two people whose estate this is. */
export function You({ doc, update, today, planned }: PageProps) {
  const { household, estate } = doc;
  const two = household.people.length > 1;
  const kept = two && planned.has(household.people[1].id);
  const setPerson = (id: string, patch: { name?: string; birthYear?: number }) => update((d) => ({ ...d, household: { ...d.household, people: d.household.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) } }));
  return (
    <div className="es-form">
      {!kept && (
        <div className="field">
          <span className="field__label">One of you, or two?</span>
          <Segmented
            label="One of you, or two?"
            value={two ? "two" : "one"}
            options={[{ value: "one", label: "Just me" }, { value: "two", label: "The two of us" }]}
            onChange={(v) =>
              v === "two"
                ? update((d) => ({ ...d, household: { ...d.household, people: [...d.household.people, { id: newId(), name: "", birthYear: 0, birthMonth: 1 }] } }))
                : update(asOne, household.people[1].name ? { undo: `Removed ${household.people[1].name}` } : undefined)
            }
          />
        </div>
      )}
      {household.people.map((p, i) => (
        <div className="es-pair" key={p.id}>
          <Field label={two ? (i === 0 ? "First person's name" : "Second person's name") : "Your name"}>
            <input className="text-input" value={p.name} autoComplete="off" onChange={(e) => setPerson(p.id, { name: e.target.value })} />
          </Field>
          <YearField label={two ? `${p.name.trim() || (i === 0 ? "First person" : "Second person")}'s birth year` : "Your birth year"} value={p.birthYear || null} to={today.getFullYear()} onChange={(y) => setPerson(p.id, { birthYear: y ?? 0 })} />
        </div>
      ))}
      {two && (
        <div className="field">
          <span className="field__label">Are you married to each other?</span>
          <Segmented label="Are you married to each other?" value={estate.married === null ? null : estate.married ? "yes" : "no"} options={[{ value: "yes", label: "Married" }, { value: "no", label: "Not married" }]} onChange={(v) => update((d) => ({ ...d, estate: { ...d.estate, married: v === "yes" } }))} />
          <p className="field__hint">It changes the tax one of you would owe on the other's accounts, and what state law says.</p>
        </div>
      )}
      <Field label="Which state do you live in?" hint="State law decides whatever a will or a form doesn't.">
        <select value={household.state ?? ""} onChange={(e) => update((d) => ({ ...d, household: { ...d.household, state: e.target.value || null } }))}>
          <option value="">Choose a state</option>
          <option value="FL">Florida</option>
          <option value="NC">North Carolina</option>
          <option value="other">Another state</option>
        </select>
      </Field>
    </div>
  );
}

const ADD: Relation[] = ["child", "grandchild", "partner", "parent", "sibling", "other", "charity"];

/** Everyone who might get something. `open` is the one an address points at. */
export function Relatives({ doc, update, today, open }: PageProps & { open?: string }) {
  const { relatives } = doc.estate;
  const name = namer(doc);
  const added = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = added.current ?? open;
    if (!id) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    added.current = null;
  }, [open, relatives.length]);
  const set = (id: string, patch: Partial<Relative>) => update((d) => ({ ...d, estate: { ...d.estate, relatives: d.estate.relatives.map((r) => (r.id === id ? { ...r, ...patch } : r)) } }));
  const children = relatives.filter((r) => r.relation === "child");
  const kinds = ADD.filter((k) => (k !== "grandchild" || children.length > 0) && (k !== "partner" || doc.household.people.length === 1));
  return (
    <div className="es-list" ref={list}>
      {relatives.map((r) => {
        const age = ageIn(r, today);
        return (
          <div className="es-person" key={r.id} data-id={r.id}>
            <div className="es-person__fields">
              <Field label={r.relation === "charity" ? "Charity's name" : `${RELATION[r.relation]}'s name`}>
                <input className="text-input" value={r.name} autoComplete="off" onChange={(e) => set(r.id, { name: e.target.value })} />
              </Field>
              {r.relation !== "charity" && <YearField label={`Birth year${age !== null ? ` (about ${age})` : ""}`} value={r.birthYear} to={today.getFullYear()} onChange={(birthYear) => set(r.id, { birthYear })} />}
              {r.relation === "grandchild" && children.length > 0 && (
                <Field label="Whose child">
                  <select value={r.parent ?? ""} onChange={(e) => set(r.id, { parent: e.target.value || null })}>
                    <option value="">Not listed</option>
                    {children.map((c) => (
                      <option key={c.id} value={c.id}>
                        {name(c.id)}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <button
                type="button"
                className="icon-btn es-person__remove"
                aria-label={`Remove ${name(r.id)}`}
                title={`Remove ${name(r.id)}`}
                onClick={() => {
                  const next = relatives[relatives.indexOf(r) + 1] ?? relatives[relatives.indexOf(r) - 1];
                  update((d) => withoutRelative(d, r.id), { undo: `Removed ${name(r.id)}` });
                  requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(next ? `[data-id="${CSS.escape(next.id)}"] input` : ".addrow__btn")?.focus());
                }}
              >
                <Trash2 size={17} aria-hidden />
              </button>
            </div>
            {r.relation !== "charity" && (
              <div className="es-switch">
                <Switch checked={r.benefits} label={`${name(r.id)} gets SSI or Medicaid`} onChange={(benefits) => set(r.id, { benefits })} />
                <span>
                  Gets SSI or Medicaid{r.benefits && <small>Money left straight to them could end it. A special needs trust can hold it instead.</small>}
                </span>
              </div>
            )}
          </div>
        );
      })}
      <AddRow
        label="Add someone"
        options={kinds.map((relation) => ({
          key: relation,
          label: relation === "other" ? "Someone else" : relation === "sibling" ? "Brother or sister" : RELATION[relation],
          onAdd: () => {
            const id = newId();
            added.current = id;
            update((d) => ({ ...d, estate: { ...d.estate, relatives: [...d.estate.relatives, { id, name: "", relation, birthYear: null, parent: relation === "grandchild" && children.length === 1 ? children[0].id : null, benefits: false }] } }));
          },
        }))}
      />
    </div>
  );
}
