import { Building2, ChevronDown, Home, Landmark, Package, Trash2, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cancelSale, downsize, downsizeOf, removeAsset, setUpkeep, upkeepOf } from "@kumiren/engine/assets";
import { assetWarnings, project, type AssetOutlook, type Result } from "@kumiren/engine";
import { estimate, money, monthLabelLong, rate } from "@kumiren/engine/format";
import { useToday } from "./today";
import { ASSET_KINDS, ASSET_KIND_ORDER, assetLabel, newAsset, type Asset, type AssetKind, type Borrowing, type Loan, type Plan, type When } from "@kumiren/engine/plan";
import { nameOf } from "@kumiren/engine/people";
import type { UpdatePlan } from "../pages/types";
import { Field, NumberField, Segmented } from "@kumiren/ui/fields";
import { AnnualAmount, WhenPicker } from "./fields";
import { AddRow } from "@kumiren/ui/AddRow";
import { STATE_CHOICES } from "@kumiren/engine/states";
import "./AssetsEditor.css";

const KIND_ICON: Record<AssetKind, LucideIcon> = { home: Home, property: Building2, business: Landmark, other: Package };

type Mode = "keep" | "sell" | "downsize";

const INCOME_LABEL: Record<AssetKind, string> = {
  home: "",
  property: "Net rent a year",
  business: "Take-home from it a year",
  other: "Income from it a year",
};

const INCOME_HINT: Record<AssetKind, string> = {
  home: "",
  property: "Rent after the costs of renting it out, in today's dollars. Counted from the day you stop working.",
  business: "What it pays you, after its own costs, in today's dollars. Counted from the day you stop working.",
  other: "What it pays you each year, in today's dollars. Counted from the day you stop working.",
};

interface Props {
  plan: Plan;
  update: UpdatePlan;
  /** The plan before this session, to show "was" beside values and loan balances (check-in). */
  before?: Plan;
  /** The projection of this plan, if the page already has one; otherwise it's worked out here. */
  result?: Result;
  /** Setup: an asset a goal created starts folded and says where it came from. */
  foldGoalAssets?: boolean;
}

/**
 * Homes, property, a business, anything else you could sell. Each asset says what it's worth
 * and owes, what it costs to keep and earns, and whether you'll keep it, sell it, or sell a
 * home and buy a smaller one. The projection shows what each sale or ending would bring.
 */
export function AssetsEditor({ plan, update, before, result, foldGoalAssets }: Props) {
  const today = useToday();
  const computed = useMemo(() => (result ? null : project(plan, { today, runs: 0, skipEarliest: true })), [plan, result, today]);
  const outlook = (result ?? computed)?.assets ?? [];
  const owners = [...plan.people.map((p, i) => ({ value: String(i), label: nameOf(p, i) })), ...(plan.people.length > 1 ? [{ value: "joint", label: "Joint" }] : [])];

  const patch = (id: string, change: Partial<Asset>) => update((p) => ({ ...p, assets: p.assets.map((a) => (a.id === id ? { ...a, ...change } : a)) }));

  const root = useRef<HTMLDivElement>(null);
  /** Adding focuses the new asset's value; removing focuses the next asset's Remove (or the add row), never the page; downsizing scrolls the added home into view. */
  const pending = useRef<{ add: string } | { remove: string[] } | { reveal: string } | null>(null);
  useEffect(() => {
    const p = pending.current;
    if (!p) return;
    const find = (css: string) => root.current?.querySelector<HTMLElement>(css) ?? null;
    if ("reveal" in p) {
      const added = plan.assets.find((x) => x.replaces === p.reveal);
      if (!added) return;
      pending.current = null;
      find(`[data-asset="${added.id}"]`)?.scrollIntoView({ block: "center" });
      return;
    }
    pending.current = null;
    if ("add" in p) {
      const el = find(`[data-asset="${p.add}"] [data-ctl="value"] input`) ?? find(`[data-asset="${p.add}"] input`);
      el?.focus();
      el?.scrollIntoView({ block: "nearest" });
    } else {
      const next = p.remove.map((id) => find(`[data-asset="${id}"] [data-ctl="remove"]`)).find(Boolean) ?? find('[data-ctl="add"] button');
      next?.focus();
    }
  }, [plan.assets]);
  const remove = (a: Asset) => {
    const ids = plan.assets.map((x) => x.id);
    const i = ids.indexOf(a.id);
    pending.current = { remove: [...ids.slice(i + 1), ...ids.slice(0, i).reverse()] };
    update((p) => removeAsset(p, a.id), { undo: `Removed ${assetLabel(a, plan)}` });
  };
  const add = (kind: AssetKind) => {
    const added = { ...newAsset(kind), owner: plan.people.length > 1 ? ("joint" as const) : (0 as const) };
    pending.current = { add: added.id };
    update((p) => ({ ...p, assets: [...p.assets, added] }));
  };

  return (
    <div className="ast" ref={root}>
      {plan.assets.length === 0 && <p className="ast__empty">Add what you own that has real value: the house you live in, a rental, a business. Sales and rent feed your savings; upkeep and loan payments are costs in the plan.</p>}
      <ul className="ast__list">
        {plan.assets.map((a) => (
          <li key={a.id}>
            <AssetCard
              asset={a}
              plan={plan}
              before={before?.assets.find((x) => x.id === a.id)}
              outlook={outlook.find((o) => o.id === a.id)}
              owners={owners}
              patch={(change) => patch(a.id, change)}
              update={update}
              fromGoals={!!foldGoalAssets && plan.goals.some((g) => g.asset === a.id)}
              reveal={() => {
                pending.current = { reveal: a.id };
              }}
              onRemove={() => remove(a)}
            />
          </li>
        ))}
      </ul>
      <div data-ctl="add">
        <AddRow
          label="Add an asset"
          options={ASSET_KIND_ORDER.map((k) => ({ key: k, label: ASSET_KINDS[k].label, name: `Add ${ASSET_KINDS[k].label.toLowerCase()}`, title: ASSET_KINDS[k].hint, icon: KIND_ICON[k], onAdd: () => add(k) }))}
        />
      </div>
    </div>
  );
}

interface CardProps {
  asset: Asset;
  plan: Plan;
  before?: Asset;
  outlook?: AssetOutlook;
  owners: { value: string; label: string }[];
  patch: (change: Partial<Asset>) => void;
  update: UpdatePlan;
  /** Created by a goal on the setup's goals step: starts folded and says so. */
  fromGoals?: boolean;
  /** Scroll the home this one's downsize adds into view once it appears. */
  reveal: () => void;
  onRemove: () => void;
}

const wasLine = (now: number, was: number | undefined) =>
  was !== undefined && Math.abs(was - now) > 0.5 ? (
    <small className={now >= was ? "ast__was is-up" : "ast__was is-down"}>
      was {money(was)} ({now >= was ? "+" : "−"}
      {money(Math.abs(now - was))})
    </small>
  ) : null;

function AssetCard({ asset: a, plan, before, outlook, owners, patch, update, fromGoals, reveal, onRemove }: CardProps) {
  const info = ASSET_KINDS[a.kind];
  const label = assetLabel(a, plan);
  const auto = assetLabel({ ...a, name: "" }, plan);
  const later = a.purchaseGoal !== null;
  const purchase = later ? plan.goals.find((g) => g.id === a.purchaseGoal) : undefined;
  const replaces = a.replaces ? plan.assets.find((x) => x.id === a.replaces) : undefined;
  const upkeep = upkeepOf(plan, a.id);
  const yearlyUpkeep = upkeep ? upkeep.amount * upkeep.count : 0;
  const plan_ = downsizeOf(plan, a.id);
  const mode: Mode = !a.sale ? "keep" : plan_ ? "downsize" : "sell";
  const canDownsize = a.kind === "home" && !later;
  const Icon = KIND_ICON[a.kind];

  const setMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "keep") update((p) => cancelSale(p, a.id), { undo: mode === "downsize" ? `Keeping ${label}: removed the next home below` : `Keeping ${label}` });
    else if (next === "sell") {
      const when: When = a.sale?.when ?? { type: "freedom" };
      update(
        (p) => {
          const kept = cancelSale(p, a.id);
          return { ...kept, assets: kept.assets.map((x) => (x.id === a.id ? { ...x, sale: { when } } : x)) };
        },
        { undo: mode === "downsize" ? `Selling ${label}: removed the next home below` : `Selling ${label}` },
      );
    } else {
      const when: When = a.sale?.when ?? { type: "freedom" };
      reveal();
      update(
        (p) => {
          const cur = p.assets.find((x) => x.id === a.id);
          const keep = upkeepOf(p, a.id);
          return downsize(p, a.id, {
            when,
            price: Math.round(((cur?.value ?? 0) * 0.6) / 1000) * 1000,
            upkeep: Math.round(((keep ? keep.amount * keep.count : 0) * 0.6) / 100) * 100,
          });
        },
        { undo: `Downsizing ${label}: added Buy the next home below` },
      );
    }
  };

  const setSaleWhen = (when: When) => (mode === "downsize" && plan_ ? update((p) => downsize(p, a.id, { ...downsizeOf(p, a.id)!, when })) : patch({ sale: { when } }));
  const setDownsize = (change: Partial<NonNullable<typeof plan_>>) => update((p) => {
    const cur = downsizeOf(p, a.id);
    return cur ? downsize(p, a.id, { ...cur, ...change }) : p;
  });

  const setLoan = (change: Partial<Loan>) => a.loan && patch({ loan: { ...a.loan, ...change } });
  const setBorrow = (change: Partial<Borrowing>) => a.borrow && patch({ borrow: { ...a.borrow, ...change } });
  const hasIncome = a.kind !== "home";
  // New, empty assets open for entry; filled-in ones start as a one-line summary.
  const [open, setOpen] = useState(() => !later && a.value === 0 && !fromGoals);
  // One line in words: what it's worth (or when it's bought), what's owed on it, and what the plan does with it.
  const summary = [
    later ? (purchase ? `bought later, for about ${estimate(purchase.amount * purchase.count)}` : "bought later") : `worth ${money(a.value)}`,
    a.loan && a.loan.balance > 0 ? `owes ${money(a.loan.balance)}` : null,
    mode === "keep" ? "kept" : mode === "sell" ? "sold in the plan" : "downsized in the plan",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={`ast__card ast__card--${a.kind}`} id={a.id} data-asset={a.id}>
      <div className="ast__top">
        <span className="ast__icon" aria-hidden>
          <Icon size={18} strokeWidth={1.9} />
        </span>
        <span className="ast__name">
          <b className="ast__title">{label}</b>
          <small>
            {info.label}
            {replaces ? ` · bought when you sell ${assetLabel(replaces, plan)}` : ""}
            {fromGoals ? " · From your goals" : ""}
            {!open && <span className="ast__summary num"> · {summary}</span>}
          </small>
        </span>
        <button type="button" className="icon-btn ast__toggle" aria-expanded={open} aria-label={open ? `Close ${label}` : `Open ${label}`} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={16} strokeWidth={1.8} aria-hidden className={open ? "is-open" : undefined} />
        </button>
        <button type="button" className="icon-btn" data-ctl="remove" aria-label={`Remove ${label}`} onClick={onRemove}>
          <Trash2 size={16} strokeWidth={1.8} />
        </button>
      </div>
      {outlook && <AssetWarnings plan={plan} assets={[outlook]} />}
      {open && (
      <>
      <div className="ast__grid">
        <Field label="Name" hint={`Leave empty to use "${auto}"`}>
          <input className="text-input" aria-label={`${label}: name`} placeholder={auto} value={a.name} onChange={(e) => patch({ name: e.target.value })} />
        </Field>
        <Field label="Owner">
          {owners.some((o) => o.label.length > 12) ? (
            // Two long names side by side don't fit a pill track: a list takes any length, cut with the full name in its title.
            <select
              aria-label={`${label} owner`}
              title={owners.find((o) => o.value === String(a.owner))?.label}
              value={String(a.owner)}
              onChange={(e) => patch({ owner: e.target.value === "joint" ? "joint" : (Number(e.target.value) as 0 | 1) })}
            >
              {owners.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : (
            <Segmented
              size="sm"
              label={`${label} owner`}
              value={String(a.owner)}
              options={owners.map((o) => ({ value: o.value, label: o.label }))}
              onChange={(v) => patch({ owner: v === "joint" ? "joint" : (Number(v) as 0 | 1) })}
            />
          )}
        </Field>
        {a.kind === "home" && !later && (
          <Field label="State" hint={a.state ? "Where you live for tax follows this." : "Say which state, and the plan uses it for state tax."}>
            <select aria-label={`${label} state`} value={a.state} onChange={(e) => patch({ state: e.target.value })}>
              {!a.state && <option value="">Choose a state</option>}
              {STATE_CHOICES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}

        {later ? (
          <div className="ast__bought">
            <b>
              Bought for {purchase ? money(purchase.amount * purchase.count) : "an amount set on Goals"}
              {outlook?.bought != null ? `, ${monthLabelLong(outlook.bought)}` : ""}
            </b>
            <small>{replaces ? "The price and date follow your downsize below." : "It's a one-time goal, so change the price and date on Goals."}</small>
          </div>
        ) : (
          <>
            <Field label="Worth today" hint="Your best estimate of what it would sell for.">
              <span className="ast__val" data-ctl="value">
                <NumberField label={`${label}: worth today`} kind="money" min={0} value={a.value} onChange={(value) => patch({ value })} />
                {wasLine(a.value, before?.value)}
              </span>
            </Field>
            <Field label="What you paid" hint="Plus big improvements. The gain on a sale is measured from here.">
              <NumberField label={`${label}: what you paid`} kind="money" min={0} value={a.basis} onChange={(basis) => patch({ basis })} />
            </Field>
          </>
        )}

        <Field label="Tax, insurance and upkeep" hint={a.kind === "home" ? "What keeping it costs each year. A need in your plan; it ends when you sell." : "What keeping it costs each year. It ends when you sell."}>
          <AnnualAmount label={`${label}: tax, insurance and upkeep`} value={yearlyUpkeep} onChange={(amount) => update((p) => setUpkeep(p, a.id, amount))} />
        </Field>

        {hasIncome && (
          <Field label={INCOME_LABEL[a.kind]} hint={INCOME_HINT[a.kind]}>
            <NumberField label={`${label}: ${INCOME_LABEL[a.kind].toLowerCase()}`} kind="money" min={0} value={a.income} onChange={(income) => patch({ income })} />
          </Field>
        )}
      </div>

      {!later && (
        <div className="ast__loan">
          <label className="ast__check">
            <input
              type="checkbox"
              checked={a.loan !== null}
              onChange={(e) => patch({ loan: e.target.checked ? { balance: 0, rate: 0.06, monthlyPayment: 0 } : null })}
            />
            <span>{a.kind === "home" ? "There's a mortgage" : "There's a loan on it"}</span>
          </label>
          {a.loan && (
            <div className="ast__grid ast__grid--loan">
              <Field label="Still owed">
                <span className="ast__val">
                  <NumberField label={`${label}: loan balance`} kind="money" min={0} value={a.loan.balance} onChange={(balance) => setLoan({ balance })} />
                  {wasLine(a.loan.balance, before?.loan?.balance)}
                </span>
              </Field>
              <Field label="Interest rate">
                <NumberField label={`${label}: loan interest rate`} kind="percent" min={0} max={0.3} value={a.loan.rate} onChange={(rate) => setLoan({ rate })} />
              </Field>
              <Field label="Paid each month" hint="Principal and interest. A fixed dollar amount, so inflation eases it over time.">
                <NumberField label={`${label}: monthly loan payment`} kind="money" min={0} value={a.loan.monthlyPayment} onChange={(monthlyPayment) => setLoan({ monthlyPayment })} />
              </Field>
            </div>
          )}
        </div>
      )}

      {a.kind === "home" && !later && (
        <div className="ast__loan ast__borrow">
          <label className="ast__check">
            <input
              type="checkbox"
              checked={a.borrow !== null}
              onChange={(e) => patch({ borrow: e.target.checked ? { when: { type: "freedom" }, amount: 0, payout: "yearly", years: 10, rate: 0.065 } : null })}
            />
            <span>Borrow against it</span>
          </label>
          {a.borrow && (
            <>
              <p className="ast__note">
                A reverse mortgage: nothing to repay while you live there. The interest builds on what you borrow, and it's repaid from the sale or from what the home leaves, never more than it's worth.
              </p>
              <div className="ast__grid ast__grid--loan">
                <Field label="Starting" hint="Most reverse mortgages need you to be 62 or older.">
                  <WhenPicker label={`${label}: when to start borrowing`} value={a.borrow.when} people={plan.people} onChange={(when) => setBorrow({ when })} />
                </Field>
                <Field label="Paid out">
                  <Segmented
                    label={`${label}: borrowed as a lump sum or yearly`}
                    value={a.borrow.payout}
                    options={[
                      { value: "once", label: "Lump sum" },
                      { value: "yearly", label: "Yearly" },
                    ]}
                    onChange={(payout) => setBorrow({ payout })}
                  />
                </Field>
                <Field label={a.borrow.payout === "yearly" ? "Amount a year" : "Amount"} hint="In today's dollars.">
                  <NumberField label={`${label}: amount borrowed${a.borrow.payout === "yearly" ? " a year" : ""}`} kind="money" min={0} value={a.borrow.amount} onChange={(amount) => setBorrow({ amount })} />
                </Field>
                {a.borrow.payout === "yearly" && (
                  <Field label="Years of draws">
                    <NumberField label={`${label}: years of borrowing`} min={1} max={50} value={a.borrow.years} onChange={(years) => setBorrow({ years })} />
                  </Field>
                )}
                <Field label="Interest rate" hint="A year, with mortgage insurance included. Often about 6.5%.">
                  <NumberField label={`${label}: reverse mortgage rate`} kind="percent" min={0} max={0.3} value={a.borrow.rate} onChange={(rate) => setBorrow({ rate })} />
                </Field>
              </div>
            </>
          )}
        </div>
      )}

      <div className="ast__plan">
        <div className="ast__plan-head">
          <span className="ast__plan-label">Your plan for it</span>
          <Segmented
            label={`${label}: keep, sell or downsize`}
            value={mode}
            options={[
              { value: "keep", label: "Keep" },
              { value: "sell", label: "Sell" },
              ...(canDownsize ? [{ value: "downsize" as const, label: "Downsize" }] : []),
            ]}
            onChange={setMode}
          />
        </div>

        {mode !== "keep" && a.sale && (
          <div className="ast__sale">
            <span className="ast__sale-when">
              <span>{mode === "downsize" ? "Sell and move" : "Sell"}</span>
              <WhenPicker label={`${label}: when to sell`} value={a.sale.when} people={plan.people} onChange={setSaleWhen} />
            </span>
            {mode === "downsize" && plan_ && (
              <div className="ast__grid ast__grid--next">
                <Field label="Price of the next home" hint="In today's dollars. Bought at the same time, from the sale.">
                  <NumberField label={`${label}: price of the next home`} kind="money" min={0} value={plan_.price} onChange={(price) => setDownsize({ price })} />
                </Field>
                <Field label="Its tax, insurance and upkeep" hint="Required: a home is never free to keep. It's a need in your plan.">
                  <AnnualAmount label={`${label}: next home tax, insurance and upkeep`} value={plan_.upkeep} onChange={(next) => setDownsize({ upkeep: next })} />
                </Field>
                {plan_.upkeep <= 0 && <p className="ast__prompt">Say what the next home costs to keep each year. Without it the plan assumes a free home.</p>}
              </div>
            )}
          </div>
        )}

        <Outlook asset={a} outlook={outlook} />
      </div>

      <details className="ast__more">
        <summary>Growth and selling costs</summary>
        <div className="ast__grid ast__grid--more">
          <Field label="Growth after inflation, a year" hint={`Usually about ${rate(info.growth)} for ${info.label.toLowerCase()}. Negative if it loses value.`}>
            <NumberField label={`${label}: growth after inflation`} kind="percent" min={-0.2} max={0.2} value={a.growth} onChange={(growth) => patch({ growth })} />
          </Field>
          <Field label="Cost of selling" hint={`A share of the price: agents, closing, fees. Usually about ${rate(info.sellingCosts)}.`}>
            <NumberField label={`${label}: cost of selling`} kind="percent" min={0} max={0.5} value={a.sellingCosts} onChange={(sellingCosts) => patch({ sellingCosts })} />
          </Field>
          {(a.kind === "property" || a.kind === "business") && (
            <>
              <Field label="Depreciation already claimed" hint="Claimed on a rental, taxed back at 25% when it sells. Your tax return or accountant has the figures.">
                <NumberField label={`${label}: depreciation already claimed`} kind="money" min={0} value={a.depreciated} onChange={(depreciated) => patch({ depreciated })} />
              </Field>
              <Field label="Depreciation claimed each year" hint="What you'll claim from now while you own it. Also taxed back at 25% when it sells.">
                <NumberField label={`${label}: depreciation claimed each year`} kind="money" min={0} value={a.depreciation} onChange={(depreciation) => patch({ depreciation })} />
              </Field>
            </>
          )}
        </div>
      </details>
      </>
      )}
    </div>
  );
}

/** Plain warnings for assets that cost money: an underwater sale or end value, or a loan that never shrinks. */
export function AssetWarnings({ plan, assets, toHeirs }: { plan: Plan; assets: AssetOutlook[]; toHeirs?: number }) {
  const warnings = assetWarnings(plan, assets);
  if (warnings.length === 0 && !(toHeirs !== undefined && toHeirs < 0)) return null;
  return (
    <>
      {toHeirs !== undefined && toHeirs < 0 && (
        <p className="note" role="alert">
          <b className="em--red">On today's path your heirs would receive nothing, and the estate would owe {estimate(-toHeirs)}.</b>
        </p>
      )}
      {warnings.map((w, i) => (
        <p key={`${w.id}-${i}`} className="note" role="alert">
          <b className="em--red">{w.text}</b>
        </p>
      ))}
    </>
  );
}

/** What the engine makes of the plan for this asset: the sale, or what it leaves. */
function Outlook({ asset, outlook }: { asset: Asset; outlook?: AssetOutlook }) {
  if (!outlook) return null;
  const s = outlook.sale;
  if (s) {
    return (
      <p className="ast__outlook">
        Sells for <b>{estimate(s.price)}</b> in {monthLabelLong(s.month)}; after selling costs <b>{estimate(s.costs)}</b>
        {s.loan > 0 || asset.loan ? (
          <>
            , the loan <b>{estimate(s.loan)}</b>
          </>
        ) : null}{" "}
        and tax <b>{estimate(s.tax)}</b>, <b>{estimate(s.net)}</b> joins your savings.
      </p>
    );
  }
  if (outlook.leaves !== null) {
    return (
      <p className="ast__outlook">
        Leaves about <b>{estimate(outlook.leaves)}</b> at the end of the plan, after selling costs{asset.loan ? " and the loan" : ""}.
      </p>
    );
  }
  return null;
}

