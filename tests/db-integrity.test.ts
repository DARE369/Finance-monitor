/**
 * DB integrity tests (docs/01-schema.md "Integrity rules"). Requires an EMPTY PostgreSQL database:
 *   TEST_DATABASE_URL=postgresql://... pnpm test
 * Skipped when TEST_DATABASE_URL is unset. The test DROPS and recreates the `public` schema.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("database integrity rules", () => {
  const client = new pg.Client({ connectionString: url });
  let userId = "";
  let bank = "";
  let cash = "";
  let food = "";

  beforeAll(async () => {
    await client.connect();
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    const dir = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
    for (const name of readdirSync(dir).filter((n) => /^\d{14}_/.test(n)).sort()) {
      await client.query(readFileSync(`${dir}${name}/migration.sql`, "utf8"));
    }
    userId = (
      await client.query(`INSERT INTO users (id, email, password_hash, display_name) VALUES (gen_random_uuid(), 'o@x.test', 'h', 'Owner') RETURNING id`)
    ).rows[0].id;
    const acc = async (name: string, type: string, cls: string) =>
      (
        await client.query(
          `INSERT INTO accounts (id, user_id, name, type, class, opening_balance_minor, opening_balance_date)
           VALUES (gen_random_uuid(), $1, $2, $3, $4, 0, '2026-06-01') RETURNING id`,
          [userId, name, type, cls],
        )
      ).rows[0].id as string;
    bank = await acc("Bank", "bank", "asset");
    cash = await acc("Cash", "cash", "asset");
    food = (
      await client.query(`INSERT INTO categories (id, user_id, name, kind) VALUES (gen_random_uuid(), $1, 'Food', 'essential') RETURNING id`, [userId])
    ).rows[0].id;
  });

  afterAll(async () => {
    await client.end();
  });

  async function inTx(fn: () => Promise<void>) {
    await client.query("BEGIN");
    try {
      await fn();
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    }
  }

  const insertTx = async (type: string, amount: number, extra: Record<string, unknown> = {}) =>
    (
      await client.query(
        `INSERT INTO transactions (id, user_id, txn_date, type, amount_minor, account_id, counterparty_account_id, direction)
         VALUES (gen_random_uuid(), $1, '2026-12-01', $2::"TxType", $3, $4, $5, $6::"Flow") RETURNING id`,
        [userId, type, amount, extra.account ?? bank, extra.counterparty ?? null, extra.direction ?? null],
      )
    ).rows[0].id as string;
  const insertSplit = (txId: string, amount: number) =>
    client.query(
      `INSERT INTO transaction_splits (id, transaction_id, category_id, amount_minor) VALUES (gen_random_uuid(), $1, $2, $3)`,
      [txId, food, amount],
    );

  it("accepts an expense whose splits sum to its amount", async () => {
    await inTx(async () => {
      const id = await insertTx("expense", 2_500_000);
      await insertSplit(id, 1_800_000);
      await insertSplit(id, 700_000);
    });
  });

  it("rejects an expense whose splits do not sum to its amount (at commit)", async () => {
    await expect(
      inTx(async () => {
        const id = await insertTx("expense", 2_500_000);
        await insertSplit(id, 1_800_000);
      }),
    ).rejects.toThrow(/splits .* must sum/);
  });

  it("rejects an expense with no splits", async () => {
    await expect(inTx(async () => void (await insertTx("expense", 100)))).rejects.toThrow(/must sum/);
  });

  it("rejects editing a split so the total no longer matches", async () => {
    let id = "";
    await inTx(async () => {
      id = await insertTx("expense", 1000);
      await insertSplit(id, 1000);
    });
    await expect(inTx(async () => void (await client.query(`UPDATE transaction_splits SET amount_minor = 999 WHERE transaction_id = $1`, [id])))).rejects.toThrow(/must sum/);
  });

  it("allows a transfer without splits", async () => {
    await inTx(async () => void (await insertTx("transfer", 2_000_000, { counterparty: cash })));
  });

  it("rejects non-positive amounts", async () => {
    await expect(insertTx("income", 0)).rejects.toThrow(/amount_positive/);
    await expect(insertTx("income", -5)).rejects.toThrow(/amount_positive/);
  });

  it("rejects a transfer with no or identical counterparty", async () => {
    await expect(insertTx("transfer", 100)).rejects.toThrow(/transfer_counterparty/);
    await expect(insertTx("transfer", 100, { counterparty: bank })).rejects.toThrow(/transfer_counterparty/);
  });

  it("requires direction for adjustments only", async () => {
    await expect(insertTx("adjustment", 100)).rejects.toThrow(/adjustment_direction/);
    await expect(insertTx("income", 100, { direction: "in" })).rejects.toThrow(/adjustment_direction/);
    await insertTx("adjustment", 100, { direction: "out" });
  });

  it("forbids hard deletes of transactions", async () => {
    const id = await insertTx("income", 100);
    await expect(client.query(`DELETE FROM transactions WHERE id = $1`, [id])).rejects.toThrow(/cannot be deleted/);
  });

  it("requires a reason when voiding", async () => {
    const id = await insertTx("income", 100);
    await expect(client.query(`UPDATE transactions SET voided_at = now() WHERE id = $1`, [id])).rejects.toThrow(/void_has_reason/);
    await client.query(`UPDATE transactions SET voided_at = now(), void_reason = 'entered twice' WHERE id = $1`, [id]);
  });

  it("makes audit_logs append-only", async () => {
    await client.query(`INSERT INTO audit_logs (id, actor, action, entity) VALUES (gen_random_uuid(), 'owner', 'test', 'x')`);
    await expect(client.query(`UPDATE audit_logs SET action = 'tampered'`)).rejects.toThrow(/append-only/);
    await expect(client.query(`DELETE FROM audit_logs`)).rejects.toThrow(/append-only/);
    await expect(client.query(`TRUNCATE audit_logs`)).rejects.toThrow(/append-only/);
  });

  it("allows only one user row (single owner, D23)", async () => {
    await expect(
      client.query(`INSERT INTO users (id, email, password_hash, display_name) VALUES (gen_random_uuid(), 'b@x.test', 'h', 'B')`),
    ).rejects.toThrow(/singleton/);
  });

  it("keeps account class consistent with type", async () => {
    await expect(
      client.query(
        `INSERT INTO accounts (id, user_id, name, type, class, opening_balance_minor, opening_balance_date)
         VALUES (gen_random_uuid(), $1, 'Bad', 'loan', 'asset', 0, '2026-06-01')`,
        [userId],
      ),
    ).rejects.toThrow(/class_matches_type/);
  });

  it("rejects non-NGN currencies for now (D22)", async () => {
    await expect(
      client.query(`INSERT INTO transactions (id, user_id, txn_date, type, amount_minor, currency, account_id) VALUES (gen_random_uuid(), $1, '2026-12-01', 'income', 100, 'USD', $2)`, [userId, bank]),
    ).rejects.toThrow(/currency_ngn/);
  });
});
