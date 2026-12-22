import { describe, expect, it } from "vitest";
import { createDraftStore, isAt, leftBehind } from "./drafts";

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
    raw: m,
  };
};
const where = { place: "Overview", at: "overview", from: "overview" };

describe("drafts", () => {
  it("survive a reload: written after a pause (or at once on flush), read back by a fresh store", () => {
    const storage = memory();
    const a = createDraftStore(storage, () => 1000);
    a.set("plan-it", { saving: 4200 }, where);
    expect(storage.raw.size).toBe(0); // not on every keystroke or slider frame
    a.flush();
    const b = createDraftStore(storage, () => 2000);
    expect(b.get("plan-it")?.value).toEqual({ saving: 4200 });
    expect(b.all().map((d) => d.place)).toEqual(["Overview"]);
  });

  it("are gone for good once kept or thrown away, even before the pause ends", () => {
    const storage = memory();
    const a = createDraftStore(storage, () => 1000);
    a.set("plan-it", 1, where);
    a.flush();
    a.set("plan-it", 2, where);
    a.remove("plan-it");
    a.flush();
    expect(storage.raw.size).toBe(0);
    expect(createDraftStore(storage).all()).toEqual([]);
  });

  it("let go of a draft nobody touched for a month, and of one that can't be read", () => {
    const storage = memory();
    const a = createDraftStore(storage, () => 0);
    a.set("old", 1, where);
    a.flush();
    storage.setItem("kumiren-draft-bad", "{oops");
    const later = createDraftStore(storage, () => 31 * 86_400_000);
    expect(later.all()).toEqual([]);
    expect(storage.raw.size).toBe(0);
  });

  it("are left behind only when the household is somewhere else", () => {
    const store = createDraftStore(null);
    store.set("explore", 1, { place: "Explore", at: "decide/explore", from: "decide/explore/freedom" });
    const [d] = store.all();
    expect(leftBehind([d], "decide/explore/freedom")).toEqual([]);
    expect(leftBehind([d], "decide/explore")).toEqual([]);
    expect(leftBehind([d], "decide")).toHaveLength(1);
    expect(leftBehind([d], "decide/explorer")).toHaveLength(1);
    expect(isAt("overview", "overview")).toBe(true);
  });
});
