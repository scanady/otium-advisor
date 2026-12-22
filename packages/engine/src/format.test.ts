import { describe, expect, it } from "vitest";
import { ageLabel, axisMoney, chancePercent, count, csvNumber, csvRate, duration, estimate, fundedPercent, money, monthLabel, monthLabelLong, percent, points, rate, roundDownShown, roundUpShown, savingNeeded, signed } from "./format.ts";

describe("money", () => {
  it("shows dollars with grouping, and cents only when there are any", () => {
    expect(money(1_234_567.891)).toBe("$1,234,567.89");
    expect(money(25_200)).toBe("$25,200");
    expect(money(0.5)).toBe("$0.50");
  });

  it("uses a true minus for negatives and never shows −$0", () => {
    expect(money(-1_234.56)).toBe("−$1,234.56");
    expect(money(-0.004)).toBe("$0");
    expect(money(-0)).toBe("$0");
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

describe("estimate", () => {
  it("rounds to a precision the model's guesses deserve", () => {
    expect(estimate(842.4)).toBe("$842");
    expect(estimate(2_583.33)).toBe("$2,580");
    expect(estimate(30_262.9)).toBe("$30,300");
    expect(estimate(256_497.55)).toBe("$256,500");
    expect(estimate(3_018_381.59)).toBe("$3.02M");
    expect(estimate(6_089_158.39)).toBe("$6.09M");
    expect(estimate(12_540_000)).toBe("$12.5M");
    expect(estimate(123_400_000)).toBe("$123M");
    expect(estimate(3_000_000)).toBe("$3.00M");
  });

  it("never shows cents", () => {
    for (const n of [0.5, 19.99, 1234.56, 99_999.99, 4_999_999.99, -87.65]) expect(estimate(n)).not.toMatch(/\.\d\d$/);
  });

  it("reads the band after rounding, so a figure never lands in the wrong form", () => {
    expect(estimate(999.6)).toBe("$1,000");
    expect(estimate(9_996)).toBe("$10,000");
    expect(estimate(999_960)).toBe("$1.00M");
    expect(estimate(999_600_000)).toBe("$1.00B");
  });

  it("uses a true minus, and never −$0", () => {
    expect(estimate(-3_018_381.59)).toBe("−$3.02M");
    expect(estimate(-1_234.56)).toBe("−$1,230");
    expect(estimate(-0.4)).toBe("$0");
    expect(estimate(-0)).toBe("$0");
  });

  it("rounds half away from zero the same both ways", () => {
    expect(estimate(2.5)).toBe("$3");
    expect(estimate(-2.5)).toBe("−$3");
  });

  it("shows a dash rather than NaN or Infinity", () => {
    expect(estimate(Number.NaN)).toBe("—");
    expect(estimate(Number.NEGATIVE_INFINITY)).toBe("—");
  });

  it("signs a projected change without cents, and leaves a rounding-to-zero change unsigned", () => {
    expect(signed(1_234.56, estimate)).toBe("+$1,230");
    expect(signed(-3_018_381.59, estimate)).toBe("−$3.02M");
    expect(signed(0.2, estimate)).toBe("$0");
  });
});

describe("signed", () => {
  it("signs money, and leaves anything that rounds to zero unsigned", () => {
    expect(signed(1_200)).toBe("+$1,200");
    expect(signed(-1_200)).toBe("−$1,200");
    expect(signed(0.001)).toBe("$0");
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

describe("funded share and futures", () => {
  it("never shows a funded share above 100% or below 0%", () => {
    expect(fundedPercent(1.01)).toBe("100%");
    expect(fundedPercent(0.504)).toBe("50%");
    expect(fundedPercent(-0.3)).toBe("0%");
  });

  it("writes a chance as a whole percent between 0% and 100%", () => {
    expect(chancePercent(0.674)).toBe("67%");
    expect(chancePercent(1.2)).toBe("100%");
    expect(chancePercent(Number.NaN)).toBe("—");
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

describe("rounding half the same way either side of zero", () => {
  it("rounds an exact half cent, percent and point away from zero", () => {
    expect(money(0.125)).toBe("$0.13");
    expect(money(-0.125)).toBe("−$0.13");
    expect(percent(0.685)).toBe("69%");
    expect(percent(-0.685)).toBe("−69%");
    expect(rate(0.00125)).toBe("0.13%");
    expect(rate(-0.00125)).toBe("−0.13%");
    expect(points(-0.5)).toBe("−1 pt");
    expect(points(0.5)).toBe("+1 pt");
    expect(count(-2.5)).toBe("−3");
    expect(count(2.5)).toBe("3");
  });
});

describe("figures that aren't numbers", () => {
  it("show a dash, never NaN, undefined or an error", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(axisMoney(bad)).toBe("—");
      expect(count(bad)).toBe("—");
      expect(signed(bad)).toBe("—");
      expect(signed(bad, rate)).toBe("—");
      expect(points(bad)).toBe("—");
      expect(duration(bad)).toBe("—");
      expect(ageLabel(bad)).toBe("—");
      expect(monthLabel(bad)).toBe("—");
      expect(monthLabelLong(bad)).toBe("—");
    }
    expect(monthLabel(1e15)).toBe("—");
  });

  it("keeps a figure too large to multiply by 100 as itself", () => {
    expect(money(1e307)).toMatch(/^\$10(,000)+$/);
  });
});

describe("counts and spreadsheet rates", () => {
  it("counts with a true minus and never writes −0", () => {
    expect(count(-0.4)).toBe("0");
    expect(count(-1234)).toBe("−1,234");
    expect(count(1000)).toBe("1,000");
  });

  it("writes a rate for a spreadsheet with two decimals, and more when it needs them", () => {
    expect(csvRate(0.065)).toBe("6.50%");
    expect(csvRate(0.06875)).toBe("6.875%");
    expect(csvRate(0.0325)).toBe("3.25%");
    expect(csvRate(Number.NaN)).toBe("");
  });

  it("rounds an amount that is applied to the precision it is read at, up for what is needed and down for what is allowed", () => {
    expect(roundUpShown(38_976.6)).toBe(39_000);
    expect(roundUpShown(39_020)).toBe(39_100);
    expect(roundUpShown(9_981)).toBe(9_990);
    expect(roundUpShown(842.2)).toBe(843);
    expect(roundDownShown(39_190)).toBe(39_100);
    // The saving needed reads the figure that funds, not the nearest one: $39,020 needs $39,100, not $39,000.
    expect(estimate(39_020)).toBe("$39,000");
    expect(savingNeeded(39_020)).toBe("$39,100");
  });
});
