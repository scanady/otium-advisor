import { setSavings, switchDetail } from "@kumiren/engine/accounts";
import { removeAsset } from "@kumiren/engine/assets";
import { isoDay } from "@kumiren/engine/days";
import { csvNumber, csvRate } from "@kumiren/engine/format";
import {
  ACCOUNT_KINDS,
  ASSET_KIND_ORDER,
  ASSET_KINDS,
  assetLabel,
  INCOME_SOURCES,
  LUMP_SUM_SOURCES,
  MAX_FIGURE,
  newAsset,
  newId,
  type Account,
  type AccountKind,
  type FigureSource,
  type Asset,
  type AssetKind,
  type IncomeSource,
  type IncomeStream,
  type Person,
  type PersonIndex,
  type Plan,
  type Until,
  type When,
} from "@kumiren/engine/plan";

/*
 * One spreadsheet for what you have (accounts, your home and other assets) and what comes in
 * (Social Security, other income). Plain CSV so it opens in Numbers, Excel or LibreOffice;
 * everything stays local.
 */

export const COLUMNS = [
  "What",
  "Owner",
  "Type",
  "Held at",
  "Name (optional)",
  "Balance",
  "You add per month",
  "Employer match per month",
  "Amount per month",
  "Claim age",
  "Starts",
  "Ends",
  "Lump sum",
  "Paid",
  "Loan owed",
  "Loan payment per month",
  "Loan rate",
  "Source",
  "As of",
  "Survivor keeps",
  "Yearly rise",
] as const;

type Row = Record<(typeof COLUMNS)[number], string>;

const blankRow = (): Row => Object.fromEntries(COLUMNS.map((c) => [c, ""])) as Row;

/**
 * How a person is written in the sheet: their name, or "Person 2" when they have none or share it
 * with the other, so reading the sheet back finds the same person.
 */
function personText(i: number, people: Person[]): string {
  const key = norm(people[i]?.name ?? "");
  const clash = people.some((p, j) => j !== i && norm(p.name) === key);
  return key && key !== "joint" && key !== "both" && !clash ? people[i].name.trim() : `Person ${i + 1}`;
}

const ownerText = (owner: Account["owner"] | PersonIndex, people: Person[]): string => (owner === "joint" ? "Joint" : personText(owner, people));

function whenText(w: When | Until, people: Person[]): string {
  switch (w.type) {
    case "freedom":
      return "freedom";
    case "retire":
      return `${personText(w.person, people)} stops working`;
    case "all-retired":
      return "both stopped working";
    case "end":
      return "life";
    case "year":
      return String(w.year);
    case "age":
      return `${personText(w.person, people)} ${w.age}`;
  }
}

/** Every figure in the export has two decimals: money to the cent, rates as 6.50% (6.875% when it takes more). */
const num = csvNumber;

/** Imported money keeps its cents. */
const toCents = (n: number) => Math.round(n * 100) / 100;

/**
 * A yearly amount from a monthly cell. The export rounds monthly figures to the cent, so ×12 can
 * be up to 6 cents off the yearly figure it came from; within that, take the whole dollar.
 */
const yearly = (monthly: number) => {
  const y = monthly * 12;
  return Math.abs(y - Math.round(y)) <= 0.06 ? Math.round(y) : toCents(y);
};

/** "Statement" or "Estimate", and the date, for a figure that has a source. */
function sourceCells(plan: Plan, key: string): Pick<Row, "Source" | "As of"> {
  const s = plan.sources[key];
  return s ? { Source: s.kind === "statement" ? "Statement" : "Estimate", "As of": s.asOf } : { Source: "", "As of": "" };
}

function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** The plan's accounts and income as rows; starter rows when there's nothing yet. */
export function exportRows(plan: Plan): Row[] {
  const rows: Row[] = [];
  const accounts = plan.savings.detail === "accounts" ? plan.savings.accounts : switchDetail(plan.savings, "accounts").accounts;
  for (const a of accounts) {
    rows.push({
      ...blankRow(),
      What: "Account",
      Owner: ownerText(a.owner, plan.people),
      Type: ACCOUNT_KINDS[a.kind].label,
      "Held at": a.provider,
      "Name (optional)": a.name,
      Balance: num(a.balance),
      "You add per month": num(a.monthlyContribution),
      "Employer match per month": num(a.employerMatch),
      ...(plan.savings.detail === "accounts" ? sourceCells(plan, `account:${a.id}`) : {}),
    });
  }
  if (accounts.length === 0) {
    plan.people.forEach((_, i) => rows.push({ ...blankRow(), What: "Account", Owner: ownerText(i as PersonIndex, plan.people), Type: "401(k)", Balance: "0", "You add per month": "0", "Employer match per month": "0" }));
    rows.push({ ...blankRow(), What: "Account", Owner: plan.people.length > 1 ? "Joint" : ownerText(0, plan.people), Type: "Brokerage", Balance: "0", "You add per month": "0", "Employer match per month": "0" });
    rows.push({ ...blankRow(), What: "Account", Owner: plan.people.length > 1 ? "Joint" : ownerText(0, plan.people), Type: "Cash and savings", Balance: "0", "You add per month": "0", "Employer match per month": "0" });
  }
  const ss = plan.income.filter((i): i is Extract<IncomeStream, { kind: "social-security" }> => i.kind === "social-security");
  plan.people.forEach((_, p) => {
    const s = ss.find((x) => x.person === p);
    rows.push({
      ...blankRow(),
      What: "Social Security",
      Owner: ownerText(p as PersonIndex, plan.people),
      "Amount per month": num((s?.amount ?? 0) / 12),
      "Claim age": String(s?.claimAge ?? 67),
      ...(s ? sourceCells(plan, `income:${s.id}`) : {}),
    });
  });
  for (const i of plan.income) {
    if (i.kind !== "other") continue;
    rows.push({
      ...blankRow(),
      What: "Income",
      Owner: i.owner === undefined ? "" : ownerText(i.owner, plan.people),
      "Yearly rise": i.payout === "once" ? "" : i.indexed ? "inflation" : csvRate(i.rise ?? 0),
      "Survivor keeps": i.survivor === undefined ? "" : csvRate(i.survivor),
      Type: INCOME_SOURCES[i.source].label,
      "Name (optional)": i.name,
      ...sourceCells(plan, `income:${i.id}`),
      ...(i.payout === "once"
        ? { "Lump sum": num(i.amount), Starts: whenText(i.start, plan.people) }
        : { "Amount per month": num(i.amount / 12), Starts: whenText(i.start, plan.people), Ends: whenText(i.end, plan.people) }),
    });
  }
  // Assets you own today; one bought later is a goal, and a sale or downsize is a decision, not a figure.
  for (const a of plan.assets.filter((x) => x.purchaseGoal === null)) {
    rows.push({
      ...blankRow(),
      What: "Asset",
      Owner: ownerText(a.owner, plan.people),
      Type: ASSET_KINDS[a.kind].label,
      "Name (optional)": a.name,
      Balance: num(a.value),
      Paid: num(a.basis),
      "Amount per month": a.income ? num(a.income / 12) : "",
      "Loan owed": a.loan ? num(a.loan.balance) : "",
      "Loan payment per month": a.loan ? num(a.loan.monthlyPayment) : "",
      "Loan rate": a.loan ? csvRate(a.loan.rate) : "",
      ...sourceCells(plan, `asset:${a.id}`),
    });
  }
  return rows;
}

export function toCsv(rows: Row[]): string {
  const lines = [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(","))];
  return `${lines.join("\r\n")}\r\n`;
}

/**
 * Parses CSV, or tab-separated rows pasted from a spreadsheet. Handles quoted cells. Blank rows
 * are kept, so a row's position is the row number the spreadsheet shows.
 */
export function parseTable(text: string): string[][] {
  const delim = (text.split(/\r\n|\n|\r/).find((line) => line.trim() !== "") ?? "").includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Letters and digits in any script, lower-cased: names in any alphabet match, spacing and punctuation don't. */
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Every way people write account types, mapped to ours. */
const KIND_ALIASES: Record<string, AccountKind> = {
  ...Object.fromEntries((Object.keys(ACCOUNT_KINDS) as AccountKind[]).map((k) => [norm(ACCOUNT_KINDS[k].label), k])),
  "401k": "401k",
  "403b": "403b",
  "457": "457b",
  "457b": "457b",
  ira: "traditional-ira",
  traditionalira: "traditional-ira",
  rolloverira: "traditional-ira",
  sepira: "sep-ira",
  simpleira: "sep-ira",
  sep: "sep-ira",
  roth: "roth-ira",
  rothira: "roth-ira",
  roth401k: "roth-401k",
  hsa: "hsa",
  brokerage: "brokerage",
  taxable: "brokerage",
  investment: "brokerage",
  cash: "cash",
  savings: "cash",
  checking: "cash",
  moneymarket: "cash",
  cd: "cash",
  retirement: "retirement-other",
};

const SOURCE_ALIASES: Record<string, IncomeSource> = {
  ...Object.fromEntries((Object.keys(INCOME_SOURCES) as IncomeSource[]).map((k) => [norm(INCOME_SOURCES[k].label), k])),
  pension: "pension",
  work: "work",
  parttime: "work",
  consulting: "work",
  annuity: "annuity",
  other: "other",
};

const ASSET_ALIASES: Record<string, AssetKind> = {
  ...Object.fromEntries(ASSET_KIND_ORDER.map((k) => [norm(ASSET_KINDS[k].label), k])),
  home: "home",
  house: "home",
  residence: "home",
  primaryresidence: "home",
  condo: "home",
  property: "property",
  rental: "property",
  rentalproperty: "property",
  secondhome: "property",
  land: "property",
  realestate: "property",
  business: "business",
  company: "business",
  other: "other",
  otherasset: "other",
};

/** An amount typed as 1250, $1,250.50 or 1.25E+06; null when it isn't one, is negative, or is too big to plan with. */
function money(s: string): number | null {
  const t = s.replace(/[$,\s]/g, "");
  if (t === "") return 0;
  if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
  const n = Number(t);
  return n <= MAX_FIGURE ? n : null;
}

function owner(s: string, people: Person[], allowJoint: boolean): Account["owner"] | null {
  const t = norm(s);
  if (allowJoint && (t === "joint" || t === "both")) return "joint";
  if (t === "") return allowJoint ? (people.length > 1 ? "joint" : 0) : null;
  const named = (fits: (name: string) => boolean) => people.flatMap((p, i) => (fits(norm(p.name)) ? [i] : []));
  // A whole name wins over the start of one; two people who fit equally are no answer at all.
  for (const hits of [named((name) => name === t), t.length >= 2 ? named((name) => name.startsWith(t)) : []]) {
    if (hits.length > 0) return hits.length === 1 ? (hits[0] as PersonIndex) : null;
  }
  const m = /^person([12])$/.exec(t);
  return m && Number(m[1]) <= people.length ? ((Number(m[1]) - 1) as PersonIndex) : null;
}

function when(s: string, people: Person[], fallback: When | Until): When | Until | null {
  const t = s.trim().toLowerCase();
  if (t === "") return fallback;
  if (t === "freedom" || t === "at freedom") return { type: "freedom" };
  if (t === "both stopped working" || t === "both retired" || t === "all retired" || t === "both retire") return { type: "all-retired" };
  const r = /^(.+?)\s+(?:stops working|retires?)$/i.exec(s.trim());
  if (r) {
    const who = owner(r[1], people, false);
    if (who !== null && who !== "joint") return { type: "retire", person: who };
  }
  if (t === "life" || t === "for life" || t === "never") return { type: "end" };
  if (/^\d{4}$/.test(t)) return Number(t) >= 1900 && Number(t) <= 2200 ? { type: "year", year: Number(t) } : null;
  const m = /^(.+?)\s+(?:at\s+)?(\d+(?:\.\d+)?)$/.exec(s.trim());
  if (m) {
    const who = owner(m[1], people, false);
    if (who !== null && who !== "joint" && Number(m[2]) <= 120) return { type: "age", person: who, age: Number(m[2]) };
  }
  return null;
}

/** A date typed as 2026-03-31 or 3/31/2026. */
function parseDate(s: string): Date | null {
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(s);
  const [y, m, d] = iso ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : us ? [Number(us[3]) + (us[3].length === 2 ? 2000 : 0), Number(us[1]), Number(us[2])] : [0, 0, 0];
  const date = new Date(y, m - 1, d);
  return y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** Where a row's figures came from: undefined when Source and As of are both blank, a message when unreadable. */
function sourceOf(kindCell: string, dateCell: string, today: Date): FigureSource | undefined | string {
  const k = norm(kindCell);
  if (!k && !dateCell) return undefined;
  const kind = k === "" || k.startsWith("statement") ? "statement" : k.startsWith("estimate") ? "estimate" : null;
  if (!kind) return `Source "${kindCell}" should be Statement or Estimate.`;
  if (!dateCell) return { kind, asOf: isoDay(today) };
  const d = parseDate(dateCell);
  if (!d) return `As of "${dateCell}" should be a date like 2026-03-31 or 3/31/2026.`;
  if (d > today) return `As of ${dateCell} is in the future.`;
  return { kind, asOf: isoDay(d) };
}

export interface ImportPreview {
  accounts: Account[];
  socialSecurity: Extract<IncomeStream, { kind: "social-security" }>[];
  income: Extract<IncomeStream, { kind: "other" }>[];
  /** Assets you own today. */
  assets: Asset[];
  /** Plain-language problems, by spreadsheet row number. */
  problems: { row: number; message: string }[];
  /** Rows read successfully. */
  read: number;
  /** Where the figures came from, by figure key (see figures.ts), for rows that say. */
  sources: Record<string, FigureSource>;
}

/** Reads a filled template (CSV or pasted rows). Rows with problems are skipped, not guessed. */
export function readImport(text: string, plan: Plan, today: Date): ImportPreview {
  // Blank rows are skipped but still counted, so a message names the row the spreadsheet shows.
  const table = parseTable(text.replace(/^\uFEFF/, ""))
    .map((cells, i) => ({ cells, row: i + 1 }))
    .filter((r) => r.cells.some((c) => c.trim() !== ""));
  const out: ImportPreview = { accounts: [], socialSecurity: [], income: [], assets: [], problems: [], read: 0, sources: {} };
  if (!table.length) return out;
  const header = table[0].cells.map(norm);
  const hasHeader = header.includes("what");
  const col = (name: (typeof COLUMNS)[number]) => (hasHeader ? header.indexOf(norm(name)) : COLUMNS.indexOf(name));
  const get = (r: string[], name: (typeof COLUMNS)[number]) => {
    const i = col(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };
  const people = plan.people;
  table.slice(hasHeader ? 1 : 0).forEach(({ cells: r, row: rowNo }) => {
    const what = norm(get(r, "What"));
    const problem = (message: string) => out.problems.push({ row: rowNo, message });
    const src = sourceOf(get(r, "Source"), get(r, "As of"), today);
    if (typeof src === "string") return problem(src);
    const from = (key: string) => {
      if (src) out.sources[key] = src;
    };
    if (what === "account") {
      const kind = KIND_ALIASES[norm(get(r, "Type"))];
      if (!kind) return problem(`Account type "${get(r, "Type")}" isn't one we know. Try 401(k), Roth IRA, Traditional IRA, Brokerage, Cash and savings or HSA.`);
      const who = owner(get(r, "Owner"), people, true);
      if (who === null) return problem(`Owner "${get(r, "Owner")}" doesn't match ${people.map((p) => p.name).join(" or ")}${people.length > 1 ? " or Joint" : ""}.`);
      const balance = money(get(r, "Balance"));
      const add = money(get(r, "You add per month"));
      const match = money(get(r, "Employer match per month"));
      if (balance === null || add === null || match === null) return problem("Balance and monthly amounts need to be numbers, like 125000 or $1,250.");
      const id = newId();
      out.accounts.push({ id, name: get(r, "Name (optional)"), provider: get(r, "Held at"), kind, owner: who, balance, monthlyContribution: add, employerMatch: match });
      from(`account:${id}`);
    } else if (what === "socialsecurity" || what === "ss") {
      const who = owner(get(r, "Owner"), people, false);
      if (who === null || who === "joint") return problem(`Social Security needs one person as owner: ${people.map((p) => p.name).join(" or ")}.`);
      const monthly = money(get(r, "Amount per month"));
      if (monthly === null) return problem("Amount per month needs to be a number, from your Social Security statement.");
      const claim = get(r, "Claim age") === "" ? 67 : Number(get(r, "Claim age"));
      if (!(claim >= 62 && claim <= 70)) return problem("Claim age needs to be between 62 and 70.");
      const id = newId();
      out.socialSecurity.push({ id, kind: "social-security", name: "", person: who, amount: yearly(monthly), claimAge: claim });
      from(`income:${id}`);
    } else if (what === "income") {
      const source = SOURCE_ALIASES[norm(get(r, "Type"))] ?? "other";
      const who = get(r, "Owner") === "" ? undefined : owner(get(r, "Owner"), people, true);
      if (who === null) return problem(`Owner "${get(r, "Owner")}" doesn't match ${people.map((p) => p.name).join(" or ")}${people.length > 1 ? " or Joint" : ""}.`);
      const keeps = get(r, "Survivor keeps") === "" ? undefined : money(get(r, "Survivor keeps").replace("%", ""));
      if (keeps === null || (keeps ?? 0) > 100) return problem("Survivor keeps should be a percentage, like 50%.");
      const riseCell = get(r, "Yearly rise").toLowerCase();
      const rise = riseCell === "" || riseCell === "inflation" ? null : money(riseCell.replace("%", ""));
      if (riseCell !== "" && riseCell !== "inflation" && (rise === null || rise > 20)) return problem("Yearly rise should be inflation, or a percentage like 2%.");
      const rises = { indexed: riseCell === "" ? INCOME_SOURCES[source].indexed : riseCell === "inflation", ...(rise ? { rise: rise / 100 } : {}) };
      const whose = { ...(who === undefined ? {} : { owner: who }), ...(keeps === undefined ? {} : { survivor: keeps / 100 }) };
      if (get(r, "Lump sum") !== "") {
        const lump = money(get(r, "Lump sum"));
        if (lump === null) return problem("Lump sum needs to be a number, like 250000.");
        if (!LUMP_SUM_SOURCES.includes(source)) return problem(`${INCOME_SOURCES[source].label} can't be a lump sum; give an amount per month instead.`);
        const paid = when(get(r, "Starts"), people, INCOME_SOURCES[source].start);
        if (!paid || paid.type === "end") return problem(`Starts "${get(r, "Starts")}" should be freedom, a year like 2032, or a person and age like "${people[0]?.name} 65".`);
        const id = newId();
        out.income.push({ id, kind: "other", name: get(r, "Name (optional)"), source, payout: "once", amount: toCents(lump), indexed: INCOME_SOURCES[source].indexed, start: paid, end: { type: "end" }, ...whose });
        from(`income:${id}`);
        out.read++;
        return;
      }
      const monthly = money(get(r, "Amount per month"));
      if (monthly === null) return problem("Amount per month needs to be a number.");
      const start = when(get(r, "Starts"), people, INCOME_SOURCES[source].start);
      const end = when(get(r, "Ends"), people, INCOME_SOURCES[source].end);
      if (!start || start.type === "end") return problem(`Starts "${get(r, "Starts")}" should be freedom, a year like 2032, or a person and age like "${people[0]?.name} 65".`);
      if (!end) return problem(`Ends "${get(r, "Ends")}" should be life, a year, or a person and age.`);
      const id = newId();
      out.income.push({ id, kind: "other", name: get(r, "Name (optional)"), source, payout: "yearly", amount: yearly(monthly), ...rises, start, end, ...whose });
      from(`income:${id}`);
    } else if (what === "asset") {
      const kind = ASSET_ALIASES[norm(get(r, "Type"))];
      if (!kind) return problem(`Asset type "${get(r, "Type")}" isn't one we know. Try ${ASSET_KIND_ORDER.map((k) => ASSET_KINDS[k].label).join(", ")}.`);
      const who = owner(get(r, "Owner") || "joint", people, true);
      if (who === null) return problem(`Owner "${get(r, "Owner")}" doesn't match ${people.map((p) => p.name).join(" or ")}${people.length > 1 ? " or Joint" : ""}.`);
      const value = money(get(r, "Balance"));
      const basis = get(r, "Paid") === "" ? 0 : money(get(r, "Paid"));
      const income = get(r, "Amount per month") === "" ? 0 : money(get(r, "Amount per month"));
      if (value === null || basis === null || income === null) return problem("Balance (what it's worth), Paid and Amount per month need to be numbers, like 650000.");
      const owed = get(r, "Loan owed") === "" ? 0 : money(get(r, "Loan owed"));
      const payment = get(r, "Loan payment per month") === "" ? 0 : money(get(r, "Loan payment per month"));
      const rateCell = get(r, "Loan rate");
      const rate = rateCell === "" ? 0 : money(rateCell.replace("%", ""));
      if (owed === null || payment === null || rate === null || rate > 100) return problem("Loan owed, payment and rate need to be numbers, like 240000, 2150 and 3.25%.");
      if (owed > 0 && payment <= 0) return problem("A loan needs its monthly payment.");
      const asset: Asset = {
        ...newAsset(kind),
        name: get(r, "Name (optional)"),
        owner: who,
        value: toCents(value),
        basis: toCents(basis),
        income: yearly(income),
        loan: owed > 0 ? { balance: toCents(owed), monthlyPayment: toCents(payment), rate: rateCell.includes("%") || rate >= 1 ? rate / 100 : rate } : null,
      };
      out.assets.push(asset);
      from(`asset:${asset.id}`);
    } else {
      return problem(`"What" should be Account, Social Security, Income or Asset, not "${get(r, "What")}".`);
    }
    out.read++;
  });
  return out;
}

/**
 * Applies an import. Only sections that appear in the file change, so a file with just
 * accounts never wipes your Social Security. "replace": the file's accounts, other income and
 * assets take the place of what's there (a downloaded file round-trips). "add": they're added.
 * Social Security always replaces that person's entry. An asset matching one you have (same
 * kind and name) keeps its plans, such as a sale or downsize; assets bought later stay as they are.
 */
export function applyImport(plan: Plan, p: ImportPreview, mode: "replace" | "add"): Plan {
  let next: Plan = { ...plan, sources: { ...plan.sources, ...p.sources } };
  if (p.accounts.length) {
    next = setSavings(next, (s) => {
      const base = switchDetail(s, "accounts");
      return { ...base, detail: "accounts", accounts: mode === "replace" ? p.accounts : [...base.accounts, ...p.accounts] };
    });
  }
  const ssPeople = new Set(p.socialSecurity.map((s) => s.person));
  const otherIncome = next.income.filter((i) => i.kind === "other");
  const keptSs = next.income.filter((i) => i.kind === "social-security" && !ssPeople.has(i.person));
  const income = p.income.length ? (mode === "replace" ? p.income : [...otherIncome, ...p.income]) : otherIncome;
  next = { ...next, income: [...keptSs, ...p.socialSecurity, ...income] };
  if (!p.assets.length) return next;
  const key = (a: Asset) => `${a.kind}:${assetLabel(a, next).toLowerCase()}`;
  const owned = next.assets.filter((a) => a.purchaseGoal === null);
  const matched = new Set<string>();
  const sources = { ...next.sources };
  const incoming = p.assets.map((a) => {
    const same = owned.find((x) => !matched.has(x.id) && key(x) === key(a));
    if (!same) return a;
    matched.add(same.id);
    // The row's source follows the asset it updates.
    const src = sources[`asset:${a.id}`];
    delete sources[`asset:${a.id}`];
    if (src) sources[`asset:${same.id}`] = src;
    return { ...same, owner: a.owner, value: a.value, basis: a.basis, income: a.income, loan: a.loan };
  });
  next = { ...next, sources };
  if (mode === "replace") for (const a of owned) if (!matched.has(a.id)) next = removeAsset(next, a.id);
  const updated = next.assets.map((x) => incoming.find((a) => a.id === x.id) ?? x);
  return { ...next, assets: [...updated, ...incoming.filter((a) => !matched.has(a.id))] };
}
