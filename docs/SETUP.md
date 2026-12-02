# Setup: Supabase + Vercel

Never paste database passwords or keys into chat, commits or issues. Put them only in Vercel / local `.env` (git-ignored).

## 1. Supabase (you)
1. Create or open the project that will hold finance data (dedicated project recommended; Pro plan recommended for scheduled backups, spec §10.4).
2. **Project Settings → Database → Connection string**. Copy two strings:
   - **Transaction pooler** (port 6543) → `DATABASE_URL`
   - **Direct / Session pooler** (port 5432) → `DIRECT_URL` (used only for migrations)
3. Apply the schema (only needed on a fresh/empty database; skip for the current project):
   ```bash
   cp .env.example .env      # fill in DATABASE_URL and DIRECT_URL
   pnpm install
   pnpm db:deploy            # runs prisma migrate deploy
   ```
   This creates all tables **and** the integrity rules (CHECK constraints, split-sum trigger, append-only audit log) from `prisma/migrations/20261202000000_init/migration.sql`.
3a. **Already applied (2 Dec 2026), nothing for you to run.** The schema and hardening migrations are in the `Finance-monitor` Supabase project and are recorded in Prisma's `_prisma_migrations` table, so Prisma treats them as done. Do not re-run them. New migrations are applied by Claude through the Supabase connector (kept in sync with `prisma/migrations/`), or by `pnpm db:deploy` if you ever run commands somewhere with the connection strings.
4. **Security hardening in Supabase** — done in migration `20261202000001_security_hardening` (the app talks to Postgres directly through Prisma; it does not use Supabase's public REST API):
   - Row Level Security is already on for every table, with no policies. That blocks the anon/public API while Prisma (which connects as the `postgres` role) is unaffected.
   - Settings → API: you may disable the Data API entirely.
   - Settings → Database: enforce SSL; enable backups (Pro: daily; consider PITR).

## 2. Vercel (you)
1. Vercel → **Add New → Project → Import** `DARE369/Finance-monitor`.
2. Framework preset: Next.js (auto-detected). `vercel.json` sets install/build commands and region.
3. **Environment variables** (Production + Preview): `DATABASE_URL`, `DIRECT_URL`.
   Later phases add `SESSION_SECRET` and `ENCRYPTION_KEY`; I'll tell you when, with how to generate them.
4. Deploy. Check `https://<your-app>.vercel.app/api/health` → `{"ok":true}`.

Migrations are **not** run automatically on deploy (a bad migration should never ship silently). Run `pnpm db:deploy` yourself, or approve a CI step later.

## 3. Local development (optional; not needed for a cloud-only workflow)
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
