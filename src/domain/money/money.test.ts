import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  allocate,
  assertKobo,
  floorDiv,
  formatNaira,
  naira,
  parseNairaToKobo,
  reachedPercent,
  sum,
} from "./money";

describe("assertKobo", () => {
  it("rejects floats, NaN and unsafe integers", () => {
    expect(() => assertKobo(1.5)).toThrow();
    expect(() => assertKobo(NaN)).toThrow();
    expect(() => assertKobo(Number.MAX_SAFE_INTEGER + 2)).toThrow();
    expect(assertKobo(0)).toBe(0);
  });
});

describe("floorDiv", () => {
  it("floors, including negatives", () => {
    expect(floorDiv(12_000_000, 22)).toBe(545_454); // docs/03 §4 example
    expect(floorDiv(-7, 2)).toBe(-4);
    expect(floorDiv(7, 2)).toBe(3);
  });
  it("rejects non-positive divisors", () => {
    expect(() => floorDiv(10, 0)).toThrow();
    expect(() => floorDiv(10, -1)).toThrow();
  });
});

describe("allocate (largest remainder)", () => {
  it("splits ₦100.00 three ways as 3334/3333/3333", () => {
    expect(allocate(10_000, [1, 1, 1])).toEqual([3334, 3333, 3333]);
  });
  it("respects weights", () => {
    expect(allocate(naira(25_000), [18_000, 7_000])).toEqual([naira(18_000), naira(7_000)]);
  });
  it("handles zero weights and zero total", () => {
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(100, [0, 1])).toEqual([0, 100]);
  });
  it("rejects invalid input", () => {
    expect(() => allocate(100, [])).toThrow();
    expect(() => allocate(100, [0, 0])).toThrow();
    expect(() => allocate(-1, [1])).toThrow();
    expect(() => allocate(100, [1.5])).toThrow();
  });
  it("PROPERTY: always sums exactly to total and never deviates > 1 kobo from exact share", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000_000 }),
        fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }).filter((w) => w.some((x) => x > 0)),
        (total, weights) => {
          const out = allocate(total, weights);
          expect(sum(out)).toBe(total);
          const ws = weights.reduce((a, b) => a + b, 0);
          out.forEach((v, i) => {
            const exact = (BigInt(total) * BigInt(weights[i]!)) / BigInt(ws);
            expect(Math.abs(v - Number(exact))).toBeLessThanOrEqual(1);
          });
        },
      ),
    );
  });
  it("PROPERTY: equal weights differ by at most 1 kobo", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e12 }), fc.integer({ min: 1, max: 20 }), (total, n) => {
        const out = allocate(total, Array(n).fill(1));
        expect(Math.max(...out) - Math.min(...out)).toBeLessThanOrEqual(1);
      }),
    );
  });
});

describe("reachedPercent (integer thresholds)", () => {
  const limit = naira(5_000);
  it("detects exact boundaries for 50/80/100", () => {
    expect(reachedPercent(naira(2_499), limit, 50)).toBe(false);
    expect(reachedPercent(naira(2_500), limit, 50)).toBe(true);
    expect(reachedPercent(naira(3_999), limit, 80)).toBe(false);
    expect(reachedPercent(naira(4_000), limit, 80)).toBe(true);
    expect(reachedPercent(naira(4_999), limit, 100)).toBe(false);
    expect(reachedPercent(naira(5_000), limit, 100)).toBe(true);
  });
  it("is exact where floats would not be (1 kobo below 80% of 3 kobo-ish limits)", () => {
    expect(reachedPercent(8, 10, 80)).toBe(true);
    expect(reachedPercent(7, 10, 80)).toBe(false);
  });
});

describe("formatNaira", () => {
  it("formats with grouping and two decimals", () => {
    expect(formatNaira(0)).toBe("₦0.00");
    expect(formatNaira(5)).toBe("₦0.05");
    expect(formatNaira(123_456)).toBe("₦1,234.56");
    expect(formatNaira(-100_000_000)).toBe("-₦1,000,000.00");
    expect(formatNaira(545_454)).toBe("₦5,454.54");
    expect(formatNaira(12345, { symbol: false })).toBe("123.45");
  });
});

describe("parseNairaToKobo", () => {
  it.each([
    ["1,234.56", 123_456],
    ["₦1234", 123_400],
    ["NGN 50", 5_000],
    ["50.5", 5_050],
    ["0.07", 7],
    ["(500.00)", -50_000],
    ["-20", -2_000],
    ["₦-20", -2_000],
    ["1000000", 100_000_000],
  ])("parses %s", (input, expected) => {
    expect(parseNairaToKobo(input)).toBe(expected);
  });
  it.each(["", "abc", "1.234", "1,23.4", "12..3", "1e5", "₦"])("rejects %j", (input) => {
    expect(() => parseNairaToKobo(input)).toThrow();
  });
  it("PROPERTY: round-trips with formatNaira", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e13 }), (k) => {
        expect(parseNairaToKobo(formatNaira(k))).toBe(k);
      }),
    );
  });
});
