import { describe, expect, it } from "vitest";
import { checkSurface, textOf, type SurfaceData } from "./surface";

const ok = {
  components: [
    { id: "root", component: "Column", children: ["h", "cmp", "list"] },
    { id: "h", component: "Heading", text: "What two more years does" },
    { id: "cmp", component: "Compare", label: "Freedom date", before: { "@path": "/before/freedom" }, after: { "@path": "/after/freedom" } },
    { id: "list", component: "List", items: ["Saving carries on", { "@path": "/changes/0" }] },
  ],
};
const problems = (components: unknown[]) => checkSurface({ components }).problems.join(" | ");

describe("checkSurface", () => {
  it("accepts a layout that binds its figures", () => {
    const r = checkSurface(ok);
    expect(r.problems).toEqual([]);
    expect(r.surface?.components).toHaveLength(4);
  });

  it("refuses figures written by hand, so every number is Kumiren's", () => {
    for (const text of ["Freedom moves to 2038", "About $40,000 more", "Up 12 percent", "A 5% rise"]) {
      expect(problems([{ id: "root", component: "Text", text }])).toMatch(/don't write figures/);
    }
    expect(problems([{ id: "root", component: "Figure", label: "Freedom date", value: "2038" }])).toMatch(/must be a binding/);
  });

  it("refuses bindings outside what Kumiren offers", () => {
    for (const path of ["/after/toHeirsX", "/plan/people/0/name", "/after/meetsBars", "/changes/100", "after/freedom"]) {
      expect(problems([{ id: "root", component: "Text", text: { "@path": path } }])).toMatch(/binding must be/);
    }
  });

  it("refuses components outside the catalog, including anything that could act", () => {
    expect(problems([{ id: "root", component: "Button", text: "Go" }])).toMatch(/isn't in the catalog/);
    // A property the catalog doesn't have is dropped, never kept to be drawn.
    const kept = checkSurface({ components: [{ id: "root", component: "Text", text: "Hi", action: { event: "x" } }] }).surface;
    expect(kept?.components[0]).toEqual({ id: "root", component: "Text", text: "Hi" });
  });

  it("refuses broken trees: no root, a missing child, a loop, an orphan, too deep", () => {
    expect(problems([{ id: "a", component: "Text", text: "x" }])).toMatch(/"root"/);
    expect(problems([{ id: "root", component: "Column", children: ["gone"] }])).toMatch(/isn't defined/);
    expect(problems([{ id: "root", component: "Column", children: ["b"] }, { id: "b", component: "Row", children: ["root"] }])).toMatch(/contains itself/);
    expect(problems([{ id: "root", component: "Text", text: "x" }, { id: "lost", component: "Text", text: "y" }])).toMatch(/isn't reached/);
    const chain = Array.from({ length: 7 }, (_, i) => ({ id: i === 0 ? "root" : `c${i}`, component: "Column", children: i < 6 ? [`c${i + 1}`] : [] }));
    expect(problems(chain)).toMatch(/deep/);
  });

  it("holds the glossary to the words in a layout", () => {
    expect(problems([{ id: "root", component: "Text", text: "Your retirement date moves" }])).toMatch(/retirement date/);
  });
});

describe("textOf", () => {
  const data: SurfaceData = { before: { freedom: "September 2035", savingToFundIt: null }, after: { freedom: "August 2038" }, changes: ["Alex stops working at 64"], ops: [] };
  it("reads bound values, and a dash for one Kumiren has none of", () => {
    expect(textOf({ "@path": "/after/freedom" }, data)).toBe("August 2038");
    expect(textOf({ "@path": "/changes/0" }, data)).toBe("Alex stops working at 64");
    expect(textOf({ "@path": "/before/savingToFundIt" }, data)).toBe("—");
    expect(textOf("Words", data)).toBe("Words");
  });
});
