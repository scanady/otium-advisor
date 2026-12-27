import { describe, expect, it } from "vitest";
import { emptyEstate, normalizeEstate, type Estate } from "./estate.ts";
import { joinPlan, splitPlan, type Household, type Raw } from "./household.ts";
import { normalizePlan, samplePlan, type ActionItem, type DecisionRecord, type Plan } from "./plan.ts";
import { jobsOf, opensOn, roundOf } from "./rounds.ts";
import { calendarFile, grouped, setRound, todosOf } from "./todo.ts";

const TODAY = new Date(2026, 11, 26, 12);
const plan = (more: Partial<Plan> = {}): Plan => ({ ...samplePlan(), synthetic: false, setupDone: true, ...more });
const record = (key: string, ...texts: string[]) => ({ id: `r-${key}`, key, date: "2026-12-01T12:00:00.000Z", question: "Q", choice: "x", choiceLabel: "X", recommended: null, reason: "", provisional: false, agreed: [true, true], note: "", metrics: null, basis: "", actions: texts.map((text, i): ActionItem => ({ id: `${key}-${i}`, text, who: "you", due: "2027-02-10", done: null })) }) as DecisionRecord;
const estateFor = (p: Plan, more: Record<string, unknown> = {}): Estate => normalizeEstate({ ...emptyEstate(), relatives: [{ id: "y", name: "Kit", relation: "child", birthYear: 2000, parent: null, benefits: false }], setupDone: true, plan: { aim: "last", design: "long", ...more } }, splitPlan(p as unknown as Raw).household as unknown as Household);
const all = (p: Plan, estate: Estate | null = null, today = TODAY) => {
  const { household, freedom } = splitPlan(JSON.parse(JSON.stringify(p))) as unknown as { household: Household; freedom: Raw };
  return todosOf({ household, freedom, plan: p, estate, today });
};
const aged = (...ages: number[]) => plan({ people: plan().people.map((x, i) => ({ ...x, birthYear: 2026 - ages[i], birthMonth: 6 })) });
const jobs = (p: Plan, today = TODAY) => jobsOf(splitPlan(JSON.parse(JSON.stringify(p))).household as unknown as Household, p, today);

describe("a job that comes round every year", () => {
  const JAN = { month: 0 }, DEC = { month: 11, day: 7, closes: true };
  it("is this year's until it is done, and next year's after, however early or late it was done", () => {
    expect(roundOf(JAN, "2026-12-01", null, "2026-12-26")).toEqual({ due: "2027-01-31", missed: null });
    expect(roundOf(JAN, "2026-12-01", "2026-12-26", "2026-12-26").due).toBe("2028-01-31");
    expect(roundOf(JAN, "2026-12-01", "2027-02-20", "2027-02-20").due).toBe("2028-01-31");
  });
  it("stays late when missed, then says which year went by", () => {
    expect(roundOf(JAN, "2026-12-01", null, "2027-06-01")).toEqual({ due: "2027-01-31", missed: null });
    expect(roundOf(JAN, "2026-12-01", null, "2027-12-01")).toEqual({ due: "2028-01-31", missed: 2027 });
  });
  it("can be done only once it is near, so marking it done always counts", () => {
    const [job] = jobs(aged(64, 70)).filter((x) => x.id === "medicare:person-1");
    expect(job.opens).toBe("2027-02-28");
    const { due } = roundOf(JAN, "2026-12-01", null, "2026-12-26");
    expect(roundOf(JAN, "2026-12-01", opensOn(due), "2026-12-26").due).toBe("2028-01-31");
  });
  it("opens open enrollment on the day it opens", () => {
    const review = jobs(aged(70, 70)).find((x) => x.id === "medicare-review")!;
    expect([review.opens, review.due]).toEqual(["2027-10-15", "2027-12-07"]);
  });
  it("moves on at once when the window has shut", () => {
    expect(roundOf(DEC, "2026-01-01", null, "2026-12-07").due).toBe("2026-12-07");
    expect(roundOf(DEC, "2026-01-01", null, "2026-12-08")).toEqual({ due: "2027-12-07", missed: 2026 });
    expect(roundOf(DEC, "2026-01-01", "2026-11-01", "2026-12-26")).toEqual({ due: "2027-12-07", missed: null });
  });
});

describe("jobs the calendar asks for", () => {
  it("dates Medicare before the month each turns 65, and leaves out who is long past it", () => {
    const found = jobs(aged(64, 70)).filter((x) => x.id.startsWith("medicare:"));
    expect(found.map((x) => [x.who, x.due])).toEqual([["person-1", "2027-05-31"]]);
  });
  it("asks for yearly withdrawals only of someone with pre-tax savings, from the right year", () => {
    const own = (p: Plan): Plan => ({ ...p, savings: { ...p.savings, detail: "accounts", accounts: [{ id: "k", name: "", provider: "", kind: "traditional-ira", owner: 0, balance: 1_000, monthlyContribution: 0, employerMatch: 0 }, { id: "r", name: "", provider: "", kind: "roth-ira", owner: 1, balance: 1_000, monthlyContribution: 0, employerMatch: 0 }] } });
    const due = (a: number, b: number) => jobs(own(aged(a, b))).filter((x) => x.id.startsWith("rmd:")).map((x) => [x.who, x.due]);
    // Born 1959: 73. Born 1960 or later: 75.
    expect(due(67, 80)).toEqual([["person-1", "2032-12-31"]]);
    expect(due(66, 80)).toEqual([["person-1", "2035-12-31"]]);
  });
  it("asks about marketplace cover only between freedom and Medicare", () => {
    const has = (p: Plan) => jobs(p).some((x) => x.id === "marketplace");
    const p = aged(60, 60);
    const cover = p.baseline.map((b) => (b.id === "health-before-medicare" ? { ...b, enabled: true, amount: 20_000 } : b));
    const free = (retireAge: number) => ({ ...p, baseline: cover, people: p.people.map((x) => ({ ...x, retireAge })) });
    expect(has(free(61))).toBe(true);
    expect(has(free(66))).toBe(false);
  });
});

describe("one list from both plans", () => {
  const p = plan({ decisions: [record("estate-documents", "Book an estate planning attorney", "Check the beneficiary on Alex's 401(k)"), record("fees", "Add up what you pay a year, in dollars, for funds and advice")] });
  it("lists a thing both plans ask for once, from the estate plan", () => {
    const alone = all(p).list.map((x) => x.title);
    expect(alone).toContain("See an estate planning attorney");
    const both = all(p, estateFor(p));
    expect(both.list.map((x) => x.title)).not.toContain("See an estate planning attorney");
    expect(both.list.some((x) => x.app === "estate" && /^Meet an estate attorney/.test(x.title))).toBe(true);
    expect(both.list.some((x) => /Check who your accounts/.test(x.title))).toBe(false);
    expect(both.list.some((x) => x.app === "freedom" && x.title === "Add up what you pay in fees")).toBe(true);
    expect(new Set(both.list.map((x) => x.id)).size).toBe(both.list.length);
  });
  it("leaves the estate steps out until a plan is chosen, and after a death points to the guide", () => {
    expect(all(p, estateFor(p, { design: null })).list.some((x) => x.app === "estate")).toBe(false);
    expect(all(p, estateFor(p, { died: { "person-1": "2026-12-01" } })).list.filter((x) => x.app === "estate").map((x) => x.at)).toEqual(["#/after/person-1"]);
  });
  it("puts every thing in exactly one place, late first", () => {
    const march = new Date(2027, 2, 1, 12);
    const { list } = all(p, estateFor(p), march);
    const g = grouped(list, march);
    expect([...g.now, ...g.undated, ...g.months.flatMap((m) => m.items), ...g.later].map((x) => x.id).sort()).toEqual(list.map((x) => x.id).sort());
    expect(g.now[0]).toMatchObject({ due: "2027-02-10", late: true });
  });
  it("keeps a job that is done once where it can be opened again", () => {
    const p64 = { ...aged(64, 70), rounds: { "medicare:person-1": "2026-12-20" } };
    const { list, done } = all(p64);
    expect([list.some((x) => x.id === "medicare:person-1"), done.map((x) => [x.id, x.done])]).toEqual([false, [["medicare:person-1", "2026-12-20"]]]);
  });
  it("remembers a yearly job in the household's own file, so either app sees it", () => {
    const old = aged(70, 70);
    const review = (x: Plan) => all(x).list.find((t) => t.id === "medicare-review")!;
    expect(review(old)).toMatchObject({ due: "2027-12-07", app: null });
    const done = { ...old, rounds: setRound(old.rounds, "medicare-review", "2027-10-20") };
    const { household, freedom } = splitPlan(JSON.parse(JSON.stringify(done)));
    expect(household.rounds).toEqual({ "medicare-review": "2027-10-20" });
    expect(freedom).not.toHaveProperty("rounds");
    const back = normalizePlan(joinPlan(household, freedom));
    expect(all(back, null, new Date(2027, 9, 21, 12)).list.find((t) => t.id === "medicare-review")!.due).toBe("2028-12-07");
    expect(setRound(back.rounds, "medicare-review", null)).toEqual({});
    expect(normalizePlan({ ...JSON.parse(JSON.stringify(old)), rounds: { a: 4, b: "soon", c: "2026-01-01" } }).rounds).toEqual({ c: "2026-01-01" });
  });
});

describe("the calendar file", () => {
  const event = (x: object) => ({ id: "a:b", app: "estate" as const, title: "Move Pat; Lee's account, into the trust", who: ["person-1"], due: "2027-02-28", state: "open" as const, late: false, yearly: false, at: "#/x", ...x });
  it("holds each dated thing as a whole day, yearly ones repeating, and nothing without a day", () => {
    const text = calendarFile([event({}), event({ id: "c", yearly: true }), event({ id: "d", due: null })], TODAY);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(text.match(/RRULE:FREQ=YEARLY/g)).toHaveLength(1);
    expect(text).toContain("DTSTART;VALUE=DATE:20270228\r\nDTEND;VALUE=DATE:20270301");
    expect(text).toContain("SUMMARY:Move Pat\\; Lee's account\\, into the trust");
    expect(text).toContain("UID:a-b@kumiren");
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("puts what is late on today, and folds long lines by bytes", () => {
    const text = calendarFile([event({ due: "2026-11-01", late: true, title: "é".repeat(90) })], TODAY);
    expect(text).toContain("DTSTART;VALUE=DATE:20261226");
    for (const line of text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, "")).toContain("é".repeat(90));
  });
});
