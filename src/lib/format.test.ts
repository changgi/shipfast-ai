import { describe, expect, it } from "vitest";
import {
  formatCredits,
  formatMoney,
  formatNumber,
  percentOf,
} from "./format";

describe("formatMoney", () => {
  it("formats whole-dollar prices with thousands separators", () => {
    expect(formatMoney(49)).toBe("$49");
    expect(formatMoney(1299)).toBe("$1,299");
    expect(formatMoney(199)).toBe("$199");
  });

  it("keeps up to two fraction digits and omits trailing zeros", () => {
    expect(formatMoney(1299.5)).toBe("$1,299.5");
    expect(formatMoney(49.99)).toBe("$49.99");
    expect(formatMoney(0)).toBe("$0");
  });

  it("supports other currencies and locales", () => {
    expect(formatMoney(49000, "KRW", "ko-KR")).toBe("₩49,000");
  });

  it("rejects non-finite amounts", () => {
    expect(() => formatMoney(Number.NaN)).toThrow(RangeError);
    expect(() => formatMoney(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("formatNumber and formatCredits", () => {
  it("groups thousands", () => {
    expect(formatNumber(10000)).toBe("10,000");
    expect(formatNumber(1234567)).toBe("1,234,567");
  });

  it("builds the credits label", () => {
    expect(formatCredits(8420, 10000)).toBe("8,420 / 10,000 credits");
    expect(formatCredits(-5, 100)).toBe("0 / 100 credits");
  });

  it("computes clamped percentages", () => {
    expect(percentOf(8420, 10000)).toBe(84);
    expect(percentOf(50, 0)).toBe(0);
    expect(percentOf(200, 100)).toBe(100);
  });
});
