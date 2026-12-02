import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { accountBalances, legsOf, netWorth, type AccountMeta, type LedgerTx } from "./effect";
import { naira } from "../money/money";

const bank: AccountMeta = { id: "bank", class: "asset", openingBalanceMinor: naira(100_000), openingBalanceDate: "2026-06-01" };
const cash: AccountMeta = { id: "cash", class: "asset", openingBalanceMinor: 0, openingBalanceDate: "2026-06-01" };
const loan: AccountMeta = { id: "loan", class: "liability", openingBalanceMinor: naira(200_000), openingBalanceDate: "2026-06-01" };

let n = 0;
function tx(p: Partial<LedgerTx> & Pick<LedgerTx, "type" | "amountMinor" | "accountId">): LedgerTx {
  return { id: `t${++n}`, status: "settled", txnDate: "2026-12-01", voided: false, ...p };
}

describe("docs/03 §1 account balance example", () => {
  it("opening 100,000 + income 50,000 − expense 8,000 − transfer 20,000 = 122,000; pending 3,000 → available 119,000", () => {
    const txs = [
      tx({ type: "income", amountMinor: naira(50_000), accountId: "bank" }),
      tx({ type: "expense", amountMinor: naira(8_000), accountId: "bank" }),
      tx({ type: "transfer", amountMinor: naira(20_000), accountId: "bank", counterpartyAccountId: "cash" }),
      tx({ type: "expense", amountMinor: naira(3_000), accountId: "bank", status: "pending" }),
    ];
    expect(accountBalances(bank, txs)).toEqual({ settled: naira(122_000), available: naira(119_000) });
    expect(accountBalances(cash, txs).settled).toBe(naira(20_000));
  });
});

describe("spec §12.5 scenarios", () => {
  it("A1: ₦20,000 transfer bank→cash leaves net worth unchanged", () => {
    const before = netWorth([bank, cash], []);
    const t = tx({ type: "transfer", amountMinor: naira(20_000), accountId: "bank", counterpartyAccountId: "cash" });
    expect(netWorth([bank, cash], [t])).toBe(before);
    expect(accountBalances(bank, [t]).settled).toBe(naira(80_000));
    expect(accountBalances(cash, [t]).settled).toBe(naira(20_000));
  });
  it("A2: ₦8,000 cash purchase lowers cash by 8,000", () => {
    const fund = tx({ type: "transfer", amountMinor: naira(20_000), accountId: "bank", counterpartyAccountId: "cash" });
    const buy = tx({ type: "expense", amountMinor: naira(8_000), accountId: "cash" });
    expect(accountBalances(cash, [fund, buy]).settled).toBe(naira(12_000));
  });
});

describe("rules", () => {
  it("pending income is not counted; pending outflow reduces available only", () => {
    const txs = [
      tx({ type: "income", amountMinor: naira(10_000), accountId: "bank", status: "pending" }),
      tx({ type: "expense", amountMinor: naira(1_000), accountId: "bank", status: "pending" }),
    ];
    expect(accountBalances(bank, txs)).toEqual({ settled: naira(100_000), available: naira(99_000) });
  });
  it("voided rows and rows before the opening date are ignored", () => {
    const txs = [
      tx({ type: "expense", amountMinor: naira(5_000), accountId: "bank", voided: true }),
      tx({ type: "expense", amountMinor: naira(5_000), accountId: "bank", txnDate: "2026-05-31" }),
    ];
    expect(accountBalances(bank, txs).settled).toBe(naira(100_000));
  });
  it("refund returns money to the account", () => {
    const txs = [
      tx({ type: "expense", amountMinor: naira(8_000), accountId: "bank" }),
      tx({ type: "refund", amountMinor: naira(2_000), accountId: "bank" }),
    ];
    expect(accountBalances(bank, txs).settled).toBe(naira(94_000));
  });
  it("repayment: cash leaves in full, liability falls by principal only (interest/fee are expenses)", () => {
    const r = tx({ type: "repayment", amountMinor: naira(12_000), accountId: "bank", counterpartyAccountId: "loan", principalMinor: naira(10_000) });
    expect(accountBalances(bank, [r]).settled).toBe(naira(88_000));
    expect(accountBalances(loan, [r]).settled).toBe(naira(190_000));
  });
  it("loan disbursement (transfer out of liability) raises amount owed and cash", () => {
    const t = tx({ type: "transfer", amountMinor: naira(50_000), accountId: "loan", counterpartyAccountId: "bank" });
    expect(accountBalances(loan, [t]).settled).toBe(naira(250_000));
    expect(accountBalances(bank, [t]).settled).toBe(naira(150_000));
  });
  it("contribution moves money to a savings account without being an expense", () => {
    const savings: AccountMeta = { id: "sav", class: "asset", openingBalanceMinor: 0, openingBalanceDate: "2026-06-01" };
    const c = tx({ type: "contribution", amountMinor: naira(25_000), accountId: "bank", counterpartyAccountId: "sav" });
    expect(netWorth([bank, savings], [c])).toBe(netWorth([bank, savings], []));
  });
  it("adjustment needs an explicit direction", () => {
    expect(() => legsOf(tx({ type: "adjustment", amountMinor: 100, accountId: "bank" }))).toThrow();
    expect(accountBalances(bank, [tx({ type: "adjustment", amountMinor: 100, accountId: "bank", direction: "out" })]).settled).toBe(naira(100_000) - 100);
  });
  it("validates transfers and amounts", () => {
    expect(() => legsOf(tx({ type: "transfer", amountMinor: 100, accountId: "bank" }))).toThrow();
    expect(() => legsOf(tx({ type: "transfer", amountMinor: 100, accountId: "bank", counterpartyAccountId: "bank" }))).toThrow();
    expect(() => legsOf(tx({ type: "expense", amountMinor: 0, accountId: "bank" }))).toThrow();
    expect(() => legsOf(tx({ type: "expense", amountMinor: 1.5, accountId: "bank" }))).toThrow();
    expect(() => legsOf(tx({ type: "repayment", amountMinor: 100, accountId: "bank", counterpartyAccountId: "loan", principalMinor: 200 }))).toThrow();
  });
});

describe("PROPERTIES", () => {
  const amount = fc.integer({ min: 1, max: 10_000_000 });

  it("P2: any set of transfers never changes net worth", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(amount, fc.boolean()), { maxLength: 30 }), (moves) => {
        const txs = moves.map(([a, fwd]) =>
          tx({ type: "transfer", amountMinor: a, accountId: fwd ? "bank" : "cash", counterpartyAccountId: fwd ? "cash" : "bank" }),
        );
        expect(netWorth([bank, cash], txs)).toBe(netWorth([bank, cash], []));
      }),
    );
  });

  it("P3: balance = opening + Σ signed effects (income − expense) for random ledgers", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(amount, fc.boolean()), { maxLength: 40 }), (rows) => {
        const txs = rows.map(([a, isIncome]) => tx({ type: isIncome ? "income" : "expense", amountMinor: a, accountId: "bank" }));
        const expected = rows.reduce((acc, [a, inc]) => acc + (inc ? a : -a), bank.openingBalanceMinor);
        expect(accountBalances(bank, txs).settled).toBe(expected);
      }),
    );
  });

  it("P4/P8: voiding is equivalent to omitting, and order does not matter", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(amount, fc.boolean(), fc.boolean()), { maxLength: 30 }), (rows) => {
        const all = rows.map(([a, isIncome, voided]) => tx({ type: isIncome ? "income" : "expense", amountMinor: a, accountId: "bank", voided }));
        const kept = all.filter((t) => !t.voided);
        expect(accountBalances(bank, all)).toEqual(accountBalances(bank, kept));
        expect(accountBalances(bank, [...all].reverse())).toEqual(accountBalances(bank, all));
      }),
    );
  });
});
