import { describe, expect, it } from "vitest";
import { summarisePeriod, type SummaryTx } from "./summary";
import { naira } from "../money/money";

const tx = (p: Partial<SummaryTx> & Pick<SummaryTx, "type" | "amountMinor">): SummaryTx => ({
  status: "settled", txnDate: "2026-12-05", voided: false, splits: [], ...p,
});

describe("summarisePeriod", () => {
  const D = "2026-12-01", E = "2026-12-31";
  it("counts income, expenses and nets refunds against the category (spec §12.5 A6)", () => {
    const s = summarisePeriod([
      tx({ type: "income", amountMinor: naira(400_000) }),
      tx({ type: "expense", amountMinor: naira(25_000), splits: [{ categoryId: "groc", amountMinor: naira(18_000), component: "none" }, { categoryId: "house", amountMinor: naira(7_000), component: "none" }] }),
      tx({ type: "refund", amountMinor: naira(2_000), splits: [{ categoryId: "groc", amountMinor: naira(2_000), component: "none" }] }),
    ], D, E);
    expect(s.income).toBe(naira(400_000));
    expect(s.spent).toBe(naira(23_000));
    expect(s.byCategory).toEqual({ groc: naira(16_000), house: naira(7_000) });
  });
  it("ignores transfers, contributions, principal, voided rows, pending income and out-of-range dates", () => {
    const s = summarisePeriod([
      tx({ type: "transfer", amountMinor: naira(20_000) }),
      tx({ type: "contribution", amountMinor: naira(5_000) }),
      tx({ type: "income", amountMinor: naira(9_999), status: "pending" }),
      tx({ type: "expense", amountMinor: 100, voided: true, splits: [{ categoryId: "x", amountMinor: 100, component: "none" }] }),
      tx({ type: "expense", amountMinor: 100, txnDate: "2026-11-30", splits: [{ categoryId: "x", amountMinor: 100, component: "none" }] }),
      tx({ type: "repayment", amountMinor: naira(12_000), splits: [
        { categoryId: "loan", amountMinor: naira(10_000), component: "principal" },
        { categoryId: "int", amountMinor: naira(1_500), component: "interest" },
        { categoryId: "fee", amountMinor: naira(500), component: "fee" },
      ] }),
    ], D, E);
    expect(s.income).toBe(0);
    expect(s.spent).toBe(naira(2_000)); // only interest + fee
  });
  it("counts pending expenses toward spend", () => {
    const s = summarisePeriod([tx({ type: "expense", status: "pending", amountMinor: 500, splits: [{ categoryId: "x", amountMinor: 500, component: "none" }] })], D, E);
    expect(s.spent).toBe(500);
  });
});
