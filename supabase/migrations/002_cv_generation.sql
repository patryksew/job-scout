-- Job-Scout migration 002: Offer full description storage + tailored CV (.docx) caching.
-- Run this once in the Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)
-- after 001_initial_schema.sql. Safe to re-run (idempotent).

-- 1. Store full job description on offers + lightweight generated flag for list queries.
ALTER TABLE public.offers
    ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.offers
    ADD COLUMN IF NOT EXISTS has_description BOOLEAN
    GENERATED ALWAYS AS (description IS NOT NULL AND btrim(description) <> '') STORED;

GRANT SELECT ON public.offers TO authenticated;

-- 2. Metadata cache of generated tailored CVs (one latest version per offer).
CREATE TABLE IF NOT EXISTS public.generated_cvs (
    offer_id BIGINT PRIMARY KEY REFERENCES public.offers (id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'pl' CHECK (language IN ('pl', 'en')),
    model TEXT,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

REVOKE ALL ON public.generated_cvs FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.generated_cvs TO authenticated;
GRANT ALL ON public.generated_cvs TO service_role;

ALTER TABLE public.generated_cvs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_manage_generated_cvs" ON public.generated_cvs;
CREATE POLICY "owner_manage_generated_cvs"
    ON public.generated_cvs
    FOR ALL
    TO authenticated
    USING ((SELECT public.is_owner()))
    WITH CHECK ((SELECT public.is_owner()));

-- 3. Private Supabase Storage bucket for generated .docx files.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'generated-cvs',
    'generated-cvs',
    FALSE,
    10485760,
    ARRAY['application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4. Owner-only Storage RLS policies for bucket `generated-cvs`.
DROP POLICY IF EXISTS "owner_read_generated_cvs_storage" ON storage.objects;
CREATE POLICY "owner_read_generated_cvs_storage"
    ON storage.objects
    FOR SELECT
    TO authenticated
    USING (
        bucket_id = 'generated-cvs'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_insert_generated_cvs_storage" ON storage.objects;
CREATE POLICY "owner_insert_generated_cvs_storage"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'generated-cvs'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_update_generated_cvs_storage" ON storage.objects;
CREATE POLICY "owner_update_generated_cvs_storage"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'generated-cvs'
        AND (SELECT public.is_owner())
    )
    WITH CHECK (
        bucket_id = 'generated-cvs'
        AND (SELECT public.is_owner())
    );

DROP POLICY IF EXISTS "owner_delete_generated_cvs_storage" ON storage.objects;
CREATE POLICY "owner_delete_generated_cvs_storage"
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'generated-cvs'
        AND (SELECT public.is_owner())
    );
