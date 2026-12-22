import { assetLabel, newAsset, newId, type Asset, type Goal, type GoalCategory, type GoalTemplate, type Plan, type When } from "./plan.ts";

/**
 * Assets and the goals tied to them. Spending stays in goals (with priorities and each
 * person's view); an asset holds the money facts and decides when its goals can run.
 */

const blankVotes = (plan: Plan) => plan.people.map(() => null);

/** Goals tied to an asset: what buys it, then what keeps it up. */
export function tiedGoals(plan: Plan, assetId: string): Goal[] {
  const tied = plan.goals.filter((g) => g.asset === assetId);
  return [...tied.filter((g) => g.frequency === "once"), ...tied.filter((g) => g.frequency === "recurring")];
}

/** The yearly cost of keeping an asset: tax, insurance, upkeep. */
export const upkeepOf = (plan: Plan, assetId: string): Goal | undefined => plan.goals.find((g) => g.asset === assetId && g.frequency === "recurring");

const categoryOf = (a: Asset): GoalCategory => (a.kind === "home" ? "home" : a.kind === "property" ? "property" : "other");

/** Sets the yearly upkeep of an asset, adding the goal the first time. */
export function setUpkeep(plan: Plan, assetId: string, amount: number): Plan {
  const a = plan.assets.find((x) => x.id === assetId);
  if (!a) return plan;
  const existing = upkeepOf(plan, assetId);
  if (existing) return { ...plan, goals: plan.goals.map((g) => (g.id === existing.id ? { ...g, amount: amount / Math.max(1, g.count) } : g)) };
  const goal: Goal = {
    id: newId(),
    name: `${assetLabel(a, plan)}: tax, insurance, upkeep`,
    category: categoryOf(a),
    amount,
    count: 1,
    frequency: "recurring",
    everyYears: 1,
    start: { type: "freedom" },
    end: { type: "end" },
    priority: a.kind === "home" ? "need" : "want",
    votes: blankVotes(plan),
    note: "",
    asset: a.id,
  };
  return { ...plan, goals: [...plan.goals, goal] };
}

/**
 * Adds a template's goal. A template tied to an asset brings the asset too: home upkeep links to
 * a home you own that has no upkeep yet (or adds one); a purchase adds the asset it buys and its upkeep.
 */
export function addFromTemplate(plan: Plan, t: GoalTemplate, id: string = newId()): Plan {
  const goal: Goal = { ...t.goal, id, votes: blankVotes(plan), note: "" };
  if (!t.asset) return { ...plan, goals: [...plan.goals, goal] };
  if (t.goal.frequency === "recurring") {
    const free = plan.assets.find((a) => a.kind === t.asset && a.purchaseGoal === null && !upkeepOf(plan, a.id));
    const asset = free ?? newAsset(t.asset);
    return { ...plan, assets: free ? plan.assets : [...plan.assets, asset], goals: [...plan.goals, { ...goal, asset: asset.id }] };
  }
  const asset: Asset = { ...newAsset(t.asset), purchaseGoal: id };
  const goals = [...plan.goals, { ...goal, asset: asset.id }];
  if (t.upkeep) goals.push({ ...t.upkeep, id: newId(), votes: blankVotes(plan), note: "", asset: asset.id });
  return { ...plan, assets: [...plan.assets, asset], goals };
}

/** Removes an asset, the goals tied to it, and any home bought to replace it. */
export function removeAsset(plan: Plan, assetId: string): Plan {
  const gone = new Set([assetId]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const a of plan.assets) {
      if (a.replaces && gone.has(a.replaces) && !gone.has(a.id)) {
        gone.add(a.id);
        grew = true;
      }
    }
  }
  return {
    ...plan,
    assets: plan.assets.filter((a) => !gone.has(a.id)),
    goals: plan.goals.filter((g) => !g.asset || !gone.has(g.asset)),
  };
}

/** Removes a goal. Removing a purchase removes what it buys, with that asset's other goals. */
export function removeGoal(plan: Plan, goalId: string): Plan {
  const bought = plan.assets.find((a) => a.purchaseGoal === goalId);
  if (bought) return removeAsset(plan, bought.id);
  return { ...plan, goals: plan.goals.filter((g) => g.id !== goalId) };
}

export interface Downsize {
  when: When;
  /** Price of the next home, today's dollars. */
  price: number;
  /** Yearly tax, insurance and upkeep of the next home. */
  upkeep: number;
}

/** The home bought to replace this asset, if any. */
export const replacementOf = (plan: Plan, assetId: string): Asset | undefined => plan.assets.find((a) => a.replaces === assetId);

/** The downsize planned for an asset, if it's sold and replaced. */
export function downsizeOf(plan: Plan, assetId: string): Downsize | null {
  const a = plan.assets.find((x) => x.id === assetId);
  const next = replacementOf(plan, assetId);
  if (!a?.sale || !next) return null;
  const buy = plan.goals.find((g) => g.id === next.purchaseGoal);
  const keep = upkeepOf(plan, next.id);
  return { when: a.sale.when, price: buy ? buy.amount * buy.count : 0, upkeep: keep ? keep.amount * keep.count : 0 };
}

/**
 * Sell an asset and buy a smaller home at the same time. The next home is an asset of its own,
 * bought by a need, with its own upkeep; the old home's upkeep ends with the sale.
 */
export function downsize(plan: Plan, assetId: string, d: Downsize): Plan {
  const old = plan.assets.find((a) => a.id === assetId);
  if (!old) return plan;
  const assets = plan.assets.map((a) => (a.id === assetId ? { ...a, sale: { when: d.when } } : a));
  const next = replacementOf(plan, assetId);
  if (next) {
    return {
      ...plan,
      assets,
      goals: plan.goals.map((g) => {
        if (g.id === next.purchaseGoal) return { ...g, amount: d.price, count: 1, start: d.when };
        if (g.asset === next.id && g.frequency === "recurring") return { ...g, amount: d.upkeep / Math.max(1, g.count), start: d.when };
        return g;
      }),
    };
  }
  const buyId = newId();
  const home: Asset = { ...newAsset("home"), owner: old.owner, growth: old.growth, sellingCosts: old.sellingCosts, purchaseGoal: buyId, replaces: old.id };
  const shared = { category: "home" as const, count: 1, everyYears: 1, start: d.when, end: { type: "end" as const }, priority: "need" as const, votes: blankVotes(plan), note: "", asset: home.id };
  return {
    ...plan,
    assets: [...assets, home],
    goals: [
      ...plan.goals,
      { ...shared, id: buyId, name: "Buy the next home", amount: d.price, frequency: "once" },
      { ...shared, id: newId(), name: "Next home: tax, insurance, upkeep", amount: d.upkeep, frequency: "recurring" },
    ],
  };
}

/** Keep the asset after all: no sale, and no replacement home. */
export function cancelSale(plan: Plan, assetId: string): Plan {
  const next = replacementOf(plan, assetId);
  const kept = { ...plan, assets: plan.assets.map((a) => (a.id === assetId ? { ...a, sale: null } : a)) };
  return next ? removeAsset(kept, next.id) : kept;
}
