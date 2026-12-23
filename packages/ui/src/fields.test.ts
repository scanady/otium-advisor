import { describe, expect, it } from "vitest";
import { explainNumber, parseNumber, typedEntry } from "./fields";

describe("parseNumber", () => {
  it("reads grouped, suffixed and plain numbers", () => {
    expect(parseNumber("1,250,000", "money")).toBe(1_250_000);
    expect(parseNumber("$80k", "money")).toBe(80_000);
    expect(parseNumber("1.25m", "money")).toBe(1_250_000);
    expect(parseNumber("5.", "plain")).toBe(5);
    expect(parseNumber(".5", "plain")).toBe(0.5);
  });

  it("stores a percent as a fraction without floating-point noise", () => {
    expect(parseNumber("7.1", "percent")).toBe(0.071);
    expect(parseNumber("3.99%", "percent")).toBe(0.0399);
  });

  it("refuses text, exponents, stray separators and a decimal comma", () => {
    for (const bad of ["", "-", ".", "abc", "1e6", "1.2.3", "1,5", "12,34,567", "--1", "Infinity", "NaN"]) expect(parseNumber(bad, "money")).toBeNull();
  });

  it("never lets a figure through that would overflow the projection", () => {
    expect(parseNumber("9".repeat(400), "money")).toBeNull();
    expect(parseNumber(`${"9".repeat(300)}m`, "money")).toBeNull();
    expect(parseNumber("1e308", "money")).toBeNull();
    expect(parseNumber("1000000000000000", "money")).toBeNull();
  });

  it("keeps to min and max, and never returns negative zero", () => {
    expect(parseNumber("-5", "money", 0)).toBeNull();
    expect(parseNumber("150", "percent", 0, 1)).toBeNull();
    expect(Object.is(parseNumber("-0", "money", 0), 0)).toBe(true);
  });
});

describe("explainNumber", () => {
  it("is silent for anything a field would take", () => {
    expect(explainNumber("85,000", "money", 0)).toBeNull();
    expect(explainNumber("85k", "money", 0)).toBeNull();
    expect(explainNumber("7.5", "percent", 0, 0.15)).toBeNull();
  });

  it("says what a half-typed or mistyped entry needs", () => {
    expect(explainNumber("12x4", "money", 0)).toBe("Use digits, like 85,000 or 85k.");
    expect(explainNumber("abc", "percent")).toBe("Use digits, like 7.5.");
    expect(explainNumber("", "plain")).toBe("Enter a number, like 62.");
    expect(explainNumber("1,5", "money")).toBe("Commas group thousands, like 85,000.");
    // Letters among the digits are a typo in the digits, not a comma slip.
    expect(explainNumber("6,5oo", "money")).toBe("Use digits, like 85,000 or 85k.");
  });

  it("names the range when a number is outside it", () => {
    expect(explainNumber("75", "plain", 62, 70)).toBe("Between 62 and 70.");
    expect(explainNumber("50", "percent", 0, 0.15)).toBe("Between 0.00% and 15.00%.");
    expect(explainNumber("-5", "money", 0)).toBe("$0 or more.");
    expect(explainNumber("9".repeat(20), "money", 0)).toBe("That is too large to plan with.");
  });
});

describe("typedEntry", () => {
  // The field was focused showing $0.00 (held value 0).
  it("commits live whenever the whole text is a number in range", () => {
    expect(typedEntry("1", 0, 0, "money", 0)).toEqual({ commit: 1, error: null });
    expect(typedEntry("12", 1, 0, "money", 0)).toEqual({ commit: 12, error: null });
    expect(typedEntry("12k", 12, 0, "money", 0)).toEqual({ commit: 12_000, error: null });
    expect(typedEntry("12k", 12_000, 0, "money", 0).commit).toBeNull();
  });

  it("puts the plan back to the focus-time value when the text stops reading, so 12x4 never leaves 12", () => {
    expect(typedEntry("12x", 12, 0, "money", 0)).toEqual({ commit: 0, error: "Use digits, like 85,000 or 85k." });
    expect(typedEntry("12x4", 0, 0, "money", 0)).toEqual({ commit: null, error: "Use digits, like 85,000 or 85k." });
    expect(typedEntry("75", 66, 66, "plain", 62, 70)).toEqual({ commit: null, error: "Between 62 and 70." });
    expect(typedEntry("75", 70, 66, "plain", 62, 70)).toEqual({ commit: 66, error: "Between 62 and 70." });
    expect(typedEntry("", 5, 0, "money", 0)).toEqual({ commit: 0, error: "Enter a number, like 85,000 or 85k." });
  });

  it("restores the exact focus-time value when the text is typed back to what the box showed", () => {
    // The plan holds $1,234.567 and the box showed $1,234.57: passing through must not round it, nor must typing and undoing.
    expect(typedEntry("1,234.57", 1234.567, 1234.567, "money", 0)).toEqual({ commit: null, error: null });
    expect(typedEntry("1,234.57", 1234.5, 1234.567, "money", 0)).toEqual({ commit: 1234.567, error: null });
    expect(typedEntry("1,234.58", 1234.567, 1234.567, "money", 0).commit).toBe(1234.58);
  });

  it("goes back to the focus-time value on Escape, which is showing that value's text again", () => {
    // Escape sets the box to display(start) = "0"; the plan holds 12 from live typing.
    expect(typedEntry("0", 12, 0, "money", 0)).toEqual({ commit: 0, error: null });
  });
});
