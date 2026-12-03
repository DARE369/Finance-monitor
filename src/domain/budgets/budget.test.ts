import { describe, expect, it } from "vitest";
import { dailyAllowance, discretionaryRemaining, envelopeRows, spendInRange, weeklyAllowance, type BudgetCategory } from "./budget";
import type { SummaryTx } from "../ledger/summary";
import { naira } from "../money/money";

const leaves: BudgetCategory[] = [
  { id: "groc", parentId: "food", name: "Groceries", kind: "essential" },
  { id: "eat", parentId: "food", name: "Eating out", kind: "discretionary" },
  { id: "mov", parentId: "ent", name: "Movies", kind: "discretionary" },
];

describe("envelopeRows (docs/03 §2 example)", () => {
  it("allocated − net spent", () => {
    const r = envelopeRows(leaves, { groc: naira(60_000) }, { groc: naira(36_000) });
    expect(r.find((x) => x.categoryId === "groc")).toEqual({ categoryId: "groc", allocated: naira(60_000), spent: naira(36_000), remaining: naira(24_000) });
    expect(r.find((x) => x.categoryId === "eat")!.remaining).toBe(0);
  });
  it("goes negative when overspent or unbudgeted", () => {
    expect(envelopeRows(leaves, {}, { mov: 500 }).find((x) => x.categoryId === "mov")!.remaining).toBe(-500);
  });
});

describe("spendInRange", () => {
  const kindOf = { groc: "essential", eat: "discretionary", mov: "discretionary" } as const;
  const disc = new Set(["discretionary"] as const);
  const tx = (o: Partial<SummaryTx>): SummaryTx => ({ type: "expense", status: "settled", txnDate: "2026-12-05", amountMinor: 0, voided: false, splits: [], ...o });
  it("counts only discretionary splits, nets refunds, ignores voided/out-of-range/transfers", () => {
    const rows = [
      tx({ splits: [{ categoryId: "groc", amountMinor: 9_000, component: "none" }, { categoryId: "eat", amountMinor: 4_000, component: "none" }] }),
      tx({ type: "refund", splits: [{ categoryId: "eat", amountMinor: 1_000, component: "none" }] }),
      tx({ voided: true, splits: [{ categoryId: "mov", amountMinor: 7_777, component: "none" }] }),
      tx({ txnDate: "2026-12-06", splits: [{ categoryId: "mov", amountMinor: 2_000, component: "none" }] }),
      tx({ type: "transfer", amountMinor: 50_000 }),
    ];
    expect(spendInRange(rows, kindOf, disc, "2026-12-05", "2026-12-05")).toBe(3_000);
    expect(spendInRange(rows, kindOf, disc, "2026-12-01", "2026-12-31")).toBe(5_000);
  });
});

describe("discretionaryRemaining", () => {
  it("sums only discretionary leaves and floors at zero", () => {
    expect(discretionaryRemaining({ leaves, allocations: { eat: 30_000, mov: 10_000, groc: 999_999 }, spentByCategory: { eat: 5_000 } })).toBe(35_000);
    expect(discretionaryRemaining({ leaves, allocations: { eat: 1_000 }, spentByCategory: { eat: 5_000 } })).toBe(0);
  });
  it("is capped by the monthly limit remainder", () => {
    expect(discretionaryRemaining({ leaves, allocations: { eat: 30_000 }, spentByCategory: {}, monthlyLimitRemaining: 12_000 })).toBe(12_000);
  });
});

describe("dailyAllowance (docs/03 §4 example)", () => {
  it("10 May: ₦120,000 over 22 days = ₦5,454.54, capped by a ₦5,000 daily limit", () => {
    const uncapped = dailyAllowance({ discretionaryRemaining: naira(120_000), spentToday: 0, daysLeftInclusive: 22 });
    expect(uncapped.allowance).toBe(545_454);
    const capped = dailyAllowance({ discretionaryRemaining: naira(120_000), spentToday: 0, daysLeftInclusive: 22, dailyLimit: naira(5_000) });
    expect(capped).toEqual({ allowance: naira(5_000), leftToday: naira(5_000) });
  });
  it("spending today reduces what is left today but not today's allowance", () => {
    const r = dailyAllowance({ discretionaryRemaining: naira(116_000), spentToday: naira(4_000), daysLeftInclusive: 22 });
    expect(r.allowance).toBe(545_454);
    expect(r.leftToday).toBe(545_454 - naira(4_000));
  });
  it("never negative; handles last day and excluded days", () => {
    expect(dailyAllowance({ discretionaryRemaining: 0, spentToday: naira(9_000), daysLeftInclusive: 1, dailyLimit: naira(5_000) }).leftToday).toBe(0);
    expect(dailyAllowance({ discretionaryRemaining: naira(10_000), spentToday: 0, daysLeftInclusive: 5, excludedDays: 9 }).allowance).toBe(naira(10_000));
  });
});

describe("weeklyAllowance (docs/03 §5 example)", () => {
  it("lower of weekly-limit remainder (₦9,000) and monthly remainder (₦6,500)", () => {
    expect(weeklyAllowance({ discretionaryRemaining: naira(6_500), weeklyLimit: naira(40_000), spentThisWeek: naira(31_000) })).toBe(naira(6_500));
  });
  it("no weekly limit → monthly remainder; overspent week → 0", () => {
    expect(weeklyAllowance({ discretionaryRemaining: 800, spentThisWeek: 0 })).toBe(800);
    expect(weeklyAllowance({ discretionaryRemaining: 800, weeklyLimit: 100, spentThisWeek: 500 })).toBe(0);
  });
});
