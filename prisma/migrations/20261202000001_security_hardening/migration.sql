-- Security hardening. Mirrors what was applied to Supabase (migrations: enable_rls_all_tables,
-- revoke_public_function_execute). Safe on plain PostgreSQL: role-specific statements are guarded.

-- Pin search_path on trigger functions (Supabase linter 0011).
ALTER FUNCTION check_split_total() SET search_path = public;
ALTER FUNCTION forbid_delete() SET search_path = public;
ALTER FUNCTION forbid_audit_mutation() SET search_path = public;

-- RLS on every table with deliberately NO policies: the app connects with the owning role via Prisma,
-- so the public Supabase API (anon / authenticated) gets no access to financial data.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mfa_secrets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "accounts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "merchants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "transactions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "transaction_splits" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;

REVOKE EXECUTE ON FUNCTION check_split_total() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION forbid_delete() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION forbid_audit_mutation() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated';
  END IF;
END $$;
