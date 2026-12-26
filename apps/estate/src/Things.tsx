import type { Document, Passes, Thing } from "@kumiren/engine/estate";
import type { Household } from "@kumiren/engine/household";
import { estimate, money } from "@kumiren/engine/format";
import { ACCOUNT_KINDS, ASSET_KINDS, newId, type AccountKind, type AssetKind } from "@kumiren/engine/plan";
import { AddRow } from "@kumiren/ui/AddRow";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { Switch } from "@kumiren/ui/Switch";
import { ChevronDown, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { YearField } from "./People";
import { RuleEditor } from "./RuleEditor";
import { asAccounts, blankRoute, choices, goesWords, namer, setAccounts, setRoute, setWill, shortcuts, willOf, type PageProps } from "./model";

type Accounts = Household["savings"]["accounts"];

function Owner({ household, value, joint, label, onChange }: { household: Household; value: string; joint?: string; label: string; onChange: (id: string) => void }) {
  if (household.people.length < 2) return null;
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {household.people.map((p, i) => (
          <option key={p.id} value={p.id}>
            {p.name.trim() || `Person ${i + 1}`}
          </option>
        ))}
        {joint && <option value={joint}>Both of you</option>}
      </select>
    </Field>
  );
}

/** What a thing is and what it is worth: shared with the freedom plan. */
function Facts({ thing, doc, update, year }: { thing: Thing; year: number } & Pick<PageProps, "doc" | "update">) {
  const { household } = doc;
  const id = thing.key.slice(thing.key.indexOf(":") + 1);
  if (thing.what === "account") {
    const a = household.savings.accounts.find((x) => x.id === id);
    if (!a) return null;
    const set = (patch: Partial<Accounts[number]>) => update((d) => ({ ...d, household: setAccounts(d.household, d.household.savings.accounts.map((x) => (x.id === id ? { ...x, ...patch } : x))) }));
    const alone = ACCOUNT_KINDS[a.kind].bucket !== "taxable" && ACCOUNT_KINDS[a.kind].bucket !== "cash";
    return (
      <div className="es-facts">
        <Field label="Kind of account">
          <select
            value={a.kind}
            onChange={(e) => {
              const kind = e.target.value as AccountKind;
              const { bucket } = ACCOUNT_KINDS[kind];
              // A retirement account or HSA has one owner.
              set({ kind, ...(bucket !== "taxable" && bucket !== "cash" && a.owner === "joint" ? { owner: household.people[0].id } : {}) });
            }}
          >
            {(Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((k) => (
              <option key={k} value={k}>
                {ACCOUNT_KINDS[k].label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Where it's held">
          <input className="text-input" value={a.provider} autoComplete="off" onChange={(e) => set({ provider: e.target.value })} />
        </Field>
        <Owner household={household} label="Whose" value={a.owner} joint={alone ? undefined : "joint"} onChange={(owner) => set({ owner })} />
        <Field label="Balance today">
          <NumberField kind="money" value={a.balance} onChange={(balance) => set({ balance })} />
        </Field>
      </div>
    );
  }
  if (thing.what === "asset") {
    const a = household.assets.find((x) => x.id === id);
    if (!a) return null;
    const set = (patch: Partial<Household["assets"][number]>) => update((d) => ({ ...d, household: { ...d.household, assets: d.household.assets.map((x) => (x.id === id ? { ...x, ...patch } : x)) } }));
    return (
      <div className="es-facts">
        <Field label="What you call it">
          <input className="text-input" value={a.name} autoComplete="off" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Owner household={household} label="Whose" value={a.owner} joint="joint" onChange={(owner) => set({ owner })} />
        <Field label="Worth today">
          <NumberField kind="money" value={a.value} onChange={(value) => set({ value })} />
        </Field>
        <Field label="Still owed on it">
          <NumberField kind="money" value={a.loan?.balance ?? 0} onChange={(balance) => set({ loan: balance > 0 ? { rate: 0, monthlyPayment: 0, ...a.loan, balance } : null })} />
        </Field>
      </div>
    );
  }
  const p = household.policies.find((x) => x.id === id);
  if (!p) return null;
  const set = (patch: Partial<Household["policies"][number]>) => update((d) => ({ ...d, household: { ...d.household, policies: d.household.policies.map((x) => (x.id === id ? { ...x, ...patch } : x)) } }));
  return (
    <div className="es-facts">
      <Field label="Kind of cover">
        <select value={p.kind} onChange={(e) => set(e.target.value === "permanent" ? { kind: "permanent", ends: null } : { kind: "term", ends: undefined })}>
          <option value="term">Term: ends on a date</option>
          <option value="permanent">Permanent: whole or universal</option>
        </select>
      </Field>
      <Owner household={household} label="Whose life it's on" value={p.insured} joint="both" onChange={(insured) => set({ insured })} />
      {p.kind === "term" && <YearField label="Year it ends" value={p.ends?.year ?? null} from={year} to={year + 60} onChange={(y) => set({ ends: y === null ? undefined : { type: "year", year: y } })} />}
      <Field label="Pays">
        <NumberField kind="money" value={p.benefit} onChange={(benefit) => set({ benefit })} />
      </Field>
    </div>
  );
}

const WAY: Record<Passes, string> = { owner: "Stays with the other owner", form: "To whoever its form names", will: "By will or trust" };

/** How a thing passes, and to whom when a form on it says. */
function Goes({ thing, doc, update, things }: { thing: Thing } & Pick<PageProps, "doc" | "update" | "things">) {
  const name = namer(doc);
  const { route } = thing;
  // Everything else whose form hasn't been answered for. On the other person's, the two of you swap places.
  const alike = things.filter((t) => t.key !== thing.key && t.route.by === "form" && t.route.first.length === 0 && t.owners.length === thing.owners.length);
  const sameFor = (t: Thing) => {
    const swap = (id: string) => (t.owners[0] === thing.owners[0] ? id : id === t.owners[0] ? thing.owners[0] : id);
    return { ...route, first: route.first.map(swap), backup: route.backup.map(swap) };
  };
  const form = thing.what === "policy" ? "The policy" : "The form on it";
  return (
    <div className="es-goes">
      {thing.ways.length > 1 && (
        <div className="field">
          <span className="field__label">How it passes on</span>
          <Segmented label={`How ${thing.label} passes on`} value={route.by} options={thing.ways.map((by) => ({ value: by, label: WAY[by] }))} onChange={(by) => update((d) => setRoute(d, thing.key, by === "form" ? { ...route, by } : blankRoute(by)))} />
          <p className="field__hint">
            {route.by === "owner"
              ? "Usual for something two people own together. The deed or account papers say “right of survivorship”; check them, because not every joint title does this."
              : route.by === "form"
                ? "Some accounts and deeds can name who gets them (“payable on death” or “transfer on death”)."
                : thing.owners.length > 1
                  ? "Each of you leaves your own half."
                  : "Usual when nothing on it names anyone."}
          </p>
        </div>
      )}
      {route.by === "form" && (
        <>
          <p className="es-note">{form} decides who gets it, whatever a will says. Answer as it reads today; if you're not sure, look it up before you choose.</p>
          <RuleEditor rule={route} options={choices(doc, thing.owners, true)} shortcuts={shortcuts(doc, thing.owners)} name={name} onChange={(rule) => update((d) => setRoute(d, thing.key, { by: "form", ...rule }))} />
          {route.first.length > 0 && alike.length > 0 && (
            <p className="es-offer">
              <button type="button" className="btn btn--line btn--sm" onClick={() => update((d) => alike.reduce((all, t) => setRoute(all, t.key, sameFor(t)), d), { undo: `Said the same for ${alike.length === 1 ? alike[0].label : `${alike.length} others`}` })}>
                {alike.length === 1 ? `${alike[0].label} says the same` : `The other ${alike.length} say the same`}
              </button>
            </p>
          )}
        </>
      )}
      {route.by === "will" && thing.owners.some((id) => willOf(doc.estate, id).document === "trust") && (
        <div className="es-switch">
          <Switch checked={route.inTrust ?? false} label={`${thing.label} has been moved into the trust`} onChange={(inTrust) => update((d) => setRoute(d, thing.key, { ...blankRoute("will"), ...(inTrust && { inTrust }) }))} />
          <span>
            It has been moved into the trust
            <small>Its statement or deed shows the trust as the owner. If it doesn't, leave this off.</small>
          </span>
        </div>
      )}
      {route.by === "will" && thing.key !== "savings" && (
        <p className="es-note">
          {goesWords(thing, doc, name).text}.{" "}
          <a className="link" href="#/things/wills">
            {doc.household.people.length > 1 ? "See your wills" : "See your will"}
          </a>
        </p>
      )}
    </div>
  );
}

/** Takes a thing off the list, and what was said about it. */
const without = (doc: PageProps["doc"], key: string): PageProps["doc"] => {
  const id = key.slice(key.indexOf(":") + 1);
  const { household } = doc;
  const { [key]: _gone, ...routes } = doc.estate.routes;
  const next = key.startsWith("account:")
    ? setAccounts(household, household.savings.accounts.filter((a) => a.id !== id))
    : key.startsWith("asset:")
      ? { ...household, assets: household.assets.filter((a) => a.id !== id) }
      : { ...household, policies: household.policies.filter((p) => p.id !== id) };
  return { household: next, estate: { ...doc.estate, routes } };
};

/**
 * Everything the household has. `show`: `facts` while saying what there is, `goes` while saying where it goes, `both`
 * once set up. One row is open at a time; `open` is the one an address points at.
 */
export function Things({ doc, update, things, planned, today, show, open }: PageProps & { show: "facts" | "goes" | "both"; open?: string }) {
  const name = namer(doc);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<string | null>(() => open ?? (show === "goes" ? (things.find((t) => goesWords(t, doc, name).open && t.route.by === "form")?.key ?? null) : null));
  useEffect(() => {
    if (open) setAt(open);
  }, [open]);
  useEffect(() => {
    if (at && at === open) list.current?.querySelector(`[data-key="${CSS.escape(at)}"]`)?.scrollIntoView({ block: "center" });
  }, [at, open]);
  const { household } = doc;
  const mine = household.people[0].id;
  const both = household.people.length > 1;
  const start = (key: string) => {
    setAt(key);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .es-facts :is(select, input)`)?.focus());
  };
  const addAccount = (kind: AccountKind, owner = mine) => {
    const id = newId();
    update((d) => ({ ...d, household: setAccounts(asAccounts(d.household, newId), [...asAccounts(d.household, newId).savings.accounts, { id, name: "", provider: "", kind, owner, balance: 0 }]) }));
    start(`account:${id}`);
  };
  const addAsset = (kind: AssetKind) => {
    const id = newId();
    update((d) => ({ ...d, household: { ...d.household, assets: [...d.household.assets, { id, name: "", kind, owner: both ? "joint" : mine, state: kind === "home" ? (d.household.state ?? "") : "", value: 0, basis: 0, loan: null }] } }));
    start(`asset:${id}`);
  };
  const addPolicy = () => {
    const id = newId();
    update((d) => ({ ...d, household: { ...d.household, policies: [...d.household.policies, { id, name: "", insured: mine, kind: "term", benefit: 0, premium: 0 }] } }));
    start(`policy:${id}`);
  };
  const lumped = household.savings.detail !== "accounts" && household.savings.balance > 0;
  const owed = new Set(household.assets.filter((a) => (a.loan?.balance ?? 0) > 0).map((a) => `asset:${a.id}`));
  const shown = things.filter((t) => t.key !== "savings");
  return (
    <div className="es-list" ref={list}>
      {lumped && (
        <div className="es-lump">
          <p>
            <b>Your savings are one total: {money(household.savings.balance)}.</b> Each account can go to someone different. This turns the total into one account to start with: lower it as you add the others. Your freedom plan will use the same accounts.
          </p>
          <button type="button" className="btn btn--line btn--sm" onClick={() => update((d) => ({ ...d, household: asAccounts(d.household, newId) }), { undo: "Listed your savings as accounts" })}>
            List the accounts
          </button>
        </div>
      )}
      {shown.length > 0 && (
      <div className="items">
      {shown.map((t) => {
        const isOpen = at === t.key;
        const goes = goesWords(t, doc, name);
        const id = t.key.slice(t.key.indexOf(":") + 1);
        const inPlan = t.what === "asset" && planned.has(id);
        return (
          <div key={t.key} data-key={t.key}>
            <button type="button" className="item__head" aria-expanded={isOpen} onClick={() => setAt(isOpen ? null : t.key)}>
              <span className="item__name">
                <b>{t.label}</b>
                {show !== "facts" && (
                  <small>
                    {goes.text}
                    {" "}
                    {goes.open && <span className="tag tag--now">To settle</span>}
                  </small>
                )}
              </span>
              <span className="item__value">
                <span className="num">{t.value > 0 ? money(t.value) : "No amount yet"}</span>
                {owed.has(t.key) && <small>after the loan</small>}
              </span>
              <ChevronDown size={18} aria-hidden />
            </button>
            {isOpen && (
              <div className="item__body">
                {show !== "goes" && <Facts thing={t} doc={doc} update={update} year={today.getFullYear()} />}
                {show !== "facts" && <Goes thing={t} doc={doc} update={update} things={things} />}
                {show !== "goes" &&
                  (inPlan ? (
                    <p className="field__hint">Your freedom plan uses this, so it is removed in Kumiren Freedom.</p>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--quiet btn--sm item__remove"
                      onClick={() => {
                        update((d) => without(d, t.key), { undo: `Removed ${t.label}` });
                        setAt(null);
                        requestAnimationFrame(() => (list.current?.querySelector<HTMLElement>(".item__head") ?? list.current?.querySelector<HTMLElement>(".addrow__btn"))?.focus());
                      }}
                    >
                      <Trash2 size={15} aria-hidden /> Remove {t.label}
                    </button>
                  ))}
              </div>
            )}
          </div>
        );
      })}
      </div>
      )}
      {show !== "goes" && (
        <AddRow
          label="Add"
          options={[
            { key: "retirement", label: "Retirement account", onAdd: () => addAccount("401k") },
            { key: "bank", label: "Bank or brokerage account", onAdd: () => addAccount("cash", both ? "joint" : mine) },
            { key: "home", label: ASSET_KINDS.home.label, onAdd: () => addAsset("home") },
            { key: "property", label: "Other property or business", onAdd: () => addAsset("property") },
            { key: "policy", label: "Life insurance", onAdd: addPolicy },
          ]}
        />
      )}
      {show === "goes" && shown.length === 0 && (
        <p className="es-empty">
          Nothing is listed yet.{" "}
          <a className="link" href="#/setup/things">
            Add what you own
          </a>
        </p>
      )}
    </div>
  );
}

/** What each of you has signed, and who it names. */
export function Wills({ doc, update, things }: PageProps) {
  const name = namer(doc);
  const { people } = doc.household;
  return (
    <div className="es-list" id="wills">
      {people.map((p, i) => {
        const will = willOf(doc.estate, p.id);
        const alone = things.filter((t) => t.route.by !== "form" && t.owners.length === 1 && t.owners[0] === p.id).reduce((a, t) => a + t.value, 0);
        const first = people[0];
        const same = i > 0 ? willOf(doc.estate, first.id) : null;
        const mirrored = same && same.document !== null && will.document === null;
        const swap = (id: string) => (id === p.id ? first.id : id);
        return (
          <section className="es-will" key={p.id} aria-label={`${name(p.id)}'s will`}>
            <div className="field">
              <span className="field__label">What has {name(p.id)} signed?</span>
              <Segmented<Exclude<Document, null>> label={`What has ${name(p.id)} signed?`} value={will.document} options={[{ value: "none", label: "Nothing yet" }, { value: "will", label: "A will" }, { value: "trust", label: "A living trust" }]} onChange={(document) => update((d) => setWill(d, p.id, { document }))} />
            </div>
            {mirrored && (
              <p className="es-offer">
                <button type="button" className="btn btn--line btn--sm" onClick={() => update((d) => setWill(d, p.id, { ...same, first: same.first.map(swap), backup: same.backup.map(swap) }))}>
                  Same as {name(first.id)}'s, the other way round
                </button>
              </p>
            )}
            {will.document === "none" && (
              <p className="es-note">
                Then state law decides who gets {alone > 0 ? `the ${estimate(alone)} ${name(p.id)} owns with no form on it` : `anything ${name(p.id)} owns with no form on it`}
                {people.length > 1 ? `, and ${name(p.id)}'s half of what you own together if you both die` : ""}.
              </p>
            )}
            {(will.document === "will" || will.document === "trust") && (
              <>
                <p className="es-note">
                  {will.document === "trust" ? "A trust covers only what has been moved into it. Say what has, thing by thing, under What you own." : "It covers whatever has no form and isn't kept by the other owner."} Answer as it was signed.
                </p>
                <RuleEditor rule={will} options={choices(doc, [p.id], false)} shortcuts={shortcuts(doc, [p.id])} name={name} onChange={(rule) => update((d) => ({ ...d, estate: { ...d.estate, wills: { ...d.estate.wills, [p.id]: { document: will.document, held: will.held, ...rule } } } }))} />
                <div className="es-switch">
                  <Switch checked={will.held} label={`${name(p.id)}'s ${will.document} holds a child's share in a trust`} onChange={(held) => update((d) => setWill(d, p.id, { held }))} />
                  <span>
                    Holds the share of anyone under 18, or on SSI or Medicaid, in a trust
                    <small>Leave this off if you're not sure.</small>
                  </span>
                </div>
              </>
            )}
          </section>
        );
      })}
    </div>
  );
}
