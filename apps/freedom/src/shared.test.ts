import { describe, expect, it } from "vitest";
import { availableLevers } from "@kumiren/engine";
import { costWords } from "./goaltext";
import { initial, nameOf } from "@kumiren/engine/people";
import { ASSUMPTION_PRESETS, blankPlan, normalizePlan, normalizePlanReporting, placeholderBirthYear, samplePlan, type Goal, type Plan } from "@kumiren/engine/plan";
import { matchingPreset } from "./presets";
import { birthYearOk } from "./pages/setup/shared";
import { alignment, votePrompt, votesDiffer } from "./votes";

const goal = (votes: Goal["votes"]): Goal => ({ ...samplePlan().goals[0], votes });

describe("matchingPreset", () => {
  it("finds the preset the market numbers equal, whatever the tax and fees", () => {
    for (const pr of ASSUMPTION_PRESETS) {
      const a = { ...samplePlan().assumptions, ...pr.values, fees: 0.01, withdrawalTax: 0.2 };
      expect(matchingPreset(a)?.id).toBe(pr.id);
    }
  });

  it("is undefined once a market number is changed by hand", () => {
    const a = { ...samplePlan().assumptions, ...ASSUMPTION_PRESETS[1].values };
    expect(matchingPreset({ ...a, returnAfter: a.returnAfter + 0.001 })).toBeUndefined();
  });
});

describe("names", () => {
  it("falls back to a position when someone has not given a name", () => {
    expect(nameOf({ name: "  " }, 1)).toBe("Person 2");
    expect(nameOf({ name: " Sam " }, 0)).toBe("Sam");
    expect(initial("  sam", 0)).toBe("S");
    expect(initial("", 1)).toBe("2");
  });

  it("takes a whole character for the avatar, even one outside the basic plane", () => {
    expect(initial("𠮷野", 0)).toBe("𠮷");
    expect(initial("🌻 Sunny", 0)).toBe("🌻");
  });
});

describe("two people's answers", () => {
  it("is open until both have answered, then agree or differ", () => {
    expect(alignment(goal([null, null]), true)).toBe("open");
    expect(alignment(goal(["need", null]), true)).toBe("open");
    expect(alignment(goal(["need", "need"]), true)).toBe("agree");
    expect(alignment(goal(["need", "want"]), true)).toBe("differ");
    expect(alignment(goal(["need", "want"]), false)).toBe("open");
  });

  it("counts a skip against a priority as a difference", () => {
    expect(votesDiffer(goal(["skip", "wish"]))).toBe(true);
    expect(votesDiffer(goal(["skip", "skip"]))).toBe(false);
  });

  it("starts the talk from whoever leans further", () => {
    expect(votePrompt("need", "want", ["Ann", "Bo"])).toMatch(/^For Ann this is a need/);
    expect(votePrompt("wish", "skip", ["Ann", "Bo"])).toMatch(/^Bo would leave this out and Ann calls it a wish/);
    expect(votePrompt("want", "wish", ["Ann", "Bo"])).toMatch(/^Ann would pay for this before Bo would/);
  });
});

describe("costWords", () => {
  it("says a recurring goal in one line", () => {
    const g: Goal = { ...samplePlan().goals[0], amount: 12_500, count: 2, frequency: "recurring", everyYears: 1, start: { type: "freedom" }, end: { type: "age", person: 0, age: 85 } };
    const people = [{ ...samplePlan().people[0], name: "Alex" }];
    expect(costWords(g, people)).toBe("$12,500 × 2 a year from freedom until Alex is 85");
  });
});

describe("today comes from the caller", () => {
  it("sets a blank plan's stand-in birth year and what a typed year may be", () => {
    const today = new Date(2030, 5, 1);
    expect(blankPlan(today).people.every((p) => p.birthYear === placeholderBirthYear(today))).toBe(true);
    expect(placeholderBirthYear(today)).toBe(1985);
    expect(birthYearOk("2012", today)).toBe(true);
    expect(birthYearOk("2013", today)).toBe(false);
    expect(birthYearOk("1919", today)).toBe(false);
    expect(birthYearOk("19", today)).toBe(false);
  });

  it("dates the downsize move from the date given, not from the clock", () => {
    const plan = samplePlan();
    const label = (today: Date) => availableLevers(plan, today).find((l) => l.id === "downsize")?.label;
    const now = label(new Date(2026, 10, 1));
    const later = label(new Date(2070, 0, 1));
    expect(now).toBeDefined();
    expect(later).toBeDefined();
    expect(later).not.toBe(now);
  });
});

describe("reporting what opening a plan file had to change", () => {
  const open = (edit: (p: Record<string, any>) => void) => {
    const raw = JSON.parse(JSON.stringify(samplePlan()));
    edit(raw);
    return normalizePlanReporting(JSON.parse(JSON.stringify(raw))).repairs;
  };

  it("lists each unusable figure with what was saved and what it became", () => {
    const repairs = open((raw) => {
      raw.people = [raw.people[0]];
      raw.income = [];
      raw.assets = [];
      raw.policies = [];
      raw.goals = [{ ...raw.goals[0], id: "g-travel", name: "Travel", amount: null, votes: ["need"], start: { type: "retire", person: 1 } }];
      raw.savings = { detail: "accounts", accounts: [{ id: "a1", name: "IRA", kind: "mystery", owner: 0, balance: 100 }] };
      raw.assumptions.returnBefore = 1.5;
    });
    expect(repairs.map((r) => [r.what, r.was, r.now, r.unit]).sort()).toEqual(
      [
        ['Account "IRA": kind', "mystery", "retirement-other", "text"],
        ["Assumptions: return before", 1.5, 0.05, "rate"],
        ['Goal "Travel": amount', null, 0, "money"],
        ['Goal "Travel": start (who stops working)', 1, 0, "person"],
      ].sort(),
    );
  });

  it("reports a repeated id, votes cut to the people there are, and entries left out", () => {
    const repairs = open((raw) => {
      raw.goals[1].id = raw.goals[0].id;
      raw.income[1].person = 1;
      raw.people = [raw.people[0]];
    });
    const what = repairs.map((r) => r.what);
    expect(what).toContain(`Goal "${samplePlan().goals[1].name}": id`);
    expect(what).toContain(`Goal "${samplePlan().goals[0].name}": votes (one per person)`);
    expect(repairs).toContainEqual({ what: 'Income "social-security"', was: "belongs to a person who isn't in the plan", now: "left out", unit: "text" });
  });

  it("does not report a field an older version lacked, or a version 2 file", () => {
    expect(open((raw) => {
      raw.version = 2;
      for (const key of ["tax", "investing", "objective", "reviews", "sources"]) delete raw[key];
      delete raw.goals[0].votes;
      delete raw.assets[0].state;
    })).toEqual([]);
  });
});

describe("opening a plan file that is incomplete or damaged", () => {
  /** What a saved file looks like after a round trip through JSON, which turns NaN and Infinity into null. */
  const saved = (edit: (p: Record<string, any>) => void): Plan => {
    const raw = JSON.parse(JSON.stringify(samplePlan()));
    edit(raw);
    return normalizePlan(JSON.parse(JSON.stringify(raw)));
  };
  const numbers = (o: unknown): unknown[] => (typeof o === "number" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(numbers) : []);

  it("leaves a good plan exactly as it is", () => {
    expect(normalizePlan(JSON.parse(JSON.stringify(samplePlan())))).toEqual(samplePlan());
  });

  it("fills a missing section instead of failing", () => {
    const p = saved((raw) => {
      for (const key of ["savings", "assumptions", "legacy", "goals", "income", "assets", "policies", "baseline", "tax", "investing", "objective", "reviews", "decisions", "sources"]) delete raw[key];
    });
    expect(p.goals).toEqual([]);
    expect(p.income).toEqual([]);
    expect(p.legacy).toEqual({ mode: "preserve", target: 0, countAssets: true });
    expect(p.assumptions.returnBefore).toBe(samplePlan().assumptions.returnBefore);
    expect(p.baseline).toHaveLength(4);
    expect(p.tax.homes).toHaveLength(1);
  });

  it("replaces a null saved for a number (NaN) with a neutral figure rather than carrying NaN", () => {
    const p = saved((raw) => {
      raw.people[0].retireAge = null;
      raw.people[1].workIncome = null;
      raw.goals[0].amount = null;
      raw.goals[0].everyYears = null;
      raw.assumptions.returnBefore = null;
      raw.savings.balance = null;
      raw.assets[0].loan = { balance: null, rate: null, monthlyPayment: null };
      raw.income[0].claimAge = null;
    });
    expect(p.people[0].retireAge).toBe(60);
    expect(p.people[1].workIncome).toBe(0);
    expect(p.goals[0]).toMatchObject({ amount: 0, everyYears: 1 });
    expect(p.assumptions.returnBefore).toBe(samplePlan().assumptions.returnBefore);
    expect(p.assets[0].loan).toEqual({ balance: 0, rate: 0, monthlyPayment: 0 });
    expect(p.income[0]).toMatchObject({ claimAge: 67 });
    expect(numbers(p).every(Number.isFinite)).toBe(true);
  });

  it("treats a figure too large to plan with as missing", () => {
    expect(saved((raw) => (raw.goals[0].amount = 1e300)).goals[0].amount).toBe(0);
  });

  it("treats an age, year or rate no plan could have as missing, so a damaged file can't hang or break the projection", () => {
    const p = saved((raw) => {
      raw.people[0].lifeExpectancy = 1e6;
      raw.people[0].retireAge = -1e6;
      raw.goals[0].start = { type: "year", year: 1e9 };
      raw.goals[1].start = { type: "age", person: 0, age: 1e6 };
      raw.assumptions.returnAfter = -1;
      raw.assumptions.withdrawalTax = 1;
      raw.assets[0].loan = { balance: 240_000, rate: 50, monthlyPayment: 2_150 };
      raw.investing.stocksAfter = 5;
    });
    expect(p.people[0]).toMatchObject({ lifeExpectancy: 95, retireAge: 60 });
    expect(p.goals[0].start).toEqual({ type: "freedom" });
    expect(p.goals[1].start).toEqual({ type: "freedom" });
    expect(p.assumptions).toMatchObject({ returnAfter: samplePlan().assumptions.returnAfter, withdrawalTax: samplePlan().assumptions.withdrawalTax });
    expect(p.assets[0].loan).toMatchObject({ rate: 0, monthlyPayment: 2_150 });
    expect(p.investing.stocksAfter).toBe(0.6);
    expect(() => saved((raw) => (raw.people[0].birthYear = 1e6))).toThrow(/no usable birth year/);
  });

  it("points everything at the first person when the second isn't in the plan", () => {
    const p = saved((raw) => {
      raw.people = [raw.people[0]];
      raw.savings = { ...raw.savings, detail: "accounts", accounts: [{ id: "x", name: "", provider: "", kind: "401k", owner: 1, balance: 10_000, monthlyContribution: 100, employerMatch: 0 }] };
      raw.assets[0].owner = 1;
      raw.policies = [{ ...raw.policies[0], insured: 1 }, { ...raw.policies[0], id: "both", insured: "both" }];
      raw.goals[0].start = { type: "retire", person: 1 };
      raw.goals[1].start = { type: "age", person: 5, age: 70 };
    });
    expect(p.savings.accounts[0].owner).toBe(0);
    expect(p.assets[0].owner).toBe(0);
    expect(p.income.map((i) => i.kind === "social-security" && i.person)).toEqual([0]);
    expect(p.policies.map((x) => [x.id, x.insured])).toEqual([["both", 0]]);
    expect(p.goals[0].start).toEqual({ type: "retire", person: 0 });
    expect(p.goals[1].start).toEqual({ type: "age", person: 0, age: 70 });
    expect(p.goals.every((g) => g.votes.length === 1)).toBe(true);
  });

  it("gives every goal one answer per person", () => {
    const p = saved((raw) => {
      raw.goals[0].votes = null;
      raw.goals[1].votes = ["need"];
      raw.goals[2].votes = ["need", "bogus", "wish"];
    });
    expect(p.goals.slice(0, 3).map((g) => g.votes)).toEqual([[null, null], ["need", null], ["need", null]]);
  });

  it("repairs what can't be read instead of letting it reach the model, and sells nothing on a guess", () => {
    const p = saved((raw) => {
      raw.goals[0].category = "bogus";
      raw.goals[0].start = null;
      raw.goals[1].id = raw.goals[2].id;
      raw.savings = { ...raw.savings, detail: "accounts", accounts: [{ id: "x", kind: "crypto", owner: 0, balance: 5_000 }] };
      raw.income = [{ id: "i", kind: "bogus", amount: 1_000 }, null, { id: "j", kind: "other", source: "bogus", amount: 1_000 }];
      raw.assets[0].sale = {};
    });
    expect(p.goals[0]).toMatchObject({ category: "other", start: { type: "freedom" } });
    expect(new Set(p.goals.map((g) => g.id)).size).toBe(p.goals.length);
    expect(p.savings.accounts[0]).toMatchObject({ kind: "retirement-other", balance: 5_000 });
    expect(p.savings.balance).toBe(5_000);
    expect(p.income.map((i) => i.kind === "other" && i.source)).toEqual(["other"]);
    expect(p.assets[0].sale).toBeNull();
  });

  it("refuses a file with no one in it, or no birth year, and says so", () => {
    expect(() => saved((raw) => (raw.people = []))).toThrow(/no one in it/);
    expect(() => saved((raw) => delete raw.people)).toThrow(/no one in it/);
    expect(() => saved((raw) => (raw.people[1].birthYear = null))).toThrow(/Person 2 has no usable birth year/);
    expect(() => normalizePlan([])).toThrow(/isn't a plan/);
  });
});
