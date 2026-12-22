import { constants } from "node:fs";
import { copyFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { joinPlan, splitPlan, type Raw } from "@kumiren/engine/household";
import { writeAtomically } from "./planStore";

async function readIfThere(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

const written = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

function parsed(text: string, file: string): Raw {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) return value as Raw;
  } catch {
    // Said below, like anything else that isn't an object.
  }
  throw new Error(`${path.basename(file)} can't be read, so your plan wasn't opened or changed. Put one of the copies in the backups folder in its place, named plan.json.`);
}

/**
 * The plan on disk, always read and written whole, kept as two files: the household's facts (`household.json`), which
 * other apps can use, and the freedom plan that rests on them (`freedom.json`).
 *
 * A `plan.json` beside them is a whole plan and wins over both. It is there when the plan was saved before the two
 * files were, when someone put a copy back, and for the moment a save takes: the save writes the whole plan there
 * first and removes it last, so one cut short leaves a whole plan, never half of each.
 */
export class PlanFiles {
  /** The whole plan's file; the others are beside it. */
  readonly plan: string;
  readonly household: string;
  readonly freedom: string;
  private readonly before: string;
  private last: Promise<unknown> = Promise.resolve();

  constructor(file: string) {
    this.plan = path.resolve(file);
    const { dir, name } = path.parse(this.plan);
    // A plan file by another name keeps its own pair, so two plans in one folder stay apart.
    const beside = (what: string) => path.join(dir, name === "plan" ? `${what}.json` : `${name}.${what}.json`);
    this.household = beside("household");
    this.freedom = beside("freedom");
    this.before = beside("plan.before-household");
  }

  /** Runs one job on the files after the ones before it; a failed one must not hold up the next. */
  queued<T>(job: () => Promise<T>): Promise<T> {
    const run = this.last.then(job);
    this.last = run.catch(() => undefined);
    return run;
  }

  /** The whole plan's text, or null when there is none. Call it from a queued job, so a save is never seen half done. */
  async read(): Promise<string | null> {
    const whole = await readIfThere(this.plan);
    if (whole !== null) return whole;
    const [household, freedom] = await Promise.all([readIfThere(this.household), readIfThere(this.freedom)]);
    if (household === null) {
      if (freedom === null) return null;
      throw new Error(`${path.basename(this.household)} is missing, so your plan wasn't opened or changed. Put one of the copies in the backups folder beside it, named plan.json.`);
    }
    return written(joinPlan(parsed(household, this.household), freedom === null ? null : parsed(freedom, this.freedom)));
  }

  /** Saves a whole plan. Kept in one file when the two wouldn't give back exactly the same plan. */
  async save(plan: Raw): Promise<void> {
    const { household, freedom } = splitPlan(plan);
    const whole = isDeepStrictEqual(joinPlan(household, freedom), plan);
    // The plan as it was before there were two files is kept for good: an earlier Kumiren opens it.
    if (whole && (await readIfThere(this.household)) === null) await copyFile(this.plan, this.before, constants.COPYFILE_EXCL).catch(ignore("ENOENT", "EEXIST"));
    await writeAtomically(this.plan, written(plan));
    if (!whole) return;
    await writeAtomically(this.household, written(household));
    await writeAtomically(this.freedom, written(freedom));
    await rm(this.plan);
  }

  /** Puts a copy back as it is: it is the plan until the next save puts it in two. */
  replace(text: string): Promise<void> {
    return writeAtomically(this.plan, text);
  }

  /** The files the plan is in now, or will be. */
  async names(): Promise<string[]> {
    return (await readIfThere(this.plan)) === null ? [this.household, this.freedom] : [this.plan];
  }
}

const ignore = (...codes: string[]) => (err: NodeJS.ErrnoException) => {
  if (!codes.includes(err.code ?? "")) throw err;
};
