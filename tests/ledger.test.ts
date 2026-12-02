/** Integration: ledger service against a real DB (spec §12.5 scenarios). TEST_DATABASE_URL must be EMPTY/throwaway. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "../src/generated/prisma/client";
import { getOwner } from "../src/server/owner";
import { seedDefaultCategories } from "../src/server/categories";
import { createAccount, createTransaction, listAccountsWithBalances, listTransactions, monthSummary, voidTransaction } from "../src/server/ledger";
import { naira } from "../src/domain/money/money";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("ledger service", () => {
  let prisma: PrismaClient;
  let uid = "";
  let bank = "", cash = "";
  let groceries = "", household = "";

  const balances = async () => {
    const r = await listAccountsWithBalances(prisma, uid);
    return { bank: r.accounts.find((a) => a.id === bank)!.balances, cash: r.accounts.find((a) => a.id === cash)!.balances, netWorth: r.netWorth };
  };

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const dir = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
    for (const name of readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort()) {
      await admin.query(readFileSync(`${dir}${name}/migration.sql`, "utf8"));
    }
    await admin.end();
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
    uid = (await getOwner(prisma)).id;
    await seedDefaultCategories(prisma, uid);
    groceries = (await prisma.category.findFirstOrThrow({ where: { userId: uid, systemKey: "food.groceries" } })).id;
    household = (await prisma.category.findFirstOrThrow({ where: { userId: uid, systemKey: "housing.maintenance" } })).id;
    bank = (await createAccount(prisma, uid, { name: "Bank", type: "bank", openingBalanceMinor: naira(200_000), openingBalanceDate: "2026-06-01" })).id;
    cash = (await createAccount(prisma, uid, { name: "Cash", type: "cash", openingBalanceMinor: 0, openingBalanceDate: "2026-06-01" })).id;
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it("A1: transfer ₦20,000 bank→cash; net worth unchanged, no income/expense", async () => {
    const before = await balances();
    await createTransaction(prisma, uid, { type: "transfer", txnDate: "2026-12-01", amountMinor: naira(20_000), accountId: bank, counterpartyAccountId: cash });
    const after = await balances();
    expect(after.bank.settled).toBe(before.bank.settled - naira(20_000));
    expect(after.cash.settled).toBe(naira(20_000));
    expect(after.netWorth).toBe(before.netWorth);
    const s = await monthSummary(prisma, uid, "2026-12-15");
    expect(s.income).toBe(0);
    expect(s.spent).toBe(0);
  });

  it("A2: ₦8,000 cash purchase lowers cash and raises category spend", async () => {
    await createTransaction(prisma, uid, { type: "expense", txnDate: "2026-12-02", amountMinor: naira(8_000), accountId: cash, splits: [{ categoryId: groceries, amountMinor: naira(8_000) }] });
    expect((await balances()).cash.settled).toBe(naira(12_000));
    const s = await monthSummary(prisma, uid, "2026-12-15");
    expect(s.byCategory[groceries]).toBe(naira(8_000));
  });

  it("A3: split ₦25,000 into 18,000 + 7,000; total stays ₦25,000", async () => {
    await createTransaction(prisma, uid, { type: "expense", txnDate: "2026-12-03", amountMinor: naira(25_000), accountId: bank, splits: [{ categoryId: groceries, amountMinor: naira(18_000) }, { categoryId: household, amountMinor: naira(7_000) }] });
    const s = await monthSummary(prisma, uid, "2026-12-15");
    expect(s.spent).toBe(naira(33_000));
    expect(s.byCategory[household]).toBe(naira(7_000));
  });

  it("rejects splits that don't add up, unknown accounts, and transfers to the same account", async () => {
    await expect(createTransaction(prisma, uid, { type: "expense", txnDate: "2026-12-03", amountMinor: 1000, accountId: bank, splits: [{ categoryId: groceries, amountMinor: 999 }] })).rejects.toThrow(/add up/);
    await expect(createTransaction(prisma, uid, { type: "income", txnDate: "2026-12-03", amountMinor: 1000, accountId: "00000000-0000-4000-8000-000000000000" })).rejects.toThrow(/account not found/);
    await expect(createTransaction(prisma, uid, { type: "transfer", txnDate: "2026-12-03", amountMinor: 1000, accountId: bank, counterpartyAccountId: bank })).rejects.toThrow(/differ/);
    await expect(createTransaction(prisma, uid, { type: "income", txnDate: "2026-12-03", amountMinor: 0, accountId: bank })).rejects.toThrow();
  });

  it("A6: refund linked to the original reduces net category spend; cannot exceed the original", async () => {
    const original = await createTransaction(prisma, uid, { type: "expense", txnDate: "2026-12-04", amountMinor: naira(10_000), accountId: bank, splits: [{ categoryId: groceries, amountMinor: naira(10_000) }] });
    const before = (await monthSummary(prisma, uid, "2026-12-15")).byCategory[groceries]!;
    await createTransaction(prisma, uid, { type: "refund", txnDate: "2026-12-05", amountMinor: naira(2_000), accountId: bank, refundOfId: original.id, splits: [{ categoryId: groceries, amountMinor: naira(2_000) }] });
    expect((await monthSummary(prisma, uid, "2026-12-15")).byCategory[groceries]).toBe(before - naira(2_000));
    await expect(createTransaction(prisma, uid, { type: "refund", txnDate: "2026-12-05", amountMinor: naira(9_000), accountId: bank, refundOfId: original.id, splits: [{ categoryId: groceries, amountMinor: naira(9_000) }] })).rejects.toThrow(/exceed/);
  });

  it("void needs a reason, removes the row from balances, and is audited; cannot be voided twice", async () => {
    const t = await createTransaction(prisma, uid, { type: "income", txnDate: "2026-12-06", amountMinor: naira(50_000), accountId: bank });
    const before = (await balances()).bank.settled;
    await expect(voidTransaction(prisma, uid, t.id, "  ")).rejects.toThrow();
    await voidTransaction(prisma, uid, t.id, "entered twice");
    expect((await balances()).bank.settled).toBe(before - naira(50_000));
    await expect(voidTransaction(prisma, uid, t.id, "again")).rejects.toThrow(/already voided/);
    expect(await prisma.auditLog.count({ where: { entity: "transaction", entityId: t.id } })).toBe(2);
    expect((await listTransactions(prisma, uid)).some((x) => x.id === t.id)).toBe(false);
  });

  it("pending expenses reduce available but not settled balance", async () => {
    const before = await balances();
    await createTransaction(prisma, uid, { type: "expense", status: "pending", txnDate: "2026-12-07", amountMinor: naira(3_000), accountId: bank, splits: [{ categoryId: groceries, amountMinor: naira(3_000) }] });
    const after = await balances();
    expect(after.bank.settled).toBe(before.bank.settled);
    expect(after.bank.available).toBe(before.bank.available - naira(3_000));
  });
});
