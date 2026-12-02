import { expect, it } from "vitest";
import { parseTheme, resolveTheme } from "./appearance";

it("defaults to the system theme, whatever is stored", () => {
  expect(parseTheme(null)).toBe("system");
  expect(parseTheme("sepia")).toBe("system");
  expect(parseTheme("dark")).toBe("dark");
  expect(parseTheme("light")).toBe("light");
});

it("resolves system to the device setting and keeps an explicit choice", () => {
  expect(resolveTheme("system", true)).toBe("dark");
  expect(resolveTheme("system", false)).toBe("light");
  expect(resolveTheme("light", true)).toBe("light");
  expect(resolveTheme("dark", false)).toBe("dark");
});
