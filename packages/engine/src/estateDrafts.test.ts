import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emptyEstate, type Estate, type Relative } from "./estate.ts";
import { emptyDraftFacts, stateIn, type Block, type DraftFacts, type Draft } from "./estateDrafts.ts";
import { emptyEstatePlan, type EstatePlan } from "./estatePlan.ts";
import { POINTS } from "./papers/law.ts";
import { draftsFor, STATE_LAWS } from "./papers/states.ts";
import type { Household } from "./household.ts";

/** Christmas 2026, so a child born on December 30, 2008 is 17 by the calendar and 18 by the year. */
const TODAY = new Date(2026, 11, 25);
const kid = (id: string, name: string, birthYear: number): Relative => ({ id, name, relation: "child", birthYear, parent: null, benefits: false });
const adult = (id: string, name: string, relation: Relative["relation"]): Relative => ({ ...kid(id, name, 1970), relation });

function packet({ one = false, married = true, trust = false, assets, accounts = [], state = "FL", relatives = [kid("x", "Sky", 2011), kid("y", "Kit", 2005)], plan = {}, facts = {} }: { one?: boolean; married?: boolean; trust?: boolean; assets?: Household["assets"]; accounts?: Household["savings"]["accounts"]; state?: string; relatives?: Relative[]; plan?: Partial<EstatePlan>; facts?: Partial<DraftFacts> } = {}) {
  const people = [{ id: "a", name: "Alex", birthYear: 1976, birthMonth: 1 }, { id: "b", name: "Jordan", birthYear: 1978, birthMonth: 1 }].slice(0, one ? 1 : 2);
  const household: Household = {
    version: 1, synthetic: false, state, sources: {}, people, policies: [],
    savings: { detail: "accounts", balance: 0, groups: { retirement: 0, brokerage: 0, cash: 0 }, accounts },
    assets: assets ?? [{ id: "h", name: "Home", kind: "home", owner: one ? "a" : "joint", state, value: 400_000, basis: 0, loan: null }],
  };
  const estate: Estate = { ...emptyEstate(), married: one ? null : married, relatives: [...relatives, adult("d", "Robin", "sibling"), adult("o", "Morgan", "other")], plan: { ...emptyEstatePlan(), aim: "finish", design: trust ? "stage" : "will", blended: false, roles: { first: "d", next: "o", ill: "d", health: "d", guardian: "d", guardianNext: "o" }, ...plan } };
  return draftsFor(household, estate, { ...emptyDraftFacts(), county: "Hillsborough", survivorDeed: true, single: true, ...facts }, TODAY);
}
const flat = (blocks: Block[]): Block[] => blocks.flatMap((b) => (b.is === "together" ? flat(b.blocks) : [b]));
const words = (d: Draft | undefined) => flat(d?.blocks ?? []).map((b) => ("text" in b ? b.text : "rows" in b ? b.rows.flat().join(" ") : "lines" in b ? b.lines.join(" ") : "")).join("\n");
const find = (p: ReturnType<typeof packet>, id: string) => p!.drafts.find((d) => d.id.startsWith(id));
const why = (p: ReturnType<typeof packet>) => p!.stops.map((s) => s.why).join(" ");

describe("Florida drafts", () => {
  it("drafts nothing for a state whose law hasn't been read", () => expect(packet({ state: "GA" })).toBeNull());

  it("drafts a couple's wills only once the deed is known to pass the home to whoever lives longer", () => {
    expect(find(packet(), "will")).toBeDefined();
    for (const survivorDeed of [null, false]) {
      const p = packet({ facts: { survivorDeed } });
      expect(find(p, "will")).toBeUndefined();
      expect(why(p)).toMatch(/deed/);
    }
  });

  it("asks for what the wills need while only the deed stands in the way", () => {
    const p = packet({ facts: { survivorDeed: null } })!;
    expect(p.asks).toContainEqual({ fact: "deed", label: "How you own your home", has: false });
    expect(p.asks.some((a) => a.fact === "fullName" && a.about === "x")).toBe(true);
  });

  it("asks here whether either has children from before, and writes the papers once they've said no", () => {
    const p = packet({ plan: { blended: null } })!;
    expect(p.stops.map((x) => x.at)).toEqual(["papers/blended", "papers/blended"]);
    expect(p.asks).toContainEqual(expect.objectContaining({ fact: "blended", has: false }));
    expect(packet()!.stops).toEqual([]);
  });

  it("reads the state someone lives in from their address", () => {
    expect(stateIn("88 Sample Lane, Orlando, FL 32800")).toBe("FL");
    expect(stateIn("5 Elm St, Asheville, NC 28801-1234 ")).toBe("NC");
    expect(stateIn("somewhere in Orlando")).toBeNull();
    const about = (address: string) => packet({ facts: { of: { d: { address } } } })!.checks.find((c) => c.about.endsWith("to settle your estates") && c.about.startsWith("Robin"))!.says;
    expect(about("88 Sample Lane, Orlando, FL 32800")).toMatch(/while living in Florida/);
    expect(about("5 Elm St, Asheville, NC 28801")).toMatch(/another state/);
  });

  it("asks one person whether they're married, and stops if they are", () => {
    const one = { one: true, relatives: [kid("y", "Kit", 1995)] };
    expect(words(find(packet(one), "will"))).toContain("I am not married.");
    for (const single of [null, false]) expect(find(packet({ ...one, facts: { single } }), "will")).toBeUndefined();
  });

  it("goes by the birthday, not the year, for a child about to turn 18", () => {
    const relatives = [kid("x", "Sky", 2008)];
    const born = (day: string) => packet({ relatives, facts: { of: { x: { born: day } } } });
    expect(find(born("2008-12-30"), "guardian")).toBeDefined();
    expect(find(born("2008-12-25"), "guardian")).toBeUndefined();
  });

  it("leaves a blank, and says so, for someone the couple never chose", () => {
    const p = packet({ plan: { roles: {} } });
    expect(words(find(p, "will"))).toMatch(/appoint \[\[/);
    expect(words(find(p, "will"))).not.toContain("appoint Robin");
    expect(p!.asks).toContainEqual({ fact: "job", role: "first", label: "Who settles your estate", has: false });
  });

  it("prints unequal shares as whole parts that add up", () => {
    const relatives = [kid("x", "Sky", 1995), kid("y", "Kit", 1996), kid("z", "Bo", 1997)];
    const will = words(find(packet({ relatives, plan: { heirs: { first: ["x", "y", "z"], firstShares: [50, 25, 25], backup: ["d", "o"], backupShares: [80, 20] } } }), "will"));
    expect(will).toMatch(/divided into 4 equal parts: 2 to .*Sky.*1 to .*Kit.*1 to .*Bo/);
    expect(will).toMatch(/divided into 5 equal parts: 4 to .*Robin.*1 to .*Morgan/);
  });

  it("holds a share for a backup on benefits, and stops when a child under 18 is left nothing", () => {
    expect(words(find(packet({ relatives: [kid("x", "Sky", 1995), { ...adult("n", "Nell", "other"), benefits: true }], plan: { heirs: { first: ["x"], backup: ["n"] } } }), "will"))).toMatch(/Supplemental Security Income/);
    expect(find(packet({ plan: { heirs: { first: ["d"], backup: [] } } }), "will")).toBeUndefined();
  });

  it("won't give a job to a child, or the same job twice to one person", () => {
    const young = packet({ plan: { roles: { first: "x", next: "x" } } });
    expect(why(young)).toMatch(/Sky is under 18 and can't do them/);
    expect(words(find(packet({ plan: { roles: { first: "d", next: "d" } } }), "will"))).not.toMatch(/If (.*Robin.*) can't, won't.*I appoint .*Robin/);
  });

  it("stops rather than quietly leave out a child under 18, a child of unknown age, or a grandchild who may have lost a parent", () => {
    const heirs = { first: ["y"], backup: [] };
    const grown = kid("y", "Kit", 1995);
    expect(why(packet({ relatives: [kid("x", "Sky", 2011), grown], plan: { heirs } }))).toMatch(/Sky is under 18 and left nothing/);
    expect(why(packet({ relatives: [{ ...kid("x", "Sky", 0), birthYear: null }, grown], plan: { heirs } }))).toMatch(/how old Sky is/);
    expect(why(packet({ relatives: [grown, { ...kid("g", "Bo", 2015), relation: "grandchild" }], plan: { heirs } }))).toMatch(/Bo's parent/);
  });

  it("never says a later child was left out on purpose", () => {
    const will = words(find(packet({ relatives: [], plan: { heirs: { first: ["d"], backup: [] } } }), "will"));
    expect(will).toContain("I haven't left that child out on purpose");
    expect(will).not.toMatch(/nothing to any child/);
  });

  it("names a custodian for a child under 21 and none for one who is older", () => {
    const will = words(find(packet({ facts: { of: { x: { born: "2011-05-09" }, y: { born: "2005-02-20" } } } }), "will"));
    expect(will).toMatch(/as custodian for .*Sky/);
    expect(will).not.toMatch(/as custodian for .*Kit/);
  });

  it("never lets an agent's special powers pass without a Yes or No", () => {
    const power = find(packet(), "power")!;
    expect(flat(power.blocks).filter((b) => b.is === "choice").length).toBeGreaterThanOrEqual(7);
    expect(words(power)).toContain("or loses authority for any other reason, including under paragraph 4");
    const mark = (text: RegExp) => flat(power.blocks).flatMap((b) => (b.is === "item" && text.test(b.text) ? [b.mark] : []))[0];
    expect(words(power)).toContain(`being paid back under paragraph ${parseInt(mark(/paid back what they spend/))}`);
    expect(words(power)).toContain(`written notice to the person in paragraph ${parseInt(mark(/Once a year/))}.`);
  });

  it("keeps the wording Florida law prescribes", () => {
    const p = packet();
    expect(words(find(p, "power"))).toContain("This durable power of attorney is not terminated by subsequent incapacity of the principal except as provided in chapter 709, Florida Statutes.");
    expect(words(find(p, "power"))).toContain("authority to conduct banking transactions as provided in section 709.2208(1), Florida Statutes");
    expect(words(find(p, "will"))).toContain("Subscribed by me in the presence of the testator and the subscribing witnesses, by the means specified herein, all on");
  });

  it("leaves the children in when a spouse is cut out by a divorce under way", () => expect(words(find(packet(), "will"))).toMatch(/still open when I die, this will is read as if my spouse had died before me.*doesn't change Article 6/));

  it("tells them to initial the health form, which gives no power without it", () => {
    expect(find(packet(), "health")!.signing[0].says).toMatch(/initial the first two lines/);
  });
});

/** Where papers are written, so what holds for one state is held to for all. */
const STATES = Object.keys(STATE_LAWS);

describe("the living trust", () => {
  const terms = { first: "all" };
  const grown = [kid("x", "Sky", 1998), kid("y", "Kit", 1995)];
  const charity: Relative = { ...kid("c", "The Trail Society, Inc.", 0), relation: "charity", birthYear: null };
  /** Every shape it is written for, with whatever they own. */
  const SHAPES: Record<string, Parameters<typeof packet>[0]> = {
    couple: { plan: { terms } },
    "one person": { one: true, relatives: grown, plan: {} },
    "one person, no home": { one: true, assets: [], plan: {} },
    "charity only": { relatives: [charity], plan: { terms, heirs: { first: ["c"], backup: [] } } },
    "one person, charity only": { one: true, relatives: [charity], plan: { heirs: { first: ["c"], backup: ["d"] } } },
    "unequal, with a charity": { relatives: [...grown, charity], plan: { terms, heirs: { first: ["x", "y", "c"], firstShares: [50, 25, 25], backup: ["d"] } } },
    "a friend": { relatives: [], plan: { terms, heirs: { first: ["d"], backup: [] } } },
    "all at 30, freely, no grandchildren": { relatives: grown, plan: { terms: { ...terms, ages: "30", purpose: "open", child: "others" } } },
  };

  it("is written only when it is their plan, and the wills don't mention one until then", () => {
    for (const design of [null, "will"] as const) {
      const p = packet({ plan: { terms, design } });
      expect(find(p, "trust")).toBeUndefined();
      expect(words(find(p, "will"))).not.toContain("Living Trust");
    }
    expect(packet({ plan: { terms, design: "will" } })!.stops).toEqual([]);
    expect(find(packet({ trust: true, plan: { terms } }), "trust")).toBeDefined();
  });

  it("treats a term it can't hold as theirs to keep: it says where the choice is, and holds nothing else up", () => {
    const stop = packet({ trust: true, plan: { terms: { gift: "10" } } })!.stops[0];
    expect(stop.chose?.at).toBe("terms/gift");
    expect(stop.at).toBeUndefined();
  });

  it("waits for what the wills wait for", () => {
    const p = packet({ trust: true, plan: { terms }, facts: { survivorDeed: null } })!;
    expect(find(p, "trust")).toBeUndefined();
    expect(p.stops.map((x) => x.at)).toEqual(["papers/deed"]);
    // What it can't hold is said at once, not after they have answered everything else.
    for (const design of ["long", "stage"] as const) expect(packet({ plan: { design, terms: { gift: "10" } }, facts: { survivorDeed: null } })!.stops.some((x) => x.papers === "Your living trust")).toBe(true);
  });

  it.each(STATES.flatMap((state) => Object.entries(SHAPES).map(([name, shape]) => [`${name}, ${state}`, { ...shape, state }] as const)))("points to articles that say what it claims: %s", (_, shape) => {
    const p = packet({ trust: true, ...shape });
    const text = words(find(p, "trust"));
    expect(text).not.toMatch(/undefined|null|NaN|\.\.|goes divided/);
    const titles = [...text.matchAll(/^Article (\d+)\. (.*)$/gm)].map((m) => m[2]);
    const about = (n: string) => titles[Number(n) - 1];
    for (const [, n] of text.matchAll(/held or handed over under Article (\d+)/g)) expect(about(n)).toMatch(/^Shares/);
    for (const [, n] of text.matchAll(/(?:passes|take) under Article (\d+)/g)) expect(about(n)).toMatch(/^After/);
    for (const [, n] of text.matchAll(/after what Article (\d+) takes/g)) expect(about(n)).toBe("Debts and taxes");
    for (const [, n] of text.matchAll(/next person in (\d+)\.2/g)) expect(about(n)).toBe("Who runs it");
    for (const [, n] of text.matchAll(/may take under (\d+)\.3/g)) expect(about(n)).toMatch(/^Shares/);
    for (const [, a, c] of text.matchAll(/(?:as|under) (\d+)\.(\d+)/g)) expect(flat(find(p, "trust")!.blocks).some((b) => b.is === "item" && b.mark === `${a}.${c}`)).toBe(true);
  });

  it("sends what the wills hold to the trust, and nowhere if the trust stops", () => {
    expect(words(find(packet({ trust: true, plan: { terms } }), "will"))).toMatch(/to the trustee then serving of The .* Living Trust/);
    const p = packet({ trust: true, plan: { terms: { gift: "10" } } });
    expect(find(p, "trust")).toBeUndefined();
    expect(p!.stops.find((x) => x.papers === "Your living trust")!.why).toMatch(/first death/);
    expect(words(find(p, "will"))).toContain("If my spouse doesn't survive me, I give my remaining estate to my children");
  });

  it("lets each spouse take only their own part, and doesn't hold the survivor to a child's limits", () => {
    const text = words(find(packet({ trust: true, plan: { terms } }), "trust"));
    expect(text).toContain("whatever that one asks for from that one's own part");
    expect(text).toMatch(/health, education, maintenance and support, and may not use it.*This doesn't limit either of us/);
  });

  it("gives a home still in one name to the spouse outright before anyone else", () => {
    const will = words(find(packet({ trust: true, plan: { terms } }), "will"));
    expect(will).toMatch(/I give it to my spouse outright, if my spouse survives me\. If not, I give it separately to the trustee/);
  });

  it("doesn't freeze a share over student aid, and keeps a benefit from being a right to be paid", () => {
    const text = words(find(packet({ trust: true, plan: { terms } }), "trust"));
    expect(text).toContain("Student aid and help paying for ordinary health insurance don't count");
    expect(text).toMatch(/such a benefit, 5\.2 doesn't apply, whether or not they can manage money/);
  });

  it("hands over in steps that end with everything", () => {
    const steps = (ages?: string) => words(find(packet({ trust: true, relatives: grown, plan: { terms: { ...terms, ...(ages && { ages }) } } }), "trust")).split("\n").find((l) => /^From \d/.test(l));
    expect(steps()).toMatch(/^From 25 they may take up to a third of the share, from 30 up to a half of the rest, and from 35 everything/);
    expect(steps("30")).toBe("From 30 they may take all of it.");
  });

  it("says what they decided, and points at the clause that says it", () => {
    for (const shape of Object.values(SHAPES)) {
      const d = find(packet({ trust: true, ...shape }), "trust")!;
      const clause = (mark: string) => flat(d.blocks).find((b) => b.is === "item" && b.mark === mark) as { text: string } | undefined;
      expect(d.says!.length).toBeGreaterThan(2);
      for (const x of d.says!) {
        const text = clause(x.mark)?.text ?? "";
        if (/Theirs to take/.test(x.text)) expect(text).toMatch(/^From \d+ they may take/);
        else if (/^Before that/.test(x.text)) expect(text).toMatch(/^Until then/);
        else if (/ runs the trust when/.test(x.text)) expect(text).toMatch(/is the trustee/);
        else if (/shown the accounts/.test(x.text)) expect(text).toMatch(/an account every year/);
        else if (/^After/.test(x.text)) expect(text).toMatch(/divided at once|gives what is left/);
        else expect(text).toMatch(/may use, change or cancel|The trust is mine/);
      }
    }
  });

  it("starts the guide to filling it with what happens to how much, and each thing with the act", () => {
    const account = (id: string, kind: "brokerage" | "cash" | "401k", owner: string) => ({ id, name: id, provider: "", kind, owner, balance: 100_000 });
    const d = find(packet({ trust: true, plan: { terms }, accounts: [account("j", "brokerage", "joint"), account("k", "401k", "a"), account("m", "401k", "b"), account("s", "brokerage", "a")] }), "fill")!;
    const blocks = flat(d.blocks);
    expect(blocks[1]).toMatchObject({ text: expect.stringMatching(/^One thing moves in, if the attorney agrees\. Three things need a new form, or a word with the bank\. One thing stays as it is\./) });
    blocks.forEach((b, i) => { if (b.is === "act") expect(blocks[i - 1].is).toBe("heading"); });
    expect(blocks.filter((b) => b.is === "act")).toHaveLength(5);
  });

  /* ---- the part that locks, the trust that carries on, and a place kept */
  const cabin = { id: "c1", name: "Lake cabin", kind: "property" as const, owner: "joint", state: "NC", value: 300_000, basis: 0, loan: null };
  const home = { id: "h", name: "Home", kind: "home" as const, owner: "joint", state: "FL", value: 400_000, basis: 0, loan: null };
  const keeps = { assets: [home, cabin] as Household["assets"] };
  const friend = adult("e", "Lee", "other");
  const long = (terms: EstatePlan["terms"] = {}, more: Parameters<typeof packet>[0] = {}) => packet({ state, ...more, relatives: more.relatives ?? [...grown, friend], facts: { fixer: "e", ...more.facts }, plan: { design: "long", terms, ...more.plan } });
  const trustOf = (p: ReturnType<typeof packet>) => words(find(p, "trust"));
  let state = "FL";
  const LONG: Record<string, () => ReturnType<typeof packet>> = {
    "as suggested": () => long(),
    "one person": () => long({}, { one: true }),
    "nothing locked": () => long({ first: "all" }),
    "locked, then handed over at set ages": () => packet({ state, trust: true }),
    "their own decisions": () => long({ extra: "own", invest: "adviser", replace: "protector", end: "choose", pay: "none" }),
    "for any reason": () => long({ extra: "alone", invest: "trustee", replace: "court", end: "stop", fix: "court" }),
    "with a charity": () => long({}, { relatives: [...grown, charity, friend], plan: { heirs: { first: ["x", "y", "c"], firstShares: [50, 25, 25], backup: ["d"] } } }),
    "charity only": () => long({}, { relatives: [charity, friend], plan: { heirs: { first: ["c"], backup: [] } } }),
    "a place": () => long({}, { ...keeps, plan: { matters: { a: ["keep"] } } }),
    "a place, one person, one child": () => long({ sell: "any", keepFor: "0" }, { ...keeps, one: true, assets: [{ ...home, owner: "a" }, { ...cabin, owner: "a" }], relatives: [grown[0], friend], plan: { matters: { a: ["keep"] } } }),
    "a place, handed over at set ages, half to a charity": () => packet({ state, ...keeps, trust: true, relatives: [...grown, charity], plan: { matters: { a: ["keep"] }, heirs: { first: ["x", "y"], backup: ["c"] }, terms: { proceeds: "half", sell: "all" } } }),
  };

  it.each(STATES.flatMap((at) => Object.entries(LONG).map(([name, make]) => [`${name}, ${at}`, at, make] as const)))("writes the trust that carries on, and every pointer in it lands: %s", (_, at, make) => {
    state = at;
    const p = make()!;
    state = "FL";
    expect(p.stops).toEqual([]);
    const d = find(p, "trust")!;
    const text = words(d);
    expect(text).not.toMatch(/undefined|null|NaN|\.\.|goes divided/);
    for (const b of flat(d.blocks)) if (b.is === "item") expect(b.text).not.toMatch(/  | ,/);
    const titles = [...text.matchAll(/^Article (\d+)\. (.*)$/gm)].map((m) => m[2]);
    const about = (n: string) => titles[Number(n) - 1];
    const marks = new Set(flat(d.blocks).flatMap((b) => (b.is === "item" ? [b.mark] : [])));
    for (const [, m] of text.matchAll(/\b(\d{1,2}\.\d)\b/g)) expect(marks, m).toContain(m);
    for (const [, n] of text.matchAll(/(?:passes|take|share in this trust|goes to the family,) under Article (\d+)/g)) expect(about(n)).toMatch(/^After/);
    for (const [, n] of text.matchAll(/after what Article (\d+) takes/g)) expect(about(n)).toBe("Debts and taxes");
    for (const [, n] of text.matchAll(/protector named in Article (\d+)/g)) expect(about(n)).toBe("Someone who can put it right");
    for (const [, n] of text.matchAll(/set apart under Article (\d+)/g)) expect(about(n)).toMatch(/^Keeping/);
    for (const [, n] of text.matchAll(/each share held under Article (\d+)/g)) expect(about(n)).toBe("Each person's trust");
    for (const [, n] of text.matchAll(/only what Article (\d+) says/g)) expect(about(n)).toBe("When the first of us dies");
    for (const x of d.says!) expect(marks, x.text).toContain(x.mark);
  });

  it("locks a part the way the tax law asks: all the income, nobody else, and nothing the survivor can change", () => {
    const text = trustOf(long());
    expect(text).toMatch(/pays whoever is left all the income of the Locked Part, at least once a year, and may never hold it back/);
    expect(text).toMatch(/While they live, nobody may use any of it for anyone else/);
    expect(text).toMatch(/This doesn't limit either of us over our own part\. It does limit whoever is left over the Locked Part/);
    expect(trustOf(long({ first: "all" }))).not.toContain("Locked Part");
  });

  it("never lets anyone decide their own extra money beyond what the law protects, unless they chose that", () => {
    expect(trustOf(long())).toMatch(/Only an independent trustee may decide this/);
    expect(trustOf(long({ extra: "own" }))).toMatch(/for one thing only: to decide, alone, what their trust pays them for health, education, maintenance and support/);
    expect(trustOf(long({ extra: "alone" }))).toMatch(/as much as they want from their trust, for any reason/);
    // Choosing in a will who is next must never reach themselves, or the whole trust counts as theirs.
    expect(trustOf(long({ end: "choose" }))).toMatch(/can't choose themselves, their estate, the people they owe or the people their estate owes/);
  });

  it("asks who can fix it later, and never takes someone who shares in it or runs it", () => {
    for (const fixer of [null, "x", "d", "o"]) {
      const p = long({}, { facts: { fixer } })!;
      expect(p.asks.find((a) => a.fact === "fixer")?.has).toBe(false);
      expect(trustOf(p)).toContain("Who can fix the trust later");
    }
    expect(long()!.asks.find((a) => a.fact === "fixer")?.has).toBe(true);
    expect(long({ fix: "court" }, { facts: { fixer: null } })!.asks.some((a) => a.fact === "fixer")).toBe(false);
  });

  it("leaves replacing the trustee to a court where that was chosen, even with someone to fix the wording", () => {
    expect(trustOf(long())).toMatch(/The protector may, .*: replace a trustee/);
    expect(trustOf(long({ replace: "court" }))).toMatch(/The protector may, .*: change the wording/);
  });

  it("never suggests leaving out an account the plan moves in", () => {
    const account = { id: "k", name: "Joint pot", provider: "", kind: "brokerage" as const, owner: "joint", balance: 100_000 };
    const about = (terms: EstatePlan["terms"]) => long(terms, { accounts: [account] })!.checks.find((c) => c.about === "Accounts you own together")!.says;
    expect(about({})).toMatch(/^Your plan moves your Joint pot into the trust\. Moving/);
    expect(about({ first: "all" })).toMatch(/^We suggest leaving your Joint pot in both names/);
  });

  it("keeps the locked part from being thinned, reached or spent on anyone but whoever is left", () => {
    const text = trustOf(long());
    // A child whoever is left adopts later doesn't share in the part of the one who died.
    expect(text).toMatch(/For the Locked Part, .*it means only the children of the one whose part it was/);
    expect(text).toMatch(/the Locked Part\. .*subject to a spendthrift trust/);
    expect(text).toMatch(/the other's part may be used only to pay whoever is left what they need for health, maintenance and support/);
    expect(trustOf(long({ first: "all" }))).toMatch(/whoever is left may use the other's part for care, bills and the funeral/);
  });

  it("counts every limit from the first death, and gives the whole paper one limit", () => {
    const limits = (p: ReturnType<typeof packet>) => new Set([...trustOf(p).matchAll(/([\d,]+ years after (?:the first of us dies|I die))/g)].map((m) => m[1]));
    expect(limits(LONG["a place"]())).toEqual(new Set(["1,000 years after the first of us dies"]));
    expect(limits(LONG["a place, handed over at set ages, half to a charity"]())).toEqual(new Set(["90 years after the first of us dies"]));
    expect(limits(long({}, { one: true }))).toEqual(new Set(["1,000 years after I die"]));
  });

  it("never makes a payment something they can demand, or a benefit's rules optional", () => {
    const text = trustOf(long({ pay: "none" }));
    expect(text).not.toMatch(/pays when they ask/);
    expect(text).toMatch(/may, but never has to, pay for things that add to the benefit and don't replace it, whether or not they can manage money/);
    expect(trustOf(long({ end: "choose" }))).toMatch(/doesn't undo what they said under \d\.5 in a will they signed while they could/);
  });

  it("sends what someone leaves to the nearest branch, and a benefit's rules win, whichever trust it is", () => {
    for (const p of [long(), long({ child: "others" }), long({ end: "choose" }), long({ end: "stop" }), packet({ trust: true })]) {
      expect(trustOf(p)).toMatch(/of their nearest ancestor who was our descendant.*with the descendants then living of anyone who outlived the last of us taking that person's place/);
      expect(trustOf(p)).toMatch(/will soon need such a benefit, .*whether or not they can manage money/);
      expect(trustOf(p)).not.toMatch(/If not, the trustee pays/);
    }
  });

  it("holds what a sold place brings as it holds everything else", () => {
    expect(trustOf(LONG["a place"]())).toMatch(/goes to the family, in the shares Article 4 gave them when the last of us died.*Each share is held under Article 6/);
    expect(trustOf(long({ end: "stop" }, { ...keeps, plan: { matters: { a: ["keep"] } } }))).toMatch(/held or handed over under Article 6, as it would be if it came from the trust of the person whose place they took/);
    expect(trustOf(LONG["a place"]())).toMatch(/If we owned "Lake cabin" together, or the one who died owned it/);
  });

  it("says who replaces the locked part's trustee once, with or without a protector", () => {
    expect(trustOf(long())).toMatch(/While they can't manage, only the protector may/);
    for (const p of [long({ fix: "court" }), long({ replace: "court" }), packet({ trust: true })]) expect(trustOf(p)).toMatch(/While they can't manage, only a court may/);
  });

  it("stops where a place's money would go to a charity nobody named", () => {
    const p = long({ proceeds: "charity" }, { ...keeps, plan: { matters: { a: ["keep"] } } })!;
    expect(find(p, "trust")).toBeUndefined();
    expect(p.stops[0].at).toBe("terms/proceeds");
  });

  it("tells the bank who can direct the trustee later, only where someone can", () => {
    expect(words(find(long(), "certificate"))).toMatch(/No power of direction is in force.*as protector and to each person/);
    expect(words(find(packet({ trust: true }), "certificate"))).toContain("The trust contains no powers of direction.");
  });

  it("asks a bank for the words the law needs on an account in both names", () => {
    const account = { id: "k", name: "", provider: "", kind: "brokerage" as const, owner: "joint", balance: 100_000 };
    const h = (kind: "brokerage" | "cash") => { const p = packet({ trust: true, plan: { terms }, accounts: [{ ...account, kind }] }); return words(find(p, "fill")); };
    expect(h("brokerage")).toMatch(/tenants by the entirety, TOD the trustees then serving/);
    expect(h("cash")).toMatch(/right of survivorship, payable on death to the trustees then serving/);
  });
});

describe("every state's papers", () => {
  const grown = [kid("x", "Sky", 1998), kid("y", "Kit", 1995)];
  const all = (state: string) => [packet({ state }), packet({ state, trust: true }), packet({ state, one: true, relatives: grown }), packet({ state, plan: { design: "long" } })].flatMap((p) => p!.drafts);
  /** What another state's papers would give away: its name, or how its laws are cited. */
  const others = (state: string) => Object.values(STATE_LAWS).filter((l) => l.code !== state).flatMap((l) => [l.name, l.cite["trust.create"][0].split(" §")[0]]);

  it.each(STATES)("name no other state, and cite no other state's law: %s", (state) => {
    for (const d of all(state)) {
      for (const o of others(state)) expect(words(d), d.name).not.toContain(o);
      for (const x of [...d.signing.flatMap((g) => [g.says, ...g.law]), ...flat(d.blocks).flatMap((b) => ("law" in b ? (b.law ?? []) : []))]) for (const o of others(state)) expect(x, d.name).not.toContain(o);
    }
  });

  it.each(STATES)("rest on law somebody has read and saved, and say so where there is none: %s", (state) => {
    const law = STATE_LAWS[state];
    const none = POINTS.filter((x) => law.cite[x].length === 0);
    // A point left empty is a claim that the state has no such law, so each one is listed, on purpose, in docs/adding-a-state.md.
    const listed = readFileSync(new URL("../../../docs/adding-a-state.md", import.meta.url), "utf8").split(`## ${law.name}`)[1]?.split("\n## ")[0] ?? "";
    expect(none.filter((x) => !listed.includes(`\`${x}\``))).toEqual([]);
    expect(law.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each(STATES)("say how each one is signed so it counts: %s", (state) => {
    for (const d of all(state)) expect(d.signing.length, d.name).toBeGreaterThan(0);
    const need = (id: string) => all(state).find((d) => d.id.startsWith(id))!.signing.map((g) => g.says).join(" ");
    expect(need("will")).toMatch(/[Tt]wo adults watch you sign/);
    expect(need("power")).toMatch(/notary/);
  });
});

describe("North Carolina's papers", () => {
  const p = (more: Parameters<typeof packet>[0] = {}) => packet({ state: "NC", ...more });
  const saved = (section: string) => readFileSync(new URL(`../law/nc-${section}.txt`, import.meta.url), "utf8").replace(/\s+/g, " ");
  const plain = (text: string) => text.replace(/\(Initial\)/g, " ").replace(/_+/g, " ").replace(/\s+/g, " ").trim();

  it("print the state's own forms word for word", () => {
    for (const [id, section] of [["power", "32C-3-301"], ["health", "32A-25.1"], ["living", "90-321"]] as const) {
      const form = plain(saved(section));
      const lines = flat(find(p(), id)!.blocks).flatMap((b) => ((b.is === "text" || b.is === "initial" || b.is === "item") && b.law === undefined ? [plain(b.text)] : []));
      const official = lines.filter((l) => l.length > 25 && !/Example|full legal name|address\]\]|Official seal|These are part of/.test(l));
      expect(official.length).toBeGreaterThan(20);
      for (const l of official) expect(form, l.slice(0, 60)).toContain(l);
    }
  });

  it("hand a young person's money over at 21, and never promise longer", () => {
    const will = words(find(p(), "will"));
    expect(will).toMatch(/ends when they reach 21/);
    expect(will).not.toMatch(/\b25\b/);
    expect(words(find(p({ trust: true }), "trust"))).toMatch(/Transfers to Minors Act, until they are 21\./);
  });

  it("don't promise that a list of belongings has to be followed", () => expect(words(find(p(), "will"))).toMatch(/North Carolina law doesn't make them/));

  it("name who raises the children in the wills, and nowhere else", () => {
    expect(find(p(), "guardian")).toBeUndefined();
    expect(words(find(p(), "will"))).toMatch(/I ask the court to appoint .* as guardian of the person/);
    expect(p()!.stops).toEqual([]);
  });

  it("tell the trustee they must pay whoever is left, or it doesn't count toward their claim", () => {
    const text = words(find(p({ trust: true }), "trust"));
    expect(text).toMatch(/must pay whoever is left all the income/);
    expect(text).toMatch(/must also pay them, or pay for them, out of the rest of it, what the trustee decides they need for health, maintenance and support/);
  });

  it("write a will for a home in one name, which Florida's can't", () => {
    const home = [{ id: "h", name: "Home", kind: "home" as const, owner: "a", state: "NC", value: 400_000, basis: 0, loan: null }];
    expect(p({ assets: home })!.stops).toEqual([]);
    expect(packet({ assets: home })!.stops.length).toBeGreaterThan(0);
  });
});

describe("wills for families the usual words don't fit", () => {
  const ellis = { ...kid("e", "Ellis", 1990), childOf: "a" };
  const both = [kid("x", "Sky", 2011), kid("y", "Kit", 2005)].map((r) => ({ ...r, childOf: "both" }));
  const before = { relatives: [...both, ellis], plan: { blended: true } };
  const early = (n: number | null, more: Parameters<typeof packet>[0] = {}) => packet({ ...before, facts: { early: n }, ...more });
  const clauses = (d: Draft | undefined) => flat(d?.blocks ?? []).flatMap((b) => (b.is === "item" ? [`${b.mark} ${b.text}`] : [])).join("\n");
  const will = (p: ReturnType<typeof packet>, id: string) => clauses(find(p, `will-${id}`));
  const helped = { ...kid("y", "Kit", 1995), benefits: true };

  describe.each(STATES)("in %s", (state) => {
    it("leaves a partner everything, and never calls them a husband or wife", () => {
      const p = packet({ state, married: false })!;
      expect(p.stops.filter((x) => x.papers.includes("will"))).toEqual([]);
      const text = will(p, "a");
      expect(text).toMatch(/I am not married\. "My partner" in this will means/);
      expect(text).toMatch(/to my partner, if my partner survives me/);
      expect(text.replace(/If we have married each other, this counts instead: .*/, "")).not.toMatch(/our marriage/);
      expect(text).not.toMatch(/my spouse|My spouse|without a spouse/);
      expect(text).toMatch(/no longer together as a couple, this will is read as if my partner had died before me/);
    });

    it("asks two people who aren't married whether either is married to someone else, and stops if so", () => {
      expect(packet({ state, married: false, facts: { single: null } })!.stops.map((x) => x.at)).toContain("papers/single");
      expect(find(packet({ state, married: false, facts: { single: false } }), "will")).toBeUndefined();
    });

    it("asks whose child each one is, then what they get first, before it writes", () => {
      expect(packet({ state, ...before, relatives: [...both, kid("e", "Ellis", 1990)] })!.stops.map((x) => x.at)).toContain("papers/blended");
      expect(early(null, { state })!.stops.map((x) => x.at)).toEqual(["papers/early"]);
      expect(find(early(0, { state }), "will")).toBeDefined();
    });

    it("names each one's own children, and leaves the other's out if the couple parts", () => {
      const p = early(0, { state });
      expect(will(p, "a")).toMatch(/^1\.2 My children are .*Ellis/m);
      expect(will(p, "b")).not.toMatch(/^1\.2 My children are .*Ellis/m);
      expect(will(p, "b")).toMatch(/Ellis.* is a child of my spouse and not of mine/);
      expect(will(p, "b")).toMatch(/My spouse's own child, unless I have adopted them, and that child's descendants are read then as having died before me too/);
      expect(will(p, "a")).not.toMatch(/own child, unless/);
    });

    it("gives only one's own children from before a share while the other is living", () => {
      const p = early(25, { state });
      expect(will(p, "a")).toMatch(/If my spouse survives me, I give a quarter of everything else .* to \[\[Ellis's full legal name\]\], and what is left of it to my spouse/);
      expect(will(p, "b")).not.toMatch(/a quarter of/);
      expect(will(early(0, { state }), "a")).not.toMatch(/a quarter of|I give half of/);
    });

    it("never puts a share in the hands of someone on benefits, or of a custodian for them", () => {
      const text = will(packet({ state, relatives: [kid("x", "Sky", 2011), helped] }), "a");
      expect(text).toMatch(/to \[\[Kit's full legal name\]\], or to anyone else but my spouse who is due something .* isn't handed to them, to a custodian or to a guardian/);
      expect(text).toMatch(/This Article comes before every other Article/);
      expect(text).toMatch(/no state is to be paid back from it/);
      expect(will(packet({ state }), "a")).not.toMatch(/Supplemental Security Income/);
    });

    it("points to articles and paragraphs that are there", () => {
      for (const p of [early(50, { state, relatives: [...both, { ...ellis, benefits: true }] }), packet({ state, married: false, relatives: [...both, helped] }), packet({ state, one: true, relatives: [helped] }), early(25, { state, married: false })]) for (const id of ["will-a", "will-b"]) {
        const d = find(p, id);
        if (!d) { expect(id === "will-b" && find(p, "will-a") !== undefined).toBe(true); continue; }
        const titles = flat(d.blocks).flatMap((b) => (b.is === "heading" && /^Article \d/.test(b.text) ? [b.text] : []));
        const marks = new Set(flat(d.blocks).flatMap((b) => (b.is === "item" ? [b.mark] : [])));
        const text = clauses(d);
        for (const [, n] of text.matchAll(/Article (\d+)/g)) expect(titles.length).toBeGreaterThanOrEqual(Number(n));
        for (const [, m] of text.matchAll(/(?:in|under) (\d+\.\d+)/g)) expect(marks.has(m)).toBe(true);
        const young = /handed over as Article (\d+) says/.exec(text)?.[1];
        if (young) expect(titles[Number(young) - 1]).toMatch(/young people/);
      }
    });

    it("writes the trust for children from before only where a part locks, and wills instead where none does", () => {
      const locked = packet({ state, ...before, plan: { blended: true, design: "long" } })!;
      expect(find(locked, "trust")).toBeDefined();
      expect(words(find(locked, "trust"))).toMatch(/a child of the other who isn't also theirs is left out/);
      const open = packet({ state, ...before, plan: { blended: true, design: "stage", terms: { first: "all" } }, facts: { early: 25 } })!;
      expect(find(open, "trust")).toBeUndefined();
      expect(find(open, "will")).toBeDefined();
      expect(open.stops.map((x) => x.chose?.at)).toContain("terms/first");
    });
  });

  describe.each(STATES)("the reviewer's cases, in %s", (state) => {
    const notes = (p: ReturnType<typeof packet>) => p!.checks.map((c) => `${c.about}: ${c.says}`).join("\n");
    const ill = { ...ellis, benefits: true };

    it("keeps a grandchild's share in a trust when their parent has died and they get benefits", () => {
      const p = packet({ state, relatives: [kid("y", "Kit", 1995), { ...kid("r", "Rae", 2014), relation: "grandchild", parent: "y", benefits: true }] });
      expect(will(p, "a")).toMatch(/Rae's full legal name\]\], or to anyone else but my spouse/);
      expect(notes(p)).toMatch(/Rae gets something only if their parent dies first/);
    });

    it("never says to name someone on benefits on a policy, nor that they get it at once", () => {
      const text = notes(early(25, { state, relatives: [...both, ill] }));
      expect(text).toMatch(/should pay Ellis's trust, never Ellis directly/);
      expect(text).toMatch(/into a trust for Ellis's life/);
      expect(text).not.toMatch(/Ellis is too old for a custodian/);
    });

    it("says in dollars what a share of a will that reaches nothing comes to", () => {
      expect(notes(early(25, { state }))).toMatch(/If Alex dies first, the will gives Ellis nothing today: It leaves Ellis a quarter, but nothing Alex owns goes by it/);
      const accounts = [{ id: "m", name: "", provider: "", kind: "brokerage" as const, owner: "a", balance: 80_000 }];
      expect(notes(early(25, { state, accounts }))).toMatch(/The will leaves Ellis a quarter: about \$20,000 of the \$80,000 that goes by it today/);
    });

    it("ends a partner's jobs when they part, and treats them as a husband or wife would be if they marry", () => {
      const p = packet({ state, married: false });
      expect(words(find(p, "power-a"))).toMatch(/no longer together, .*and my successor agent acts/);
      expect(words(find(p, "release-a"))).toMatch(/no longer together, this permission ends/);
      expect(will(p, "a")).toMatch(/If we have married each other, this counts instead: If our marriage has ended/);
      expect(words(find(packet({ state }), "power-a"))).not.toMatch(/no longer together/);
    });

    it("never hands a benefits trust over, joins it to one a state can claim, or lets it be closed as small", () => {
      const text = will(packet({ state, relatives: [helped] }), "a");
      expect(text).toMatch(/It is never handed to them/);
      expect(text).toMatch(/no state has to be paid back from it, and its terms/);
      expect(text).toMatch(/because it is small, under section .*General Statutes|because it is small, under section .*Florida Statutes/);
    });

    it("warns when whoever runs the trust gets what is left, and doesn't ask someone to run their own", () => {
      const own = (first: string) => packet({ state, relatives: [kid("x", "Sky", 1994), helped], plan: { roles: { first, next: "o" } } });
      expect(notes(own("x"))).toMatch(/Sky would decide what is spent for Kit, and could get what is left/);
      expect(notes(own("y"))).toMatch(/Ask Morgan first/);
    });

    it("doesn't count an adopted stepchild twice", () => {
      expect(will(early(0, { state }), "b")).toMatch(/unless I legally adopt them. Either way, that child takes only what this will gives by name/);
      expect(clauses(find(packet({ state, ...before, plan: { blended: true, design: "long" } }), "trust"))).toMatch(/This paragraph isn't for a child named in 1\.4\./);
    });

    it("says a trust gives children from before nothing at the first death", () => {
      expect(notes(packet({ state, ...before, plan: { blended: true, design: "long", facts: { ...emptyDraftFacts(), early: 25 } }, facts: { early: 25 } }))).toMatch(/They get nothing until you have both died.*You said a quarter at the first death/);
    });
  });

  it("warns first that Florida can hand part of the home to someone on benefits", () => {
    const p = packet({ relatives: [kid("x", "Sky", 2011), helped] })!;
    expect(p.checks.find((c) => c.on === "settle" && c.about === "The home, and Kit's benefits")?.says).toMatch(/straight to Kit, whatever a will or a trust says/);
    expect(packet({ relatives: [helped] })!.checks.some((c) => c.about === "The home, and Kit's benefits")).toBe(false);
  });

  it("has only the two parents of every child sign who raises them", () => {
    expect(find(early(0), "guardian")).toBeDefined();
    const young = early(0, { relatives: [...both, { ...ellis, birthYear: 2012 }] })!;
    expect(find(young, "guardian")).toBeUndefined();
    expect(will(young, "b")).not.toMatch(/separate declaration/);
  });

  it("says which of them could get none of the home in Florida", () => {
    const about = (p: ReturnType<typeof packet>) => p!.checks.map((c) => c.about);
    expect(about(early(0))).toContain("Ellis could get none of the home");
    expect(about(early(0, { relatives: [{ ...kid("x", "Sky", 2011), childOf: "a" }, { ...kid("y", "Kit", 1995), childOf: "both" }] }))).not.toContain("Sky could get none of the home");
  });

  it("stops where Florida won't let a half of the home be left", () => {
    const half = { married: false, facts: { survivorDeed: false } };
    expect(find(packet(half), "will")).toBeUndefined();
    expect(find(packet({ ...half, relatives: [kid("y", "Kit", 1995)] }), "will")).toBeDefined();
    expect(find(packet({ ...half, state: "NC" }), "will")).toBeDefined();
  });
});
