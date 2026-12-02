-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('bank', 'cash', 'savings', 'wallet', 'credit', 'loan');

-- CreateEnum
CREATE TYPE "AccountClass" AS ENUM ('asset', 'liability');

-- CreateEnum
CREATE TYPE "CategoryKind" AS ENUM ('essential', 'discretionary', 'savings', 'obligation');

-- CreateEnum
CREATE TYPE "TxType" AS ENUM ('income', 'expense', 'transfer', 'refund', 'repayment', 'contribution', 'adjustment');

-- CreateEnum
CREATE TYPE "TxStatus" AS ENUM ('pending', 'settled', 'reviewed');

-- CreateEnum
CREATE TYPE "TxSource" AS ENUM ('manual', 'import');

-- CreateEnum
CREATE TYPE "Flow" AS ENUM ('in', 'out');

-- CreateEnum
CREATE TYPE "SplitComponent" AS ENUM ('none', 'principal', 'interest', 'fee');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Lagos',
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mfa_secrets" (
    "user_id" UUID NOT NULL,
    "secret_encrypted" TEXT NOT NULL,
    "recovery_codes_hash" TEXT[],
    "enabled_at" TIMESTAMPTZ,

    CONSTRAINT "mfa_secrets_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "user_id" UUID NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'system',
    "payday_day" INTEGER,
    "default_account_id" UUID,
    "warn_thresholds" INTEGER[] DEFAULT ARRAY[50, 80, 100]::INTEGER[],
    "strict_mode" BOOLEAN NOT NULL DEFAULT true,
    "onboarding_completed_at" TIMESTAMPTZ,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "class" "AccountClass" NOT NULL,
    "opening_balance_minor" BIGINT NOT NULL,
    "opening_balance_date" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'NGN',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_liquid" BOOLEAN NOT NULL DEFAULT true,
    "is_protected" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "kind" "CategoryKind" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "system_key" TEXT,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchants" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalised_name" TEXT NOT NULL,
    "default_category_id" UUID,

    CONSTRAINT "merchants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "txn_date" DATE NOT NULL,
    "recorded_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" "TxType" NOT NULL,
    "status" "TxStatus" NOT NULL DEFAULT 'settled',
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'NGN',
    "account_id" UUID NOT NULL,
    "counterparty_account_id" UUID,
    "direction" "Flow",
    "principal_minor" BIGINT,
    "merchant_id" UUID,
    "description" TEXT,
    "payment_method" TEXT,
    "tags" TEXT[],
    "notes" TEXT,
    "refund_of_id" UUID,
    "reversal_of_id" UUID,
    "is_summary" BOOLEAN NOT NULL DEFAULT false,
    "voided_at" TIMESTAMPTZ,
    "void_reason" TEXT,
    "source" "TxSource" NOT NULL DEFAULT 'manual',

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_splits" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "component" "SplitComponent" NOT NULL DEFAULT 'none',

    CONSTRAINT "transaction_splits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_singleton_key" ON "users"("singleton");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_user_id_name_key" ON "accounts"("user_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "categories_user_id_parent_id_name_key" ON "categories"("user_id", "parent_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "categories_user_id_system_key_key" ON "categories"("user_id", "system_key");

-- CreateIndex
CREATE UNIQUE INDEX "merchants_user_id_normalised_name_key" ON "merchants"("user_id", "normalised_name");

-- CreateIndex
CREATE INDEX "transactions_account_id_txn_date_idx" ON "transactions"("account_id", "txn_date");

-- CreateIndex
CREATE INDEX "transactions_txn_date_idx" ON "transactions"("txn_date");

-- CreateIndex
CREATE INDEX "transactions_type_txn_date_idx" ON "transactions"("type", "txn_date");

-- CreateIndex
CREATE INDEX "transactions_merchant_id_idx" ON "transactions"("merchant_id");

-- CreateIndex
CREATE INDEX "transaction_splits_transaction_id_idx" ON "transaction_splits"("transaction_id");

-- CreateIndex
CREATE INDEX "transaction_splits_category_id_idx" ON "transaction_splits"("category_id");

-- CreateIndex
CREATE INDEX "audit_logs_entity_entity_id_idx" ON "audit_logs"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- AddForeignKey
ALTER TABLE "mfa_secrets" ADD CONSTRAINT "mfa_secrets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchants" ADD CONSTRAINT "merchants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_counterparty_account_id_fkey" FOREIGN KEY ("counterparty_account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_refund_of_id_fkey" FOREIGN KEY ("refund_of_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_splits" ADD CONSTRAINT "transaction_splits_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_splits" ADD CONSTRAINT "transaction_splits_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Integrity rules that Prisma cannot express (docs/01-schema.md "Integrity rules")
-- ============================================================================

-- Money is positive integer kobo; direction comes from `type` (never from a sign).
ALTER TABLE "transactions"
  ADD CONSTRAINT "transactions_amount_positive" CHECK ("amount_minor" > 0),
  ADD CONSTRAINT "transactions_currency_ngn" CHECK ("currency" = 'NGN'),       -- D22: lift to add currencies
  ADD CONSTRAINT "transactions_transfer_counterparty" CHECK (
    ("type" = 'transfer' AND "counterparty_account_id" IS NOT NULL AND "counterparty_account_id" <> "account_id")
    OR "type" <> 'transfer'
  ),
  ADD CONSTRAINT "transactions_repayment_counterparty" CHECK (
    "type" <> 'repayment' OR "counterparty_account_id" IS NOT NULL
  ),
  ADD CONSTRAINT "transactions_adjustment_direction" CHECK (
    ("type" = 'adjustment' AND "direction" IS NOT NULL) OR ("type" <> 'adjustment' AND "direction" IS NULL)
  ),
  ADD CONSTRAINT "transactions_principal_range" CHECK (
    "principal_minor" IS NULL OR ("type" = 'repayment' AND "principal_minor" >= 0 AND "principal_minor" <= "amount_minor")
  ),
  ADD CONSTRAINT "transactions_void_has_reason" CHECK ("voided_at" IS NULL OR "void_reason" IS NOT NULL);

ALTER TABLE "transaction_splits"
  ADD CONSTRAINT "transaction_splits_amount_positive" CHECK ("amount_minor" > 0);

ALTER TABLE "accounts"
  ADD CONSTRAINT "accounts_currency_ngn" CHECK ("currency" = 'NGN'),
  ADD CONSTRAINT "accounts_class_matches_type" CHECK (
    ("type" IN ('credit', 'loan') AND "class" = 'liability') OR ("type" NOT IN ('credit', 'loan') AND "class" = 'asset')
  );

ALTER TABLE "settings"
  ADD CONSTRAINT "settings_payday_range" CHECK ("payday_day" IS NULL OR ("payday_day" BETWEEN 1 AND 31)),
  ADD CONSTRAINT "settings_theme_valid" CHECK ("theme" IN ('system', 'light', 'dark'));

-- Splits must sum exactly to the parent amount for expense / refund / repayment (D2, spec §5.2).
-- Deferred so that a transaction and its splits can be inserted in any order inside one DB transaction.
CREATE OR REPLACE FUNCTION check_split_total() RETURNS trigger AS $$
DECLARE
  tx_id uuid;
  tx_type "TxType";
  tx_amount bigint;
  split_total bigint;
BEGIN
  IF TG_TABLE_NAME = 'transactions' THEN
    tx_id := NEW."id";
  ELSIF TG_OP = 'DELETE' THEN
    tx_id := OLD."transaction_id";
  ELSE
    tx_id := NEW."transaction_id";
  END IF;
  SELECT "type", "amount_minor" INTO tx_type, tx_amount FROM "transactions" WHERE "id" = tx_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF tx_type IN ('expense', 'refund', 'repayment') THEN
    SELECT COALESCE(SUM("amount_minor"), 0) INTO split_total FROM "transaction_splits" WHERE "transaction_id" = tx_id;
    IF split_total <> tx_amount THEN
      RAISE EXCEPTION 'splits (%) must sum to transaction amount (%) for transaction %', split_total, tx_amount, tx_id
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "transactions_split_total"
  AFTER INSERT OR UPDATE OF "amount_minor", "type" ON "transactions"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_split_total();

CREATE CONSTRAINT TRIGGER "transaction_splits_split_total"
  AFTER INSERT OR UPDATE OR DELETE ON "transaction_splits"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_split_total();

-- Financial rows are never hard-deleted through the app (void / reverse instead).
CREATE OR REPLACE FUNCTION forbid_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be deleted; void or reverse instead', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "transactions_no_delete" BEFORE DELETE ON "transactions" FOR EACH ROW EXECUTE FUNCTION forbid_delete();

-- Audit log is append-only.
CREATE OR REPLACE FUNCTION forbid_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "audit_logs_append_only" BEFORE UPDATE OR DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION forbid_audit_mutation();
CREATE TRIGGER "audit_logs_no_truncate" BEFORE TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION forbid_audit_mutation();
