-- CreateEnum
CREATE TYPE "LimitKind" AS ENUM ('daily', 'weekly', 'monthly');

-- CreateEnum
CREATE TYPE "OverrideType" AS ENUM ('one_time', 'emergency', 'unapproved');

-- CreateTable
CREATE TABLE "budget_allocations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "category_id" UUID NOT NULL,
    "allocated_minor" BIGINT NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "budget_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spending_limits" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "LimitKind" NOT NULL,
    "amount_minor" BIGINT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spending_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spending_overrides" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "type" "OverrideType" NOT NULL,
    "reason" TEXT NOT NULL,
    "breaches" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spending_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "budget_allocations_user_id_month_category_id_key" ON "budget_allocations"("user_id", "month", "category_id");

-- CreateIndex
CREATE INDEX "spending_limits_user_id_kind_created_at_idx" ON "spending_limits"("user_id", "kind", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "spending_overrides_transaction_id_key" ON "spending_overrides"("transaction_id");

-- AddForeignKey
ALTER TABLE "budget_allocations" ADD CONSTRAINT "budget_allocations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "budget_allocations" ADD CONSTRAINT "budget_allocations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spending_limits" ADD CONSTRAINT "spending_limits_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spending_overrides" ADD CONSTRAINT "spending_overrides_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integrity rules
ALTER TABLE "budget_allocations" ADD CONSTRAINT "budget_allocations_nonneg" CHECK ("allocated_minor" >= 0);
ALTER TABLE "budget_allocations" ADD CONSTRAINT "budget_allocations_month_first" CHECK (EXTRACT(DAY FROM "month") = 1);
ALTER TABLE "spending_limits" ADD CONSTRAINT "spending_limits_positive" CHECK ("amount_minor" IS NULL OR "amount_minor" > 0);
ALTER TABLE "spending_overrides" ADD CONSTRAINT "spending_overrides_reason_not_blank" CHECK (length(btrim("reason")) > 0);

-- Same lock-down as the other tables: RLS on, no policies, no anon/authenticated access.
ALTER TABLE "budget_allocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spending_limits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "spending_overrides" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON TABLE budget_allocations, spending_limits, spending_overrides FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON TABLE budget_allocations, spending_limits, spending_overrides FROM authenticated';
  END IF;
END $$;
