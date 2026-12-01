import { describe, expect, it } from "vitest";
import { axisMoney, csvNumber, money, percent, points, rate, signed } from "./format";

describe("money", () => {
  it("always shows dollars and cents with grouping", () => {
    expect(money(1_234_567.891)).toBe("$1,234,567.89");
    expect(money(25_200)).toBe("$25,200.00");
    expect(money(0.5)).toBe("$0.50");
  });

  it("uses a true minus for negatives and never shows −$0.00", () => {
    expect(money(-1_234.56)).toBe("−$1,234.56");
    expect(money(-0.004)).toBe("$0.00");
    expect(money(-0)).toBe("$0.00");
  });

  it("rounds half a cent away from zero the same both ways", () => {
    expect(money(2.675 + 1e-9)).toBe("$2.68");
    expect(money(-(2.675 + 1e-9))).toBe("−$2.68");
  });

  it("shows a dash rather than NaN or Infinity", () => {
    expect(money(Number.NaN)).toBe("—");
    expect(money(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("signed", () => {
  it("signs money, and leaves anything that rounds to zero unsigned", () => {
    expect(signed(1_200)).toBe("+$1,200.00");
    expect(signed(-1_200)).toBe("−$1,200.00");
    expect(signed(0.001)).toBe("$0.00");
    expect(signed(-0.00001, rate)).toBe("0.00%");
  });
});

describe("rates and shares", () => {
  it("gives rates two decimals", () => {
    expect(rate(0.0399)).toBe("3.99%");
    expect(rate(0.15)).toBe("15.00%");
    expect(rate(0.0025)).toBe("0.25%");
    expect(rate(-0.01)).toBe("−1.00%");
  });

  it("gives chances and shares whole numbers", () => {
    expect(percent(0.684)).toBe("68%");
    expect(percent(1)).toBe("100%");
    expect(percent(-0.004)).toBe("0%");
  });

  it("counts points with singular and plural", () => {
    expect(points(6.2)).toBe("+6 pts");
    expect(points(-1)).toBe("−1 pt");
    expect(points(0.4)).toBe("0 pts");
  });
});

describe("axis ticks and exports", () => {
  it("keeps chart ticks compact", () => {
    expect(axisMoney(2_000_000)).toBe("$2M");
    expect(axisMoney(250_000)).toBe("$250K");
    expect(axisMoney(0)).toBe("$0");
  });

  it("writes spreadsheet numbers with two decimals and no symbols", () => {
    expect(csvNumber(1_234_567.891)).toBe("1234567.89");
    expect(csvNumber(650_000)).toBe("650000.00");
  });
});
