import { describe, expect, it } from "vitest";
import { markDone, unmarkDone } from "./progress";

describe("this session's done list", () => {
  it("counts an item once however often it is finished, and undoing it from anywhere removes it", () => {
    let done = markDone([], "freedom-date");
    done = markDone(done, "freedom-date");
    done = markDone(done, "legacy");
    expect(done).toHaveLength(2);
    done = unmarkDone(done, "freedom-date");
    done = unmarkDone(done, "freedom-date");
    expect(done).toEqual(["legacy"]);
  });
});
