import { describe, expect, it } from "vitest";
import { parseHash } from "./routes";

describe("routes", () => {
  it("reads a page and its sections", () => {
    expect(parseHash("#/money/assets")).toEqual({ route: { page: "money", path: ["assets"], section: "assets" }, canonical: null });
    expect(parseHash("#/decide").route).toEqual({ page: "decide", path: [], section: null });
    expect(parseHash("#/decide/freedom-date").route).toEqual({ page: "decide", path: ["freedom-date"], section: "freedom-date" });
    expect(parseHash("#/nowhere").route.page).toBe("overview");
    expect(parseHash("").route.page).toBe("overview");
  });

  it("sends the old addresses to where they live now", () => {
    expect(parseHash("#/whatif").canonical).toBe("#/decide/explore");
    expect(parseHash("#/whatif").route).toEqual({ page: "decide", path: ["explore"], section: "explore" });
    expect(parseHash("#/next").canonical).toBe("#/decide");
    expect(parseHash("#/checkin").canonical).toBe("#/decide");
    expect(parseHash("#/decide/next").canonical).toBe("#/decide");
    expect(parseHash("#/decide/review").canonical).toBe("#/decide");
    expect(parseHash("#/decide/review/checkin").canonical).toBe("#/decide");
    expect(parseHash("#/decide/journal").canonical).toBe("#/decide");
    expect(parseHash("#/decide/session").canonical).toBe("#/decide");
    expect(parseHash("#/decide/session/choose").canonical).toBe("#/decide");
    expect(parseHash("#/decide/session/figures").canonical).toBe("#/decide/figures");
    expect(parseHash("#/decide/choose").canonical).toBe("#/decide");
  });

  it("keeps the figures item where it is: it's on the agenda, not an old step", () => {
    expect(parseHash("#/decide/figures").canonical).toBeNull();
  });

  it("sends the old meeting sheets to the questions", () => {
    expect(parseHash("#/decide/prepare").canonical).toBe("#/decide/questions");
  });

  it("sends a stage or a decision of the old session to its item", () => {
    expect(parseHash("#/decide/session/withdrawals").canonical).toBe("#/decide/withdrawals");
    expect(parseHash("#/decide/session/saving/freedom-date").canonical).toBe("#/decide/freedom-date");
    expect(parseHash("#/decide/session/goals/goal-priority:g-nc").canonical).toBe("#/decide/goal-priority:g-nc");
    expect(parseHash("#/decide/session/withdrawals").route.path).toEqual(["withdrawals"]);
  });

  it("leaves the current addresses alone", () => {
    for (const h of ["#/decide", "#/decide/explore", "#/decide/explore/freedom-date", "#/decide/questions", "#/decide/freedom-date", "#/decide/withdrawals", "#/decide/checkin-since"]) {
      expect(parseHash(h).canonical).toBeNull();
    }
  });
});
