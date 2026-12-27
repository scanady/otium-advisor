import { describe, expect, it } from "vitest";
import { newAccount, setSavings, switchDetail } from "@kumiren/engine/accounts";
import { samplePlan, type Account, type Plan } from "@kumiren/engine/plan";
import { buildContext } from "./context";
import { beneficiariesToConfirm } from "@kumiren/engine/accounts";
import { basics } from "./basics";
import { stampBasis, statusOf } from "./status";

const today = new Date(2026, 10, 30);

const held = (accounts: Account[]): Plan => setSavings(samplePlan(), (s) => ({ ...switchDetail(s, "accounts"), accounts }));
const estate = (plan: Plan) => {
  const ctx = buildContext(plan, today);
  const all = basics.decide(ctx);
  return { ctx, all, item: all.find((d) => d.key === "estate-documents")! };
};
const named = (a: Account, beneficiary?: Account["beneficiary"]): Account => ({ ...a, beneficiary });

describe("the wills and documents item and each account's beneficiary", () => {
  const k0 = { ...newAccount("401k", 0, 800_000), provider: "Fidelity" };
  const k1 = { ...newAccount("401k", 1, 500_000), provider: "Vanguard" };
  const ira = newAccount("roth-ira", "joint", 100_000);
  const hsa = newAccount("hsa", 0, 20_000);
  const brokerage = newAccount("brokerage", "joint", 300_000);

  it("names every retirement account and HSA with no beneficiary confirmed, and leaves brokerage and cash out", () => {
    const plan = held([k0, k1, hsa, brokerage, newAccount("cash", "joint", 50_000)]);
    expect(beneficiariesToConfirm(plan).map((a) => a.id)).toEqual([k0.id, k1.id, hsa.id]);
    const { item } = estate(plan);
    expect(item.why).toContain("3 accounts have no beneficiary confirmed: Alex's Fidelity 401(k), Jordan's Vanguard 401(k) and Alex's HSA.");
    expect(item.why).toContain("A beneficiary form overrides a will");
  });

  it("counts 'not sure' as unconfirmed, and drops an account once it is confirmed", () => {
    const plan = held([named(k0, "yes"), named(k1, "unsure"), ira]);
    expect(beneficiariesToConfirm(plan).map((a) => a.id)).toEqual([k1.id, ira.id]);
    expect(estate(plan).item.why).toContain("2 accounts have no beneficiary confirmed: Jordan's Vanguard 401(k) and Joint Roth IRA.");
    expect(estate(held([named(k0, "yes"), named(k1, "yes"), named(ira, "yes")])).item.why).not.toContain("beneficiary confirmed");
    expect(estate(held([named(k0, "yes"), k1])).item.why).toContain("1 account has no beneficiary confirmed: Jordan's Vanguard 401(k).");
  });

  it("is not offered as done while any is unconfirmed, and is once all are", () => {
    expect(estate(held([named(k0, "yes"), k1])).item.options.map((o) => o.id)).toEqual(["update"]);
    expect(estate(held([named(k0, "yes"), named(k1, "yes"), brokerage])).item.options.map((o) => o.id)).toEqual(["current", "update"]);
    expect(estate(held([named(k0, "yes"), k1])).item.options[0].actions!.map((a) => a.text)).toContain("Check the beneficiary on Jordan's Vanguard 401(k), and on every life insurance policy");
  });

  it("reopens a decision recorded as done when an account is added with no beneficiary confirmed", () => {
    const before = held([named(k0, "yes"), named(k1, "yes")]);
    const { item, ctx } = estate(before);
    const record = { id: "r1", key: "estate-documents", date: today.toISOString(), question: item.question, choice: "current", choiceLabel: "Done", recommended: null, reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: stampBasis(item, ctx), actions: [] };
    const recorded = { ...before, decisions: [record] };
    expect(statusOf(estate(recorded).ctx, estate(recorded).item, [], [], null).revisit).toEqual([]);
    const added = { ...recorded, savings: { ...recorded.savings, accounts: [...recorded.savings.accounts, ira] } };
    expect(statusOf(estate(added).ctx, estate(added).item, [], [], null).revisit[0]).toMatch(/Something it rested on has changed/);
  });

  it("says nothing about accounts when savings are held as one total or three groups: the forms are checked in general", () => {
    const total = samplePlan();
    expect(total.savings.detail).toBe("total");
    expect(beneficiariesToConfirm(total)).toEqual([]);
    expect(estate(total).item.why).not.toContain("beneficiary confirmed");
    expect(estate(total).item.options.map((o) => o.id)).toEqual(["current", "update"]);
    const groups = setSavings(total, (s) => switchDetail(s, "groups"));
    expect(beneficiariesToConfirm(groups)).toEqual([]);
    expect(estate(groups).item.options.map((o) => o.id)).toEqual(["current", "update"]);
  });
});
