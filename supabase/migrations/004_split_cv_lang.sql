-- Job-Scout migration 004: Split owner base CV assets into separate PL and EN files.
-- Run this once in the Supabase SQL Editor after 003_owner_config.sql.
-- Safe to re-run (idempotent).

ALTER TABLE public.owner_config
    ADD COLUMN IF NOT EXISTS base_cv_pl_md TEXT,
    ADD COLUMN IF NOT EXISTS base_cv_en_md TEXT,
    ADD COLUMN IF NOT EXISTS docx_pl_storage_path TEXT,
    ADD COLUMN IF NOT EXISTS docx_pl_file_name TEXT,
    ADD COLUMN IF NOT EXISTS docx_pl_updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS docx_en_storage_path TEXT,
    ADD COLUMN IF NOT EXISTS docx_en_file_name TEXT,
    ADD COLUMN IF NOT EXISTS docx_en_updated_at TIMESTAMPTZ;

-- One-time copy from legacy single-file columns into PL slots if PL slots are still empty.
UPDATE public.owner_config
SET
    base_cv_pl_md = COALESCE(base_cv_pl_md, base_cv_md),
    docx_pl_storage_path = COALESCE(docx_pl_storage_path, docx_storage_path),
    docx_pl_file_name = COALESCE(docx_pl_file_name, docx_file_name),
    docx_pl_updated_at = COALESCE(docx_pl_updated_at, docx_updated_at)
WHERE
    (base_cv_pl_md IS NULL AND base_cv_md IS NOT NULL)
    OR (docx_pl_storage_path IS NULL AND docx_storage_path IS NOT NULL);
