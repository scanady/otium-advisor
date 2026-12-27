import { freedomMonth, monthAtAge, monthOf } from "./engine.ts";
import { isoDay } from "./days.ts";
import type { Household } from "./household.ts";
import { ACCOUNT_KINDS, type Plan } from "./plan.ts";
import { rmdAge } from "./tax.ts";

/*
 * What comes round every year. A round can be done from three months before its day. One that is missed stays late until
 * the next is near, or, where the window has shut (`closes`), moves on at once; either way it says which year was missed.
 */

/** Days before its day that a round can be done, and that anything dated counts as near. */
export const NEAR = 92;

export interface Yearly {
  /** 0–11 */
  month: number;
  /** The month's last day when left out. */
  day?: number;
  /** After its day it can't be done for that year. */
  closes?: boolean;
  /** Days before its day that it opens, when that isn't three months. */
  ahead?: number;
}

const plusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00`);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};

/** The first day something due then can be done. */
export const opensOn = (due: string, ahead = NEAR) => plusDays(due, -ahead);

/** The round to do now or next, counting from the day `starts`, and the last year that went by without it. */
export function roundOf({ month, day, closes, ahead }: Yearly, starts: string, done: string | null, today: string): { due: string; missed: number | null } {
  const due = (year: number) => isoDay(day === undefined ? new Date(year, month + 1, 0, 12) : new Date(year, month, day, 12));
  let year = Number(starts.slice(0, 4));
  while (due(year) < starts || (done !== null && opensOn(due(year), ahead) <= done)) year++;
  let missed: number | null = null;
  while (closes ? due(year) < today : opensOn(due(year + 1), ahead) <= today) missed = year++;
  return { due: due(year), missed };
}

/** Something the calendar asks of the household, whichever app is open. Done is a day kept in the household's file. */
export interface Job {
  id: string;
  title: string;
  why: string;
  how: string[];
  proof: string;
  did: string;
  /** Where the date comes from. */
  source: { label: string; url: string };
  /** A person's id, or "both". */
  who: string;
  due: string;
  yearly: boolean;
  missed: number | null;
  done: string | null;
  /** The first day it can be done. */
  opens: string;
}

const firstDay = (month: number) => isoDay(new Date(Math.floor(month / 12), month % 12, 1, 12));
const MEDICARE_AGE = 65;

/** The jobs that apply to this household. `plan` is their freedom plan, when they have one. */
export function jobsOf(household: Household, plan: Plan | null, today: Date): Job[] {
  const now = isoDay(today);
  const month = monthOf(today.getFullYear(), today.getMonth() + 1);
  const rounds = household.rounds ?? {};
  const people = household.people.filter((p) => p.birthYear > 1900);
  const at = (p: Household["people"][number], age: number) => monthAtAge(p, age);
  const yearly = (id: string, when: Yearly, starts: string) => ({ id, yearly: true, ahead: when.ahead, done: rounds[id] ?? null, ...roundOf(when, starts, rounds[id] ?? null, now) });
  const jobs: (Omit<Job, "opens"> & { ahead?: number })[] = [];

  for (const p of people) {
    const id = `medicare:${p.id}`;
    const turns = at(p, MEDICARE_AGE);
    // Someone past 66 signed up, or not, before this was here to ask.
    if (month > turns + 12) continue;
    jobs.push({
      id, who: p.id, yearly: false, missed: null, done: rounds[id] ?? null, due: isoDay(new Date(Math.floor(turns / 12), turns % 12, 0, 12)),
      title: `Sign ${p.name} up for Medicare`,
      why: `Signing up in the three months before the month ${p.name} turns 65 means no gap. The window shuts three months after that month, and being late can cost more for good.`,
      how: ["Sign up at ssa.gov. Taking Social Security already can make it automatic: check the letter.", "Still covered by a job, yours or your partner's? Ask the employer in writing whether you can wait without a penalty.", "Stop paying into a health savings account before it starts: ask when.", "Then choose a drug plan, and either a Medigap or an Advantage plan."],
      proof: `${p.name}'s Medicare card shows when it starts, or the employer has said in writing that waiting is fine.`, did: "The card has come, or waiting is fine",
      source: { label: "medicare.gov: when to sign up", url: "https://www.medicare.gov/basics/get-started-with-medicare/sign-up/when-can-i-sign-up-for-medicare" },
    });
  }

  const first = people.length ? Math.min(...people.map((p) => at(p, MEDICARE_AGE))) : null;
  if (first !== null)
    jobs.push({
      ...yearly("medicare-review", { month: 11, day: 7, closes: true, ahead: 53 }, firstDay(first)), who: people.length > 1 ? "both" : people[0].id,
      title: "Compare Medicare plans for next year",
      why: "Plans change their prices, drugs and doctors every year. You can switch from October 15 to December 7.",
      how: ["Read the notice of changes your plan sends in the autumn.", "Enter your drugs and doctors at medicare.gov, and compare.", "Switch, or keep what you have."],
      proof: "You've compared them for next year, and chosen.", did: "We've chosen for next year",
      source: { label: "medicare.gov: open enrollment", url: "https://www.medicare.gov/health-drug-plans/open-enrollment" },
    });

  for (const p of people) {
    const owns = household.savings.detail === "accounts" && household.savings.accounts.some((a) => a.owner === p.id && a.balance > 0 && ACCOUNT_KINDS[a.kind].bucket === "pre-tax");
    if (!owns) continue;
    const starts = p.birthYear + rmdAge(p.birthYear);
    jobs.push({
      ...yearly(`rmd:${p.id}`, { month: 11 }, `${starts}-01-01`), who: p.id,
      title: `Take ${p.name}'s required withdrawal`,
      why: `From the year ${p.name} turns ${rmdAge(p.birthYear)}, a set amount has to come out of pre-tax retirement accounts every year. What is missed is taxed at up to 25%.`,
      how: ["Ask each firm for this year's amount. IRAs can be added up and taken from one of them; each 401(k) needs its own.", "Take it by December 31, and choose how much tax to hold back.", `The first one, for ${starts}, can wait until April 1 of the next year, but then two are taxed in that year.`, "If a year was missed, take it now, and ask a tax advisor to file for a smaller penalty."],
      proof: "Statements show the full amount came out this year.", did: "It has come out",
      source: { label: "irs.gov: required withdrawals", url: "https://www.irs.gov/retirement-plans/retirement-plan-and-ira-required-minimum-distributions-faqs" },
    });
  }

  const cover = plan?.baseline.some((b) => b.id === "health-before-medicare" && b.enabled && b.amount > 0);
  if (plan && cover && people.length) {
    const until = firstDay(Math.max(...people.map((p) => at(p, MEDICARE_AGE))));
    const job = yearly("marketplace", { month: 11, day: 15, closes: true, ahead: 44 }, firstDay(freedomMonth(plan)));
    if (job.due < until)
      jobs.push({
        ...job, who: people.length > 1 ? "both" : people[0].id,
        title: "Renew health cover for next year",
        why: "Cover from the marketplace is chosen once a year, from November 1. Its price depends on next year's income.",
        how: ["Check this year's dates first at healthcare.gov or your state's site: they move.", "Work out next year's income from Year by year in Kumiren Freedom, and enter it.", "Compare plans, even to keep the one you have. Choose by mid-December for cover from January 1."],
        proof: "You have a confirmation for cover from January 1.", did: "We have the confirmation",
        source: { label: "healthcare.gov: dates", url: "https://www.healthcare.gov/quick-guide/dates-and-deadlines" },
      });
  }
  return jobs.map(({ ahead, ...x }) => ({ ...x, opens: opensOn(x.due, ahead) }));
}
