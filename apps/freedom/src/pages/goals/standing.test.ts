import { describe, expect, it } from "vitest";
import { countWords } from "../../components/Standing";
import { headline } from "../GoalsPage";
import type { Standing } from "@kumiren/engine/scoreboard";

describe("the count of where goals stand", () => {
  const of = (...s: Standing["status"][]) => countWords(new Map(s.map((status, i) => [String(i), { status }])));
  it("names only the states there are", () => {
    expect(of("track", "track")).toBe("2 on track");
    expect(of("short", "risk", "track")).toBe("1 on track, 1 at risk and 1 not fully funded");
  });
});

describe("the headline on Goals", () => {
  const kinds = (need: number, want: number) => [{ priority: "need" as const, funded: need, of: 2 }, { priority: "want" as const, funded: want, of: 2 }];
  const risk = (why: "market" | "saving"): Standing => ({ status: "risk", why });
  it("never reassures over goals at risk", () => {
    expect(headline(kinds(2, 2), { needs: { status: "track" }, risks: [] })).toBe("Your plan funds everything here.");
    expect(headline(kinds(2, 2), { needs: { status: "track" }, risks: [risk("market"), risk("market")] })).toBe("Your plan funds everything here, but 2 would be cut in a worse market.");
    expect(headline(kinds(2, 2), { needs: { status: "track" }, risks: [risk("saving")] })).toBe("Your plan funds everything here, but 1 counts on saving you haven't confirmed.");
    expect(headline(kinds(2, 0), { needs: risk("market"), risks: [risk("market")] })).toBe("Your needs are funded, but at risk. Your wants aren't funded yet.");
  });
});
