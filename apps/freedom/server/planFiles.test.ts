import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { joinPlan, splitPlan, type Household, type Raw } from "@kumiren/engine/household";
import { normalizePlan, normalizePlanReporting, samplePlan, type Plan } from "@kumiren/engine/plan";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HOUSEHOLDS } from "../src/fixtures/households";
import { PlanFiles } from "@kumiren/local-server/planFiles";

let dir: string;
let files: PlanFiles;
const at = (name: string) => path.join(dir, name);
/** As it is once it has been through a file. */
const saved = (plan: Plan) => JSON.parse(JSON.stringify(plan)) as Raw;
const opened = async () => JSON.parse((await files.read())!) as Raw;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "kumiren-files-"));
  files = new PlanFiles(at("plan.json"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("a plan in two files", () => {
  const today = new Date(2026, 11, 22);
  for (const h of HOUSEHOLDS) {
    it(`gives back exactly the plan saved: ${h.id}`, async () => {
      const plan = saved(h.plan(today));
      await files.save(plan);
      expect((await readdir(dir)).sort()).toEqual(["freedom.json", "household.json"]);
      expect(await opened()).toEqual(plan);
    });
  }

  it("keeps the facts apart from the freedom plan, pointing at people by id", () => {
    const base = samplePlan();
    const plan = saved({
      ...base,
      tax: { ...base.tax, homes: [{ state: "FL", from: null }, { state: "NC", from: { type: "freedom" } }], homeSaid: true },
      savings: { ...base.savings, detail: "accounts", accounts: [{ id: "k", name: "", provider: "Fidelity", kind: "401k", owner: 1, balance: 500_000, monthlyContribution: 900, employerMatch: 100, beneficiary: "yes" }] },
      policies: [
        { id: "t", name: "", insured: 0, kind: "term", benefit: 1, premium: 2, ends: { type: "year", year: 2040 } },
        { id: "r", name: "", insured: "both", kind: "term", benefit: 1, premium: 2, ends: { type: "retire", person: 1 } },
      ],
      sources: { "account:k": { kind: "statement", asOf: "2026-12-01" }, "pay:0": { kind: "estimate", asOf: "2026-12-02" } },
    });
    const parts = splitPlan(plan);
    const household = parts.household as unknown as Household;
    expect(household.people).toEqual([{ id: "person-1", name: "Alex", birthYear: 1976, birthMonth: 3 }, { id: "person-2", name: "Jordan", birthYear: 1978, birthMonth: 8 }]);
    expect(household.state).toBe("FL");
    expect(household.savings.accounts).toEqual([{ id: "k", name: "", provider: "Fidelity", kind: "401k", owner: "person-2", balance: 500_000, beneficiary: "yes" }]);
    expect(household.policies.map((p) => [p.insured, p.ends])).toEqual([["person-1", { type: "year", year: 2040 }], ["both", undefined]]);
    expect(household.sources).toEqual({ "account:k": { kind: "statement", asOf: "2026-12-01" } });
    // Something the plan buys later isn't owned today.
    const later = (plan.assets as Raw[]).filter((a) => a.purchaseGoal !== null).map((a) => a.id);
    expect(later.length).toBeGreaterThan(0);
    expect(household.assets.map((a) => a.id)).toEqual((plan.assets as Raw[]).map((a) => a.id).filter((id) => !later.includes(id)));
    expect(joinPlan(parts.household, parts.freedom)).toEqual(plan);
  });

  it("takes in what another app changed in the household's facts", async () => {
    await files.save(saved(samplePlan()));
    const household = JSON.parse(await readFile(at("household.json"), "utf8")) as Household;
    household.people[1].name = "Jo";
    household.state = "NC";
    household.savings.accounts = [{ id: "new", name: "Found", provider: "", kind: "savings" as never, owner: "person-2", balance: 5 }, ...household.savings.accounts];
    await writeFile(at("household.json"), JSON.stringify(household));
    const plan = normalizePlan(await opened());
    expect(plan.people[1]).toMatchObject({ name: "Jo", retireAge: samplePlan().people[1].retireAge });
    expect(plan.tax).toMatchObject({ homeSaid: true, homes: [{ state: "NC", from: null }] });
    expect(plan.savings.accounts.at(-1)).toMatchObject({ name: "Found", owner: 1, monthlyContribution: 0 });
  });

  it("opens a household that has no freedom plan yet, with set-up still to do", async () => {
    await files.save(saved(samplePlan()));
    await rm(at("freedom.json"));
    const { plan, repairs } = normalizePlanReporting(await opened());
    expect(repairs).toEqual([]);
    expect(plan.people.map((p) => p.name)).toEqual(["Alex", "Jordan"]);
    expect(plan.setupDone).toBe(false);
    expect(plan.goals).toEqual([]);
  });

  it("stays in one file when two wouldn't give back the same plan", async () => {
    const plan = saved(samplePlan());
    (plan.people as Raw[])[1].id = "person-1";
    await files.save(plan);
    expect(await readdir(dir)).toEqual(["plan.json"]);
    expect(await opened()).toEqual(plan);
  });
});

describe("moving over from one file", () => {
  it("leaves the old file alone until the first save, then keeps it for good", async () => {
    const old = saved(samplePlan());
    for (const p of old.people as Raw[]) delete p.id;
    const text = JSON.stringify(old);
    await writeFile(at("plan.json"), text);
    expect(await files.read()).toBe(text);
    expect(await readdir(dir)).toEqual(["plan.json"]);

    const page = normalizePlan(JSON.parse((await files.read())!));
    // Read twice, it is the same plan: the ids given to people don't change until they are saved.
    expect(normalizePlan(JSON.parse(text)).people).toEqual(page.people);
    await files.save(saved(page));
    expect((await readdir(dir)).sort()).toEqual(["freedom.json", "household.json", "plan.before-household.json"]);
    expect(await readFile(at("plan.before-household.json"), "utf8")).toBe(text);

    // A later copy put back doesn't replace it.
    await files.replace(JSON.stringify(saved(samplePlan())));
    await files.save(saved(page));
    expect(await readFile(at("plan.before-household.json"), "utf8")).toBe(text);
  });
});

describe("a save cut short", () => {
  it("leaves the old plan or the new one whole, wherever it stopped", async () => {
    const before = saved(samplePlan());
    const after = saved({ ...samplePlan(), people: samplePlan().people.slice(0, 1), goals: [], assets: [] });
    const texts = async (plan: Raw) => {
      await files.save(plan);
      return { household: await readFile(at("household.json"), "utf8"), freedom: await readFile(at("freedom.json"), "utf8") };
    };
    const old = await texts(before);
    const next = await texts(after);
    const whole = JSON.stringify(after);
    // After each step of a save: the whole plan, then each part, then the whole plan's file gone.
    const stops: [string | null, string, string, Raw][] = [
      [null, old.household, old.freedom, before],
      [whole, old.household, old.freedom, after],
      [whole, next.household, old.freedom, after],
      [whole, next.household, next.freedom, after],
      [null, next.household, next.freedom, after],
    ];
    for (const [plan, household, freedom, expected] of stops) {
      await (plan === null ? rm(at("plan.json"), { force: true }) : writeFile(at("plan.json"), plan));
      await writeFile(at("household.json"), household);
      await writeFile(at("freedom.json"), freedom);
      expect(await opened()).toEqual(expected);
      // And the next save clears up after it.
      await files.save(expected);
      expect((await readdir(dir)).sort()).toEqual(["freedom.json", "household.json"]);
      expect(await opened()).toEqual(expected);
    }
  });

  it("says what is wrong with a missing or unreadable file, and opens a copy put in its place", async () => {
    const plan = saved(samplePlan());
    await files.save(plan);
    await rm(at("household.json"));
    await expect(files.read()).rejects.toThrow(/household\.json is missing/);
    await writeFile(at("household.json"), "{oops");
    await expect(files.read()).rejects.toThrow(/household\.json can't be read/);
    await files.replace(JSON.stringify(plan));
    expect(await opened()).toEqual(plan);
  });
});
