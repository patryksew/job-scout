import type { SupabaseClient } from "@supabase/supabase-js";
import type { CvFeatureStatus } from "@/lib/types";
import { CvConfigError } from "./github";
import type { CvLanguage } from "./types";

export const OWNER_ASSETS_BUCKET = "owner-assets";

export function ownerDocxStoragePath(language: CvLanguage): string {
  return language === "en" ? "base_cv_en.docx" : "base_cv_pl.docx";
}

export interface OwnerConfigRow {
  profile_yaml: string | null;
  base_cv_pl_md: string | null;
  base_cv_en_md: string | null;
  cv_system_prompt: string | null;
  docx_pl_storage_path: string | null;
  docx_pl_file_name: string | null;
  docx_pl_updated_at: string | null;
  docx_en_storage_path: string | null;
  docx_en_file_name: string | null;
  docx_en_updated_at: string | null;
  updated_at: string | null;
}

export async function readOwnerConfig(
  supabase: SupabaseClient
): Promise<OwnerConfigRow | null> {
  const { data, error } = await supabase
    .from("owner_config")
    .select(
      [
        "profile_yaml",
        "base_cv_pl_md",
        "base_cv_en_md",
        "cv_system_prompt",
        "docx_pl_storage_path",
        "docx_pl_file_name",
        "docx_pl_updated_at",
        "docx_en_storage_path",
        "docx_en_file_name",
        "docx_en_updated_at",
        "updated_at",
      ].join(",")
    )
    .limit(1)
    .maybeSingle<OwnerConfigRow>();

  if (error) {
    console.error("readOwnerConfig failed:", error.message);
    throw new CvConfigError(
      "Nie udało się odczytać tabeli owner_config w Supabase. Upewnij się, że migracje 003_owner_config.sql oraz 004_split_cv_lang.sql zostały uruchomione.",
      503
    );
  }
  return data ?? null;
}

export async function downloadOwnerDocxFromStorage(
  supabase: SupabaseClient,
  storagePath: string,
  language: CvLanguage
): Promise<Buffer> {
  const label = language === "en" ? "base_cv_en.docx" : "base_cv_pl.docx";
  const { data: blob, error } = await supabase.storage
    .from(OWNER_ASSETS_BUCKET)
    .download(storagePath);
  if (error || !blob) {
    throw new CvConfigError(
      `Nie znaleziono pliku ${label} w prywatnym Supabase Storage (bucket owner-assets). Wgraj szablon ponownie w panelu „Dane” → „Szablony .docx”.`,
      503
    );
  }
  const buf = Buffer.from(await blob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new CvConfigError(
      `Zapisany w Supabase szablon ${label} nie jest prawidłowym plikiem .docx (ZIP).`,
      502
    );
  }
  return buf;
}

export async function resolveBaseCvDocx(
  supabase: SupabaseClient,
  language: CvLanguage
): Promise<Buffer> {
  const cfg = await readOwnerConfig(supabase);
  const storagePath =
    language === "en" ? cfg?.docx_en_storage_path : cfg?.docx_pl_storage_path;
  const label = language === "en" ? "base_cv_en.docx" : "base_cv_pl.docx";
  if (!storagePath) {
    throw new CvConfigError(
      `Brak szablonu ${label} w Supabase. Wgraj go w panelu „Dane” → „Szablony .docx”.`,
      503
    );
  }
  return downloadOwnerDocxFromStorage(supabase, storagePath, language);
}

export async function resolveBaseCvMarkdown(
  supabase: SupabaseClient,
  language: CvLanguage
): Promise<string> {
  const cfg = await readOwnerConfig(supabase);
  const raw = language === "en" ? cfg?.base_cv_en_md : cfg?.base_cv_pl_md;
  const label = language === "en" ? "base_cv_en.md" : "base_cv_pl.md";
  const stored = raw?.trim();
  if (!stored) {
    throw new CvConfigError(
      `Brak danych ${label} w Supabase. Uzupełnij je w panelu „Dane” → „${label}”.`,
      503
    );
  }
  return stored;
}

export async function resolvePrivateCvSystemPrompt(
  supabase: SupabaseClient
): Promise<string> {
  const envPrompt = process.env.CV_LLM_SYSTEM_PROMPT?.trim();
  if (envPrompt) {
    return envPrompt;
  }
  const cfg = await readOwnerConfig(supabase);
  const stored = cfg?.cv_system_prompt?.trim();
  if (!stored) {
    throw new CvConfigError(
      "Brak prywatnego promptu systemowego CV w Supabase. Uzupełnij go w panelu „Dane” → „Prompt CV” (lub ustaw zmienną CV_LLM_SYSTEM_PROMPT).",
      503
    );
  }
  return stored;
}

export async function checkCvFeatureStatusWithSupabase(
  supabase: SupabaseClient
): Promise<CvFeatureStatus> {
  const hasLlmConfig = Boolean(
    process.env.CV_LLM_API_KEY?.trim() && process.env.CV_LLM_MODEL?.trim()
  );
  const hasEnvPrompt = Boolean(process.env.CV_LLM_SYSTEM_PROMPT?.trim());

  let ownerCfg: OwnerConfigRow | null;
  try {
    ownerCfg = await readOwnerConfig(supabase);
  } catch (err) {
    return {
      ready: false,
      hasDocxTemplate: false,
      hasDocxPl: false,
      hasDocxEn: false,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        err instanceof Error
          ? err.message
          : "Nie udało się odczytać tabeli owner_config w Supabase.",
    };
  }

  const hasDocxPl = Boolean(ownerCfg?.docx_pl_storage_path);
  const hasDocxEn = Boolean(ownerCfg?.docx_en_storage_path);
  const hasMdPl = Boolean(ownerCfg?.base_cv_pl_md?.trim());
  const hasMdEn = Boolean(ownerCfg?.base_cv_en_md?.trim());
  const hasPrompt = hasEnvPrompt || Boolean(ownerCfg?.cv_system_prompt?.trim());

  const plReady = hasDocxPl && hasMdPl;
  const enReady = hasDocxEn && hasMdEn;
  const hasDocxTemplate = hasDocxPl || hasDocxEn;

  if (!hasDocxTemplate) {
    return {
      ready: false,
      hasDocxTemplate: false,
      hasDocxPl: false,
      hasDocxEn: false,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Brak szablonów base_cv_pl.docx / base_cv_en.docx w Supabase. Wgraj je w panelu „Dane” → „Szablony .docx”.",
    };
  }

  if (!plReady && !enReady) {
    return {
      ready: false,
      hasDocxTemplate: true,
      hasDocxPl,
      hasDocxEn,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Uzupełnij parę plików bazowych dla wybranego języka (np. base_cv_pl.md + base_cv_pl.docx lub base_cv_en.md + base_cv_en.docx) w panelu „Dane”.",
    };
  }

  if (!hasPrompt) {
    return {
      ready: false,
      hasDocxTemplate: true,
      hasDocxPl,
      hasDocxEn,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Brak prywatnego promptu systemowego CV w Supabase. Uzupełnij go w panelu „Dane” → „Prompt CV”.",
    };
  }

  if (!hasLlmConfig) {
    return {
      ready: false,
      hasDocxTemplate: true,
      hasDocxPl,
      hasDocxEn,
      hasGitHubConfig: false,
      hasLlmConfig: false,
      reason:
        "Brak zmiennych CV_LLM_API_KEY lub CV_LLM_MODEL po stronie serwera.",
    };
  }

  return {
    ready: true,
    hasDocxTemplate: true,
    hasDocxPl,
    hasDocxEn,
    hasGitHubConfig: false,
    hasLlmConfig: true,
  };
}
