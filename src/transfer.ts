import { setSavings, switchDetail } from "./accounts";
import {
  ACCOUNT_KINDS,
  INCOME_SOURCES,
  LUMP_SUM_SOURCES,
  newId,
  type Account,
  type AccountKind,
  type IncomeSource,
  type IncomeStream,
  type Person,
  type PersonIndex,
  type Plan,
  type Until,
  type When,
} from "./plan";

/*
 * One spreadsheet for what you have (accounts) and what comes in (Social Security, other
 * income). Plain CSV so it opens in Numbers, Excel or LibreOffice; everything stays local.
 * Export and import use the same columns, so a downloaded file can be edited and loaded back.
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
] as const;

type Row = Record<(typeof COLUMNS)[number], string>;

const blankRow = (): Row => Object.fromEntries(COLUMNS.map((c) => [c, ""])) as Row;

function ownerText(owner: Account["owner"] | PersonIndex, people: Person[]): string {
  return owner === "joint" ? "Joint" : people[owner]?.name || `Person ${owner + 1}`;
}

function whenText(w: When | Until, people: Person[]): string {
  switch (w.type) {
    case "freedom":
      return "freedom";
    case "retire":
      return `${people[w.person]?.name ?? `Person ${w.person + 1}`} retires`;
    case "all-retired":
      return "both retired";
    case "end":
      return "life";
    case "year":
      return String(w.year);
    case "age":
      return `${people[w.person]?.name ?? `Person ${w.person + 1}`} ${w.age}`;
  }
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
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
    rows.push({ ...blankRow(), What: "Social Security", Owner: ownerText(p as PersonIndex, plan.people), "Amount per month": num((s?.amount ?? 0) / 12), "Claim age": String(s?.claimAge ?? 67) });
  });
  for (const i of plan.income) {
    if (i.kind !== "other") continue;
    rows.push({
      ...blankRow(),
      What: "Income",
      Type: INCOME_SOURCES[i.source].label,
      "Name (optional)": i.name,
      ...(i.payout === "once"
        ? { "Lump sum": num(i.amount), Starts: whenText(i.start, plan.people) }
        : { "Amount per month": num(i.amount / 12), Starts: whenText(i.start, plan.people), Ends: whenText(i.end, plan.people) }),
    });
  }
  return rows;
}

export function toCsv(rows: Row[]): string {
  const lines = [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => csvCell(r[c])).join(","))];
  return `${lines.join("\r\n")}\r\n`;
}

/** Parses CSV, or tab-separated rows pasted from a spreadsheet. Handles quoted cells. */
export function parseTable(text: string): string[][] {
  const delim = text.split("\n")[0].includes("\t") ? "\t" : ",";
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
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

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
  rental: "rental",
  rent: "rental",
  work: "work",
  parttime: "work",
  consulting: "work",
  annuity: "annuity",
  other: "other",
};

function money(s: string): number | null {
  const t = s.replace(/[$,\s]/g, "");
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function owner(s: string, people: Person[], allowJoint: boolean): Account["owner"] | null {
  const t = norm(s);
  if (allowJoint && (t === "joint" || t === "both" || t === "")) return t === "" ? (people.length > 1 ? "joint" : 0) : "joint";
  const i = people.findIndex((p) => norm(p.name) === t || (t.length >= 2 && norm(p.name).startsWith(t)));
  if (i >= 0) return i as PersonIndex;
  const m = /^person([12])$/.exec(t);
  return m ? ((Number(m[1]) - 1) as PersonIndex) : null;
}

function when(s: string, people: Person[], fallback: When | Until): When | Until | null {
  const t = s.trim().toLowerCase();
  if (t === "") return fallback;
  if (t === "freedom" || t === "at freedom") return { type: "freedom" };
  if (t === "both retired" || t === "all retired" || t === "both retire") return { type: "all-retired" };
  const r = /^(.+?)\s+retires?$/i.exec(s.trim());
  if (r) {
    const who = owner(r[1], people, false);
    if (who !== null && who !== "joint") return { type: "retire", person: who };
  }
  if (t === "life" || t === "for life" || t === "never") return { type: "end" };
  if (/^\d{4}$/.test(t)) return { type: "year", year: Number(t) };
  const m = /^(.+?)\s+(?:at\s+)?(\d+(?:\.\d+)?)$/.exec(s.trim());
  if (m) {
    const who = owner(m[1], people, false);
    if (who !== null && who !== "joint") return { type: "age", person: who, age: Number(m[2]) };
  }
  return null;
}

export interface ImportPreview {
  accounts: Account[];
  socialSecurity: Extract<IncomeStream, { kind: "social-security" }>[];
  income: Extract<IncomeStream, { kind: "other" }>[];
  /** Plain-language problems, by spreadsheet row number. */
  problems: { row: number; message: string }[];
  /** Rows read successfully. */
  read: number;
}

/** Reads a filled template (CSV or pasted rows). Rows with problems are skipped, not guessed. */
export function readImport(text: string, plan: Plan): ImportPreview {
  const table = parseTable(text.replace(/^\uFEFF/, ""));
  const out: ImportPreview = { accounts: [], socialSecurity: [], income: [], problems: [], read: 0 };
  if (!table.length) return out;
  const header = table[0].map(norm);
  const hasHeader = header.includes("what");
  const col = (name: (typeof COLUMNS)[number]) => (hasHeader ? header.indexOf(norm(name)) : COLUMNS.indexOf(name));
  const get = (r: string[], name: (typeof COLUMNS)[number]) => {
    const i = col(name);
    return i >= 0 ? (r[i] ?? "").trim() : "";
  };
  const people = plan.people;
  table.slice(hasHeader ? 1 : 0).forEach((r, k) => {
    const rowNo = k + (hasHeader ? 2 : 1);
    const what = norm(get(r, "What"));
    const problem = (message: string) => out.problems.push({ row: rowNo, message });
    if (what === "account") {
      const kind = KIND_ALIASES[norm(get(r, "Type"))];
      if (!kind) return problem(`Account type "${get(r, "Type")}" isn't one we know. Try 401(k), Roth IRA, Traditional IRA, Brokerage, Cash and savings or HSA.`);
      const who = owner(get(r, "Owner"), people, true);
      if (who === null) return problem(`Owner "${get(r, "Owner")}" doesn't match ${people.map((p) => p.name).join(" or ")}${people.length > 1 ? " or Joint" : ""}.`);
      const balance = money(get(r, "Balance"));
      const add = money(get(r, "You add per month"));
      const match = money(get(r, "Employer match per month"));
      if (balance === null || add === null || match === null) return problem("Balance and monthly amounts need to be numbers, like 125000 or $1,250.");
      out.accounts.push({ id: newId(), name: get(r, "Name (optional)"), provider: get(r, "Held at"), kind, owner: who, balance, monthlyContribution: add, employerMatch: match });
    } else if (what === "socialsecurity" || what === "ss") {
      const who = owner(get(r, "Owner"), people, false);
      if (who === null || who === "joint") return problem(`Social Security needs one person as owner: ${people.map((p) => p.name).join(" or ")}.`);
      const monthly = money(get(r, "Amount per month"));
      if (monthly === null) return problem("Amount per month needs to be a number, from your Social Security statement.");
      const claim = get(r, "Claim age") === "" ? 67 : Number(get(r, "Claim age"));
      if (!(claim >= 62 && claim <= 70)) return problem("Claim age needs to be between 62 and 70.");
      out.socialSecurity.push({ id: newId(), kind: "social-security", name: "", person: who, amount: Math.round(monthly * 12), claimAge: claim });
    } else if (what === "income") {
      const source = SOURCE_ALIASES[norm(get(r, "Type"))] ?? "other";
      if (get(r, "Lump sum") !== "") {
        const lump = money(get(r, "Lump sum"));
        if (lump === null) return problem("Lump sum needs to be a number, like 250000.");
        if (!LUMP_SUM_SOURCES.includes(source)) return problem(`${INCOME_SOURCES[source].label} can't be a lump sum; give an amount per month instead.`);
        const paid = when(get(r, "Starts"), people, INCOME_SOURCES[source].start);
        if (!paid || paid.type === "end") return problem(`Starts "${get(r, "Starts")}" should be freedom, a year like 2032, or a person and age like "${people[0]?.name} 65".`);
        out.income.push({ id: newId(), kind: "other", name: get(r, "Name (optional)"), source, payout: "once", amount: Math.round(lump), start: paid, end: { type: "end" } });
        out.read++;
        return;
      }
      const monthly = money(get(r, "Amount per month"));
      if (monthly === null) return problem("Amount per month needs to be a number.");
      const start = when(get(r, "Starts"), people, INCOME_SOURCES[source].start);
      const end = when(get(r, "Ends"), people, INCOME_SOURCES[source].end);
      if (!start || start.type === "end") return problem(`Starts "${get(r, "Starts")}" should be freedom, a year like 2032, or a person and age like "${people[0]?.name} 65".`);
      if (!end) return problem(`Ends "${get(r, "Ends")}" should be life, a year, or a person and age.`);
      out.income.push({ id: newId(), kind: "other", name: get(r, "Name (optional)"), source, payout: "yearly", amount: Math.round(monthly * 12), start, end });
    } else {
      return problem(`"What" should be Account, Social Security or Income, not "${get(r, "What")}".`);
    }
    out.read++;
  });
  return out;
}

/**
 * Applies an import. Only sections that appear in the file change, so a file with just
 * accounts never wipes your Social Security. "replace": the file's accounts and other income
 * take the place of what's there (a downloaded file round-trips). "add": they're added.
 * Social Security always replaces that person's entry.
 */
export function applyImport(plan: Plan, p: ImportPreview, mode: "replace" | "add"): Plan {
  let next = plan;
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
  return { ...next, income: [...keptSs, ...p.socialSecurity, ...income] };
}
