import { describe, expect, it } from "vitest";
import {
  addDays,
  clampDay,
  daysInMonth,
  daysLeftInclusive,
  diffDays,
  lagosDateOf,
  monthOf,
  nextPayday,
  parseDate,
  weekOf,
  weekdayMon0,
} from "./dates";

describe("calendar basics", () => {
  it("knows month lengths incl. leap years", () => {
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
  });
  it("rejects invalid dates", () => {
    expect(() => parseDate("2026-02-30")).toThrow();
    expect(() => parseDate("2026-13-01")).toThrow();
    expect(() => parseDate("26-1-1")).toThrow();
  });
  it("adds days across month/year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(diffDays("2026-12-02", "2026-12-01")).toBe(1);
  });
});

describe("weeks are Monday–Sunday", () => {
  it("2 Dec 2026 is a Wednesday", () => {
    expect(weekdayMon0("2026-12-02")).toBe(2);
    expect(weekOf("2026-12-02")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });
  it("a Monday starts its own week; a Sunday ends it", () => {
    expect(weekOf("2026-12-07").start).toBe("2026-12-07");
    expect(weekOf("2026-12-06")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });
  it("a week can span the year end", () => {
    expect(weekOf("2026-12-31")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
  });
});

describe("month helpers", () => {
  it("monthOf and daysLeftInclusive", () => {
    expect(monthOf("2026-12-02")).toEqual({ start: "2026-12-01", end: "2026-12-31" });
    expect(daysLeftInclusive("2026-05-10")).toBe(22); // docs/03 §4 example
    expect(daysLeftInclusive("2026-05-31")).toBe(1);
  });
});

describe("clampDay / nextPayday (D20)", () => {
  it("clamps to month end", () => {
    expect(clampDay(2027, 2, 31)).toBe("2027-02-28");
    expect(clampDay(2028, 2, 31)).toBe("2028-02-29");
    expect(clampDay(2026, 4, 31)).toBe("2026-04-30");
  });
  it("returns this month's payday when not yet passed, including today", () => {
    expect(nextPayday("2026-12-02", 25)).toBe("2026-12-25");
    expect(nextPayday("2026-12-25", 25)).toBe("2026-12-25");
  });
  it("rolls to next month after payday, across year end", () => {
    expect(nextPayday("2026-12-26", 25)).toBe("2027-01-25");
  });
  it("handles payday 31 in short months", () => {
    expect(nextPayday("2026-04-15", 31)).toBe("2026-04-30");
    expect(nextPayday("2027-02-01", 31)).toBe("2027-02-28");
    expect(nextPayday("2027-01-31", 31)).toBe("2027-01-31");
    expect(nextPayday("2027-02-01", 30)).toBe("2027-02-28");
  });
  it("rejects bad payday", () => {
    expect(() => nextPayday("2026-12-02", 0)).toThrow();
    expect(() => nextPayday("2026-12-02", 32)).toThrow();
  });
});

describe("Africa/Lagos day boundary", () => {
  it("23:30 UTC is already the next day in Lagos (UTC+1)", () => {
    expect(lagosDateOf(new Date("2026-12-02T23:30:00Z"))).toBe("2026-12-03");
  });
  it("22:59 UTC is still the same day", () => {
    expect(lagosDateOf(new Date("2026-12-02T22:59:00Z"))).toBe("2026-12-02");
  });
  it("23:00 UTC is Lagos midnight", () => {
    expect(lagosDateOf(new Date("2026-12-02T23:00:00Z"))).toBe("2026-12-03");
  });
});
