/*
 * The last answer of a background job, kept in this browser, so opening an unchanged plan shows the figures that took
 * seconds to work out last time at once. One entry per job; it is used only when the plan, the day and the code that
 * works the answer out are all the same, so a cached figure is exactly the one a fresh run would give.
 */

const DB = "kumiren-cache";
const STORE = "jobs";

/** A short fingerprint of text (FNV-1a), enough to tell one plan from another. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + text.length.toString(36);
}

/** What makes an answer reusable: the plan as it is, the day (the model's "today"), and the code that works it out. */
export const cacheKey = (planJson: string, todayMs: number, version: string): string => `${version}|${new Date(todayMs).toDateString()}|${fingerprint(planJson)}`;

const open = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** The kept answer of job `name` if it was made for `key`, else undefined. Never throws: a browser without storage just has no cache. */
export async function readCached<R>(name: string, key: string): Promise<R | undefined> {
  try {
    const db = await open();
    return await new Promise<R | undefined>((resolve) => {
      const get = db.transaction(STORE).objectStore(STORE).get(name);
      get.onsuccess = () => resolve(get.result?.key === key ? (get.result.value as R) : undefined);
      get.onerror = () => resolve(undefined);
    }).finally(() => db.close());
  } catch {
    return undefined;
  }
}

/** Keeps `value` as the answer of job `name` for `key`, replacing the last. */
export async function writeCached(name: string, key: string, value: unknown): Promise<void> {
  try {
    const db = await open();
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ key, value }, name);
    tx.oncomplete = tx.onerror = tx.onabort = () => db.close();
  } catch {
    // Nothing kept; the next open works it out again.
  }
}
