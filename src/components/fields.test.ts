import { describe, expect, it } from "vitest";
import { parseNumber } from "./fields";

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
