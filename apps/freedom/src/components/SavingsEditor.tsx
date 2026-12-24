import { ChevronDown, Landmark, LineChart, PiggyBank, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { accountLabel, bucketTotals, newAccount, setSavings, switchDetail, TAX_BUCKETS } from "@kumiren/engine/accounts";
import { taxPlan } from "@kumiren/engine/taxplan";
import { money, percent } from "@kumiren/engine/format";
import { useToday } from "./today";
import { ACCOUNT_KINDS, TAX_BUCKET_LABEL, type Account, type AccountKind, type Plan, type Savings, type SavingsDetail, type TaxBucket } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import type { UpdatePlan } from "../pages/types";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { AddRow } from "@kumiren/ui/AddRow";
import { hasBeneficiaryForm } from "../decisions/basics";
import { FindField, matchesFind } from "@kumiren/ui/FindField";
import "./SavingsEditor.css";

/** An account list longer than this is searched by name. */
const FIND_FROM = 8;

const QUICK: AccountKind[] = ["401k", "roth-ira", "traditional-ira", "roth-401k", "brokerage", "cash", "hsa"];
const KIND_GROUPS: { label: string; kinds: AccountKind[] }[] = [
  { label: "Taxed when you withdraw", kinds: ["401k", "403b", "457b", "traditional-ira", "sep-ira", "retirement-other"] },
  { label: "Tax-free (Roth)", kinds: ["roth-401k", "roth-ira"] },
  { label: "Other", kinds: ["brokerage", "cash", "hsa"] },
];

const DETAIL_OPTIONS: { value: SavingsDetail; label: string }[] = [
  { value: "accounts", label: "Each account" },
  { value: "groups", label: "Three groups" },
  { value: "total", label: "One total" },
];

const SWITCHED: Record<SavingsDetail, string> = { accounts: "Switched to each account", groups: "Switched to three groups", total: "Switched to one total" };

interface Props {
  plan: Plan;
  update: UpdatePlan;
  /** The plan before this session, to show "was" beside balances (check-in). */
  before?: Plan;
  /** Setup: don't ask how much detail until the first account is added. */
  detailAfterFirst?: boolean;
}

/**
 * Savings at the level of detail the household can keep up with: one total, three groups,
 * or each account with its type, owner, balance and monthly contribution. The projection
 * uses the totals; the types feed the tax mix, the tax estimate and the guidance.
 */
export function SavingsEditor({ plan, update, before, detailAfterFirst }: Props) {
  const s = plan.savings;
  const set = (f: (s: Savings) => Savings) => update((p) => setSavings(p, f));
  const owners = [...plan.people.map((p, i) => ({ value: String(i), label: nameOf(p, i) })), ...(plan.people.length > 1 ? [{ value: "joint", label: "Joint" }] : [])];
  const patchAccount = (id: string, patch: Partial<Account>) => set((x) => ({ ...x, accounts: x.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
  const wasBalance = (id: string) => before?.savings.accounts.find((a) => a.id === id)?.balance;

  const owner: Account["owner"] = plan.people.length > 1 ? "joint" : 0;
  const switchTo = (to: SavingsDetail) => update((p) => setSavings(p, (x) => switchDetail(x, to, owner)), { undo: SWITCHED[to] });
  const [query, setQuery] = useState("");
  /** The rows open now. One just added opens for entry. */
  const [open, setOpen] = useState<string[]>([]);
  // A long list is searched by name or where it's held; a short one is read whole.
  const searching = s.accounts.length > FIND_FROM && query.trim() !== "";
  const shown = searching ? s.accounts.filter((a) => matchesFind(`${accountLabel(a, plan.people, s.accounts)} ${a.provider}`, query)) : s.accounts;
  const root = useRef<HTMLDivElement>(null);
  /** After adding, focus the new account's balance; after removing, the next account (or the add row), never the page. */
  const pending = useRef<{ add: string } | { remove: string[] } | null>(null);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const find = (css: string) => root.current?.querySelector<HTMLElement>(css) ?? null;
    if ("add" in p) {
      const el = find(`[data-acct="${p.add}"] [data-ctl="balance"] input`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest" });
    } else {
      const next = p.remove.map((id) => find(`[data-acct="${id}"] .item__head`)).find(Boolean) ?? find('[data-ctl="add"] button');
      next?.focus();
    }
  }, [s.accounts]);
  const remove = (a: Account, label: string) => {
    const ids = s.accounts.map((x) => x.id);
    const i = ids.indexOf(a.id);
    pending.current = { remove: [...ids.slice(i + 1), ...ids.slice(0, i).reverse()] };
    update((p) => setSavings(p, (x) => ({ ...x, accounts: x.accounts.filter((y) => y.id !== a.id) })), { undo: `Removed ${label}` });
  };
  /** What choosing "Each account" would do to the plan, said before it happens. */
  const effect = (() => {
    if (s.detail === "accounts") return null;
    const next = switchDetail(s, "accounts", owner);
    if (next.accounts === s.accounts) return "Each account brings back the accounts you entered before.";
    if (s.detail === "total") return s.balance > 0 ? `Each account splits ${money(s.balance)} into one account of unknown type${owner === "joint" ? ", owned jointly," : ""} for you to divide.` : null;
    if (next.accounts.length === 0) return null;
    const untyped = next.accounts[0].kind === "retirement-other";
    return `Each account turns your three groups into ${next.accounts.length} account${next.accounts.length === 1 ? "" : "s"}${untyped ? "; the first has no account type yet, for you to set" : ""}.`;
  })();

  return (
    <div className="sav" ref={root}>
      {!(detailAfterFirst && s.detail === "accounts" && s.accounts.length === 0) && (
      <div className="sav__mode">
        <span className="sav__mode-label">How much detail?</span>
        <Segmented label="How much detail" value={s.detail} options={DETAIL_OPTIONS} onChange={switchTo} />
        <span className="sav__mode-hint">
          {s.detail === "total"
            ? "Quickest now, harder to keep up. Each account is recommended."
            : s.detail === "groups"
              ? "Three rough groups: a first tax picture. Each account is recommended."
              : "Recommended: easiest to keep up, and the account types show how withdrawals are taxed. Use one total to go back to a single figure."}
        </span>
        {effect && <span className="sav__mode-effect">{effect}</span>}
      </div>
      )}

      {s.detail === "total" && (
        <div className="sav__total">
          <label className="sav__field">
            <span>Invested today</span>
            <NumberField label="Invested today" kind="money" min={0} width="11rem" value={s.balance} onChange={(balance) => set((x) => ({ ...x, balance }))} />
            <small>Retirement accounts, brokerage and cash set aside for the future. Not your home.</small>
          </label>
          <label className="sav__field">
            <span>Saving a month</span>
            <NumberField label="Saving a month" kind="money" min={0} width="9rem" value={s.monthlyContribution} onChange={(monthlyContribution) => set((x) => ({ ...x, monthlyContribution }))} />
            <small>Together, including any employer match.</small>
          </label>
          <p className="sav__prompt note" role="note">
            One total counts as all pre-tax: every dollar withdrawn is taxed as ordinary income, which overstates tax if some of it is Roth, brokerage or cash.{" "}
            <button type="button" className="link" onClick={() => switchTo("accounts")}>
              Add account detail
            </button>{" "}
            for a truer tax picture; what you've entered carries over.
          </p>
        </div>
      )}

      {s.detail === "groups" && (
        <div className="sav__groups">
          {(
            [
              { key: "retirement", label: "Retirement accounts", hint: "401(k), IRA, Roth, 403(b)…", Icon: Landmark },
              { key: "brokerage", label: "Brokerage", hint: "Regular investment accounts", Icon: LineChart },
              { key: "cash", label: "Cash and savings", hint: "Savings, money market, CDs", Icon: PiggyBank },
            ] as const
          ).map(({ key, label, hint, Icon }) => (
            <label key={key} className="sav__group">
              <span className="sav__icon" aria-hidden>
                <Icon size={18} strokeWidth={1.9} />
              </span>
              <span className="sav__group-text">
                <b>{label}</b>
                <small>{hint}</small>
              </span>
              <NumberField label={label} kind="money" min={0} width="10rem" value={s.groups[key]} onChange={(v) => set((x) => ({ ...x, groups: { ...x.groups, [key]: v } }))} />
            </label>
          ))}
          <label className="sav__field sav__field--inline">
            <span>Saving a month, together</span>
            <NumberField label="Saving a month" kind="money" min={0} width="9rem" value={s.monthlyContribution} onChange={(monthlyContribution) => set((x) => ({ ...x, monthlyContribution }))} />
          </label>
        </div>
      )}

      {s.detail === "accounts" && (
        <div className="sav__accounts">
          {s.accounts.length > FIND_FROM && <FindField label="Find an account" nouns="accounts" value={query} onChange={setQuery} none={searching && shown.length === 0} />}
          {s.accounts.length === 0 && <p className="sav__empty">Add each account from a recent statement. Pick a type below to start, then say where it's held (Schwab, Fidelity, your bank) and the name fills in for you.</p>}
          <ul className="items">
            {shown.map((a) => {
              const was = wasBalance(a.id);
              const label = accountLabel(a, plan.people, s.accounts);
              const auto = accountLabel({ ...a, name: "" }, plan.people, s.accounts.map((x) => (x.id === a.id ? { ...x, name: "" } : x)));
              const isOpen = open.includes(a.id);
              const adding = a.monthlyContribution + a.employerMatch;
              const about = [a.name.trim() && ACCOUNT_KINDS[a.kind].label, adding > 0 ? `${money(adding)} a month` : "Nothing added each month", hasBeneficiaryForm(a) && a.beneficiary === "yes" && "beneficiary checked"].filter(Boolean).join(" · ");
              const balance = (
                <span className="sav__bal" data-ctl="balance">
                  <NumberField label={`${label} balance`} kind="money" min={0} width="10rem" value={a.balance} onChange={(balance) => patchAccount(a.id, { balance })} />
                  {was !== undefined && Math.abs(was - a.balance) > 0.5 && (
                    <small className={a.balance >= was ? "is-up" : "is-down"}>
                      was {money(was)} ({a.balance >= was ? "+" : "−"}
                      {money(Math.abs(a.balance - was))})
                    </small>
                  )}
                </span>
              );
              return (
                <li key={a.id} id={a.id} data-acct={a.id}>
                  {/* A check-in is for bringing balances up to date, so there the balance is a field on the closed row. */}
                  <div className={before ? "sav__row" : undefined}>
                    <button type="button" className="item__head" aria-expanded={isOpen} onClick={() => setOpen((all) => (isOpen ? all.filter((id) => id !== a.id) : [...all, a.id]))}>
                      <span className="item__name">
                        <b>{label}</b>
                        <small className="num">{about}</small>
                      </span>
                      {!before && <span className="item__value num">{a.balance > 0 ? money(a.balance) : "No amount yet"}</span>}
                      <ChevronDown size={18} aria-hidden />
                    </button>
                    {before && balance}
                  </div>
                  {isOpen && (
                    <div className="item__body">
                      <div className="sav__fields">
                        {!before && <Field label="Balance today">{balance}</Field>}
                        <Field label="Kind of account">
                          <select value={a.kind} onChange={(e) => patchAccount(a.id, { kind: e.target.value as AccountKind })} title={ACCOUNT_KINDS[a.kind].hint}>
                            {KIND_GROUPS.map((g) => (
                              <optgroup key={g.label} label={g.label}>
                                {g.kinds.map((k) => (
                                  <option key={k} value={k}>
                                    {ACCOUNT_KINDS[k].label}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </Field>
                        <Field label="Where it's held">
                          <input className="text-input" placeholder="Schwab" title={a.provider || undefined} value={a.provider} onChange={(e) => patchAccount(a.id, { provider: e.target.value })} />
                        </Field>
                        {plan.people.length > 1 && (
                          <Field label="Whose">
                            <select title={owners.find((o) => o.value === String(a.owner))?.label} value={String(a.owner)} onChange={(e) => patchAccount(a.id, { owner: e.target.value === "joint" ? "joint" : (Number(e.target.value) as 0 | 1) })}>
                              {owners.map((o) => (
                                <option key={o.value} value={o.value}>
                                  {o.value === "joint" ? "Both of you" : o.label}
                                </option>
                              ))}
                            </select>
                          </Field>
                        )}
                        <Field label="You add a month">
                          <NumberField label={`${label}: you add each month`} kind="money" min={0} value={a.monthlyContribution} onChange={(monthlyContribution) => patchAccount(a.id, { monthlyContribution })} />
                        </Field>
                        <Field label="Employer adds a month">
                          <NumberField label={`${label}: employer match each month`} kind="money" min={0} value={a.employerMatch} onChange={(employerMatch) => patchAccount(a.id, { employerMatch })} />
                        </Field>
                        {hasBeneficiaryForm(a) && (
                          <Field label="Beneficiary named and current?">
                            <select value={a.beneficiary ?? ""} onChange={(e) => patchAccount(a.id, { beneficiary: e.target.value === "" ? undefined : (e.target.value as NonNullable<Account["beneficiary"]>) })}>
                              <option value="">Not answered</option>
                              <option value="yes">Yes</option>
                              <option value="unsure">Not sure</option>
                            </select>
                          </Field>
                        )}
                        <Field label="Name" hint={`Leave empty to use "${auto}"`}>
                          <input className="text-input" aria-label={`${label}: name`} placeholder={auto} value={a.name} onChange={(e) => patchAccount(a.id, { name: e.target.value })} />
                        </Field>
                      </div>
                      <button type="button" className="btn btn--quiet btn--sm item__remove" onClick={() => remove(a, label)}>
                        <Trash2 size={15} aria-hidden /> Remove {label}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <div data-ctl="add">
            <AddRow
              label="Add an account"
              options={QUICK.map((k) => ({
                key: k,
                label: ACCOUNT_KINDS[k].label,
                onAdd: () => {
                  const added = newAccount(k, defaultOwner(k, s.accounts, plan.people.length));
                  pending.current = { add: added.id };
                  setOpen((all) => [...all, added.id]);
                  set((x) => ({ ...x, accounts: [...x.accounts, added] }));
                },
              }))}
            />
          </div>
          {s.accounts.length > 0 && (
            <p className="sav__totals">
              <span>
                Total <b>{s.balance > 0 ? money(s.balance) : "nothing yet"}</b>
              </span>
              <span>
                Adding <b>{s.monthlyContribution > 0 ? money(s.monthlyContribution) : "nothing yet"}</b>
                {s.monthlyContribution > 0 ? " a month with matches" : ""}
              </span>
            </p>
          )}
        </div>
      )}

      {s.detail !== "total" && <TaxMix plan={plan} update={update} />}
    </div>
  );
}

/**
 * Who a new account most likely belongs to: shared kinds default to joint for a couple;
 * personal ones go to the first person who doesn't have that kind yet.
 */
function defaultOwner(kind: AccountKind, accounts: Account[], people: number): Account["owner"] {
  const bucket = ACCOUNT_KINDS[kind].bucket;
  if (people > 1 && (bucket === "taxable" || bucket === "cash")) return "joint";
  for (let i = 0; i < people; i++) if (!accounts.some((a) => a.kind === kind && a.owner === i)) return i as 0 | 1;
  return 0;
}

/** How the money is taxed on the way out, and what the tax engine makes of it. */
export function TaxMix({ plan, update }: { plan: Plan; update: UpdatePlan }) {
  const s = plan.savings;
  const by = bucketTotals(s);
  const total = TAX_BUCKETS.reduce((a, b) => a + by[b], 0);
  const today = useToday();
  const est = useMemo(() => (total > 0 ? taxPlan(plan, today).taxShare : null), [plan, total, today]);
  if (total <= 0) return null;
  const current = plan.assumptions.withdrawalTax;
  const shown = TAX_BUCKETS.filter((b) => by[b] > 0.5);
  return (
    <div className="taxmix">
      <div className="taxmix__head">
        <b>How it's taxed when it comes out</b>
        {s.detail === "groups" && <small>Retirement accounts are counted as taxed on withdrawal; use "Each account" to split out Roth.</small>}
      </div>
      <div className="taxmix__bar" role="img" aria-label={shown.map((b) => `${TAX_BUCKET_LABEL[b]} ${percent(by[b] / total)}`).join(", ")}>
        {shown.map((b: TaxBucket) => (
          <span key={b} className={`taxmix__seg taxmix__seg--${b}`} style={{ flexGrow: by[b] }} />
        ))}
      </div>
      <ul className="taxmix__keys">
        {shown.map((b) => (
          <li key={b}>
            <i className={`taxmix__key taxmix__seg--${b}`} aria-hidden />
            {TAX_BUCKET_LABEL[b]} <b>{money(by[b])}</b> <span className="muted">{percent(by[b] / total)}</span>
          </li>
        ))}
      </ul>
      {est !== null && (
        <p className="taxmix__est">
          Worked out year by year, with brackets, tax on Social Security, required withdrawals and Medicare's income-related premiums, about <b>{percent(est)}</b> of every dollar you
          withdraw goes to tax.{" "}
          {plan.assumptions.withdrawalTaxAuto ? (
            <>The plan uses it automatically and keeps it up to date as your accounts change; set your own rate on Assumptions if a tax advisor gives you a better one.</>
          ) : (
            <>
              The plan uses your own rate, <b>{percent(current)}</b>.{" "}
              <button type="button" className="link" onClick={() => update((p) => ({ ...p, assumptions: { ...p.assumptions, withdrawalTaxAuto: true } }))}>
                Use the automatic one
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
}
