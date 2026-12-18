-- Job-Scout migration 003: Owner-editable configuration stored in Supabase
-- (profile.yaml, base_cv.md, cv_system_prompt.md, and base_cv.docx in private Storage).
-- Run this once in the Supabase SQL Editor after 001_initial_schema.sql and 002_cv_generation.sql.
-- Safe to re-run (idempotent).

-- 1. Single-row owner configuration table (owner-only RLS; scanner uses service_role).
CREATE TABLE IF NOT EXISTS public.owner_config (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    profile_yaml TEXT,
    base_cv_md TEXT,
    cv_system_prompt TEXT,
    docx_storage_path TEXT,
    docx_file_name TEXT,
    docx_updated_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

REVOKE ALL ON public.owner_config FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.owner_config TO authenticated;
GRANT ALL ON public.owner_config TO service_role;

ALTER TABLE public.owner_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_manage_owner_config" ON public.owner_config;
CREATE POLICY "owner_manage_owner_config"
    ON public.owner_config
    FOR ALL
    TO authenticated
    USING ((SELECT public.is_owner()))
    WITH CHECK ((SELECT public.is_owner()));

-- 2. Private Supabase Storage bucket for owner baseline assets (base_cv.docx).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'owner-assets',
    'owner-assets',
    FALSE,
    10485760,
    ARRAY['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Owner-only Storage RLS policies for bucket `owner-assets`.
DROP POLICY IF EXISTS "owner_read_owner_assets_storage" ON storage.objects;
CREATE POLICY "owner_read_owner_assets_storage"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'owner-assets'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_insert_owner_assets_storage" ON storage.objects;
CREATE POLICY "owner_insert_owner_assets_storage"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'owner-assets'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_update_owner_assets_storage" ON storage.objects;
CREATE POLICY "owner_update_owner_assets_storage"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'owner-assets'
        AND (SELECT public.is_owner())
    )
    WITH CHECK (
        bucket_id = 'owner-assets'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_delete_owner_assets_storage" ON storage.objects;
CREATE POLICY "owner_delete_owner_assets_storage"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'owner-assets'
        AND (SELECT public.is_owner())
    );
