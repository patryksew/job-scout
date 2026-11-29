-- Job-Scout: owner-only access hardening.
-- Run this in the Supabase SQL Editor AFTER 001_initial_schema.sql (idempotent, safe to re-run).
--
-- Why: 001 granted access to *any* authenticated user. Supabase public signups are ON by
-- default and the anon key is public (it ships in the browser bundle), so a forgotten
-- "Allow new users to sign up" toggle would let anyone register and read all data.
-- After this migration only the single user registered in private.app_owner has access.
-- Fail-closed: until you register yourself as owner (step at the bottom), nobody has access.

-- 1. Private schema (NOT exposed via the Supabase Data API) holding the owner's user id.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS private.app_owner (
    user_id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
    -- Guarantees at most one owner row.
    singleton BOOLEAN NOT NULL DEFAULT TRUE UNIQUE CHECK (singleton)
);
REVOKE ALL ON private.app_owner FROM PUBLIC;
REVOKE ALL ON private.app_owner FROM anon, authenticated;

-- 2. Owner check used by RLS policies and by the web app (supabase.rpc('is_owner')).
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM private.app_owner WHERE user_id = (SELECT auth.uid())
    );
$$;
REVOKE ALL ON FUNCTION public.is_owner() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated;

-- 3. Replace "any authenticated user" policies with owner-only policies.
DROP POLICY IF EXISTS "authenticated_read_offers" ON public.offers;
DROP POLICY IF EXISTS "authenticated_update_offer_status" ON public.offers;
DROP POLICY IF EXISTS "authenticated_read_scan_runs" ON public.scan_runs;

DROP POLICY IF EXISTS "owner_read_offers" ON public.offers;
CREATE POLICY "owner_read_offers"
    ON public.offers
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_owner()));

DROP POLICY IF EXISTS "owner_update_offer_status" ON public.offers;
CREATE POLICY "owner_update_offer_status"
    ON public.offers
    FOR UPDATE
    TO authenticated
    USING ((SELECT public.is_owner()))
    WITH CHECK (
        (SELECT public.is_owner())
        AND user_status IN ('new', 'saved', 'applied', 'hidden')
    );

DROP POLICY IF EXISTS "owner_read_scan_runs" ON public.scan_runs;
CREATE POLICY "owner_read_scan_runs"
    ON public.scan_runs
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_owner()));

-- 4. Future tables/sequences/functions created in `public` (by the role running this
--    script) do NOT automatically become accessible to anon/authenticated.
--    Grant access explicitly and enable RLS whenever you add a new table.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- 5. ONE-TIME STEP: register yourself as the owner (replace the e-mail and run separately):
--
--   INSERT INTO private.app_owner (user_id)
--   SELECT id FROM auth.users WHERE email = 'twoj@email.pl'
--   ON CONFLICT DO NOTHING;
--
-- Verify:  SELECT * FROM private.app_owner;   -- exactly one row with your user id
