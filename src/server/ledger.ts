/**
 * Ledger service: all financial writes happen here, inside one DB transaction each, with an audit entry.
 * The domain layer (src/domain) does the maths; this file only loads/stores rows.
 */
import { z } from "zod";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { accountBalances, netWorth, type AccountMeta, type Balances, type LedgerTx } from "@/domain/ledger/effect";
import { summarisePeriod, type PeriodSummary, type SummaryTx } from "@/domain/ledger/summary";
import { monthOf, type PlainDate } from "@/domain/dates/dates";
import { assertKobo, sum, type Kobo } from "@/domain/money/money";

type Db = PrismaClient | Prisma.TransactionClient;

export class LedgerInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LedgerInputError";
  }
}

// ---------- helpers ----------
const num = (b: bigint | number): Kobo => assertKobo(Number(b));
const toDate = (d: PlainDate) => new Date(`${d}T00:00:00.000Z`);
const fromDate = (d: Date): PlainDate => d.toISOString().slice(0, 10);
const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(s)), "invalid date");
const kobo = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const ACCOUNT_CLASS = { bank: "asset", cash: "asset", savings: "asset", wallet: "asset", credit: "liability", loan: "liability" } as const;

async function audit(tx: Db, action: string, entity: string, entityId: string, before: unknown, after: unknown, reason?: string) {
  await tx.auditLog.create({
    data: {
      actor: "owner",
      action,
      entity,
      entityId,
      before: (before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (after ?? undefined) as Prisma.InputJsonValue | undefined,
      reason,
    },
  });
}

// ---------- accounts ----------
export const accountInput = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(["bank", "cash", "savings", "wallet", "credit", "loan"]),
  openingBalanceMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  openingBalanceDate: plainDate,
  isLiquid: z.boolean().optional(),
  isProtected: z.boolean().optional(),
});
export type AccountInput = z.infer<typeof accountInput>;

export async function createAccount(client: PrismaClient, userId: string, raw: AccountInput) {
  const input = accountInput.parse(raw);
  return client.$transaction(async (tx) => {
    const isAsset = ACCOUNT_CLASS[input.type] === "asset";
    const row = await tx.account.create({
      data: {
        userId,
        name: input.name,
        type: input.type,
        class: ACCOUNT_CLASS[input.type],
        openingBalanceMinor: BigInt(input.openingBalanceMinor),
        openingBalanceDate: toDate(input.openingBalanceDate),
        isLiquid: input.isLiquid ?? (isAsset && input.type !== "savings"),
        isProtected: input.isProtected ?? false,
      },
    });
    await audit(tx, "account.create", "account", row.id, null, { name: row.name, type: row.type });
    return row;
  });
}

export interface AccountWithBalance {
  id: string;
  name: string;
  type: string;
  class: "asset" | "liability";
  isActive: boolean;
  balances: Balances;
}

async function loadLedger(db: Db, userId: string) {
  const [accounts, txs] = await Promise.all([
    db.account.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    db.transaction.findMany({
      where: { userId, voidedAt: null },
      include: { splits: true },
      orderBy: [{ txnDate: "desc" }, { recordedAt: "desc" }],
    }),
  ]);
  const metas: AccountMeta[] = accounts.map((a) => ({
    id: a.id,
    class: a.class,
    openingBalanceMinor: num(a.openingBalanceMinor),
    openingBalanceDate: fromDate(a.openingBalanceDate),
  }));
  const ledger: LedgerTx[] = txs.map((t) => ({
    id: t.id,
    type: t.type,
    status: t.status,
    txnDate: fromDate(t.txnDate),
    amountMinor: num(t.amountMinor),
    accountId: t.accountId,
    counterpartyAccountId: t.counterpartyAccountId,
    direction: t.direction,
    principalMinor: t.principalMinor === null ? null : num(t.principalMinor),
    voided: false,
  }));
  return { accounts, metas, txs, ledger };
}

export async function listAccountsWithBalances(client: PrismaClient, userId: string): Promise<{ accounts: AccountWithBalance[]; netWorth: Kobo }> {
  const { accounts, metas, ledger } = await loadLedger(client, userId);
  return {
    accounts: accounts.map((a, i) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      class: a.class,
      isActive: a.isActive,
      balances: accountBalances(metas[i]!, ledger),
    })),
    netWorth: netWorth(metas, ledger),
  };
}

// ---------- transactions ----------
const split = z.object({ categoryId: z.string().uuid(), amountMinor: kobo });
const base = { txnDate: plainDate, amountMinor: kobo, accountId: z.string().uuid(), description: z.string().trim().max(200).optional(), status: z.enum(["pending", "settled"]).default("settled") };

export const transactionInput = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("income") }),
  z.object({ ...base, type: z.literal("expense"), splits: z.array(split).min(1) }),
  z.object({ ...base, type: z.literal("transfer"), counterpartyAccountId: z.string().uuid() }),
  z.object({ ...base, type: z.literal("refund"), splits: z.array(split).min(1), refundOfId: z.string().uuid().optional() }),
]);
export type TransactionInput = z.input<typeof transactionInput>;

export async function createTransaction(client: PrismaClient, userId: string, raw: TransactionInput) {
  const input = transactionInput.parse(raw);
  return client.$transaction(async (tx) => {
    const accountIds = [input.accountId, ...(input.type === "transfer" ? [input.counterpartyAccountId] : [])];
    const owned = await tx.account.findMany({ where: { userId, id: { in: accountIds }, isActive: true } });
    if (owned.length !== new Set(accountIds).size) throw new LedgerInputError("account not found or inactive");
    if (input.type === "transfer" && input.accountId === input.counterpartyAccountId) {
      throw new LedgerInputError("source and destination accounts must differ");
    }

    let splits: { categoryId: string; amountMinor: Kobo }[] = [];
    if (input.type === "expense" || input.type === "refund") {
      splits = input.splits;
      if (sum(splits.map((s) => s.amountMinor)) !== input.amountMinor) {
        throw new LedgerInputError("splits must add up to the transaction amount");
      }
      const cats = await tx.category.count({ where: { userId, id: { in: splits.map((s) => s.categoryId) } } });
      if (cats !== new Set(splits.map((s) => s.categoryId)).size) throw new LedgerInputError("category not found");
    }

    if (input.type === "refund" && input.refundOfId) {
      const original = await tx.transaction.findFirst({ where: { id: input.refundOfId, userId, type: "expense", voidedAt: null } });
      if (!original) throw new LedgerInputError("original expense not found");
      const prior = await tx.transaction.aggregate({
        _sum: { amountMinor: true },
        where: { refundOfId: original.id, type: "refund", voidedAt: null },
      });
      if (num(prior._sum.amountMinor ?? 0n) + input.amountMinor > num(original.amountMinor)) {
        throw new LedgerInputError("refunds cannot exceed the original expense");
      }
    }

    const row = await tx.transaction.create({
      data: {
        userId,
        txnDate: toDate(input.txnDate),
        type: input.type,
        status: input.status,
        amountMinor: BigInt(input.amountMinor),
        accountId: input.accountId,
        counterpartyAccountId: input.type === "transfer" ? input.counterpartyAccountId : null,
        refundOfId: input.type === "refund" ? (input.refundOfId ?? null) : null,
        description: input.description || null,
        source: "manual",
        splits: splits.length
          ? { create: splits.map((s) => ({ categoryId: s.categoryId, amountMinor: BigInt(s.amountMinor) })) }
          : undefined,
      },
    });
    await audit(tx, "transaction.create", "transaction", row.id, null, {
      type: row.type,
      amountMinor: input.amountMinor,
      txnDate: input.txnDate,
      accountId: input.accountId,
    });
    return row;
  });
}

export async function voidTransaction(client: PrismaClient, userId: string, id: string, reason: string) {
  const why = z.string().trim().min(1, "a reason is required").max(200).parse(reason);
  return client.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({ where: { id, userId } });
    if (!existing) throw new LedgerInputError("transaction not found");
    if (existing.voidedAt) throw new LedgerInputError("transaction is already voided");
    const row = await tx.transaction.update({ where: { id }, data: { voidedAt: new Date(), voidReason: why } });
    await audit(tx, "transaction.void", "transaction", id, { voided: false }, { voided: true }, why);
    return row;
  });
}

export interface TransactionRow {
  id: string;
  txnDate: PlainDate;
  type: string;
  status: string;
  amountMinor: Kobo;
  description: string | null;
  accountName: string;
  counterpartyName: string | null;
  categories: string[];
}

export async function listTransactions(client: PrismaClient, userId: string, limit = 100): Promise<TransactionRow[]> {
  const rows = await client.transaction.findMany({
    where: { userId, voidedAt: null },
    include: { account: true, counterparty: true, splits: { include: { category: true } } },
    orderBy: [{ txnDate: "desc" }, { recordedAt: "desc" }],
    take: limit,
  });
  return rows.map((t) => ({
    id: t.id,
    txnDate: fromDate(t.txnDate),
    type: t.type,
    status: t.status,
    amountMinor: num(t.amountMinor),
    description: t.description,
    accountName: t.account.name,
    counterpartyName: t.counterparty?.name ?? null,
    categories: t.splits.map((s) => s.category.name),
  }));
}

export async function monthSummary(client: PrismaClient, userId: string, today: PlainDate): Promise<PeriodSummary> {
  const { start, end } = monthOf(today);
  const txs = await client.transaction.findMany({
    where: { userId, voidedAt: null, txnDate: { gte: toDate(start), lte: toDate(end) } },
    include: { splits: true },
  });
  const rows: SummaryTx[] = txs.map((t) => ({
    type: t.type,
    status: t.status,
    txnDate: fromDate(t.txnDate),
    amountMinor: num(t.amountMinor),
    voided: false,
    splits: t.splits.map((s) => ({ categoryId: s.categoryId, amountMinor: num(s.amountMinor), component: s.component })),
  }));
  return summarisePeriod(rows, start, end);
}
