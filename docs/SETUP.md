# Setup: Supabase + Vercel

Never paste database passwords or keys into chat, commits or issues. Put them only in Vercel / local `.env` (git-ignored).

## 1. Supabase (you)
1. Create or open the project that will hold finance data (dedicated project recommended; Pro plan recommended for scheduled backups, spec §10.4).
2. **Project Settings → Database → Connection string**. Copy two strings:
   - **Transaction pooler** (port 6543) → `DATABASE_URL`
   - **Direct / Session pooler** (port 5432) → `DIRECT_URL` (used only for migrations)
3. Apply the schema (from your machine, once; repeat after each new migration):
   ```bash
   cp .env.example .env      # fill in DATABASE_URL and DIRECT_URL
   pnpm install
   pnpm db:deploy            # runs prisma migrate deploy
   ```
   This creates all tables **and** the integrity rules (CHECK constraints, split-sum trigger, append-only audit log) from `prisma/migrations/20261202000000_init/migration.sql`.
3a. **Already applied (2 Dec 2026):** the schema and hardening migrations were applied to the `Finance-monitor` Supabase project directly (Supabase migrations `init_finance_schema`, `enable_rls_all_tables`, `revoke_public_function_execute`). So **do not run `pnpm db:deploy` yet**. Instead, tell Prisma those two migrations are already in place (once, from your machine with `.env` filled in):
   ```bash
   pnpm exec prisma migrate resolve --applied 20261202000000_init
   pnpm exec prisma migrate resolve --applied 20261202000001_security_hardening
   ```
   From then on, `pnpm db:deploy` applies only new migrations.
4. **Security hardening in Supabase** — done in migration `20261202000001_security_hardening` (the app talks to Postgres directly through Prisma; it does not use Supabase's public REST API):
   - Database → Tables: for every table, **enable Row Level Security** with no policies. That blocks the anon/public API completely while Prisma (which connects as the `postgres` role) is unaffected.
   - Settings → API: you may disable the Data API entirely.
   - Settings → Database: enforce SSL; enable backups (Pro: daily; consider PITR).

## 2. Vercel (you)
1. Vercel → **Add New → Project → Import** `DARE369/Finance-monitor`.
2. Framework preset: Next.js (auto-detected). `vercel.json` sets install/build commands and region.
3. **Environment variables** (Production + Preview): `DATABASE_URL`, `DIRECT_URL`.
   Later phases add `SESSION_SECRET` and `ENCRYPTION_KEY`; I'll tell you when, with how to generate them.
4. Deploy. Check `https://<your-app>.vercel.app/api/health` → `{"ok":true}`.

Migrations are **not** run automatically on deploy (a bad migration should never ship silently). Run `pnpm db:deploy` yourself, or approve a CI step later.

## 3. Local development
```bash
pnpm install
cp .env.example .env
pnpm dev
```

## 4. Tests
```bash
pnpm test                 # domain unit + property tests (no DB needed)
TEST_DATABASE_URL=postgresql://... pnpm test   # also runs DB integrity tests
```
`TEST_DATABASE_URL` must point to an **empty throwaway database** — the test drops and recreates the `public` schema. Never point it at your real project.
