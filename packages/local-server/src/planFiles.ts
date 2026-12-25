import { constants } from "node:fs";
import { copyFile, open, rm, stat } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { joinPlan, splitPlan, type Raw } from "@kumiren/engine/household";
import { normalizePlan } from "@kumiren/engine/plan";
import { readIfThere, writeAtomically } from "./files.ts";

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

/** A save refused because the freedom plan rests on what it would take away. */
export class InUse extends Error {}

const ids = (items: unknown): unknown[] => (Array.isArray(items) ? items.map((x) => (x as Raw).id) : []);

/** The people, and the things owned today, that a freedom plan has something to say about. */
const resting = (freedom: Raw): string[] => [...ids(freedom.people), ...ids((freedom.assets as Raw[] | undefined)?.filter((a) => !("kind" in a)))] as string[];

/** A lock older than this was left by an app that stopped: a job on the files takes well under a second. */
const LOCK_STALE_MS = 10_000;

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
  readonly estate: string;
  private readonly before: string;
  private readonly lock: string;
  private last: Promise<unknown> = Promise.resolve();

  constructor(file: string) {
    this.plan = path.resolve(file);
    const { dir, name } = path.parse(this.plan);
    // A plan file by another name keeps its own pair, so two plans in one folder stay apart.
    const beside = (what: string) => path.join(dir, name === "plan" ? `${what}.json` : `${name}.${what}.json`);
    this.household = beside("household");
    this.freedom = beside("freedom");
    this.estate = beside("estate");
    this.lock = path.join(dir, `.${name}.lock`);
    this.before = beside("plan.before-household");
  }

  /**
   * Runs one job on the files after the ones before it, here and in any other Kumiren app on the same folder; a failed
   * one must not hold up the next.
   */
  queued<T>(job: () => Promise<T>): Promise<T> {
    const run = this.last.then(() => this.locked(job));
    this.last = run.catch(() => undefined);
    return run;
  }

  /** Holds the folder's lock file for the job. An app that stopped while holding it is waited for only LOCK_STALE_MS. */
  private async locked<T>(job: () => Promise<T>): Promise<T> {
    let held = false;
    for (const since = Date.now(); !held; ) {
      try {
        await (await open(this.lock, "wx")).close();
        held = true;
      } catch (err) {
        const { code } = err as NodeJS.ErrnoException;
        // No folder yet, or one that can't be written: nobody else is writing there either, and a save says so itself.
        if (code === "ENOENT" || code === "EACCES" || code === "EROFS") break;
        if (code !== "EEXIST") throw err;
        const age = await stat(this.lock).then((s) => Date.now() - s.mtimeMs, () => 0);
        if (age > LOCK_STALE_MS || Date.now() - since > LOCK_STALE_MS * 2) await rm(this.lock, { force: true });
        else await new Promise((resolve) => setTimeout(resolve, 15));
      }
    }
    try {
      return await job();
    } finally {
      if (held) await rm(this.lock, { force: true });
    }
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

  /** The household's facts and the freedom plan that rests on them, each null when there is none. */
  private async parts(): Promise<{ household: Raw | null; freedom: Raw | null }> {
    const whole = await readIfThere(this.plan);
    // A whole plan may be an old one: brought up to date first, as it would be once the freedom app saved it.
    if (whole !== null) return splitPlan(JSON.parse(JSON.stringify(normalizePlan(parsed(whole, this.plan)))) as Raw);
    const [household, freedom] = await Promise.all([readIfThere(this.household), readIfThere(this.freedom)]);
    return { household: household === null ? null : parsed(household, this.household), freedom: freedom === null ? null : parsed(freedom, this.freedom) };
  }

  /** The household's facts, the freedom plan that rests on them, and which people and things it uses. The made-up sample is nobody's household. */
  async readHousehold(): Promise<{ household: Raw | null; freedom: Raw | null; planned: string[] }> {
    const { household, freedom } = await this.parts();
    if (household === null || household.synthetic === true) return { household: null, freedom: null, planned: [] };
    return { household, freedom, planned: freedom === null ? [] : resting(freedom) };
  }

  readEstate(): Promise<string | null> {
    return readIfThere(this.estate);
  }

  /** Saves the estate and the household's facts it rests on. The freedom plan keeps everything of its own. */
  async saveEstate(household: Raw, estate: Raw): Promise<void> {
    const now = await this.parts();
    // Someone who only looked at the freedom app's made-up sample has no freedom plan to keep.
    const freedom = now.household?.synthetic === true ? null : now.freedom;
    const there = new Set([...ids(household.people), ...ids(household.assets)]);
    if (freedom !== null && resting(freedom).some((id) => !there.has(id))) throw new InUse("Your freedom plan uses someone or something you removed. Remove it in Kumiren Freedom first.");
    await writeAtomically(this.estate, written(estate));
    if (freedom !== null && (await readIfThere(this.plan)) !== null) return this.save(joinPlan(household, freedom));
    await writeAtomically(this.household, written(household));
    if (freedom === null) await Promise.all([this.plan, this.freedom].map((file) => rm(file, { force: true })));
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
