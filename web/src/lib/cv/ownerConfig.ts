import type { SupabaseClient } from "@supabase/supabase-js";
import type { CvFeatureStatus } from "@/lib/types";
import { CvConfigError } from "./github";

export const OWNER_ASSETS_BUCKET = "owner-assets";
export const OWNER_DOCX_PATH = "base_cv.docx";

export interface OwnerConfigRow {
  profile_yaml: string | null;
  base_cv_md: string | null;
  cv_system_prompt: string | null;
  docx_storage_path: string | null;
  docx_file_name: string | null;
  docx_updated_at: string | null;
  updated_at: string | null;
}

export async function readOwnerConfig(
  supabase: SupabaseClient
): Promise<OwnerConfigRow | null> {
  const { data, error } = await supabase
    .from("owner_config")
    .select(
      "profile_yaml,base_cv_md,cv_system_prompt,docx_storage_path,docx_file_name,docx_updated_at,updated_at"
    )
    .limit(1)
    .maybeSingle<OwnerConfigRow>();

  if (error) {
    console.error("readOwnerConfig failed:", error.message);
    throw new CvConfigError(
      "Nie udało się odczytać tabeli owner_config w Supabase. Upewnij się, że migracja 003_owner_config.sql została uruchomiona.",
      503
    );
  }
  return data ?? null;
}

export async function downloadOwnerDocxFromStorage(
  supabase: SupabaseClient,
  storagePath: string
): Promise<Buffer> {
  const { data: blob, error } = await supabase.storage
    .from(OWNER_ASSETS_BUCKET)
    .download(storagePath);
  if (error || !blob) {
    throw new CvConfigError(
      "Nie znaleziono pliku base_cv.docx w prywatnym Supabase Storage (bucket owner-assets). Wgraj szablon ponownie w zakładce „Dane”.",
      503
    );
  }
  const buf = Buffer.from(await blob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new CvConfigError(
      "Zapisany w Supabase szablon base_cv.docx nie jest prawidłowym plikiem .docx (ZIP).",
      502
    );
  }
  return buf;
}

export async function resolveBaseCvDocx(
  supabase: SupabaseClient
): Promise<Buffer> {
  const cfg = await readOwnerConfig(supabase);
  if (!cfg?.docx_storage_path) {
    throw new CvConfigError(
      "Brak szablonu base_cv.docx w Supabase. Wgraj go w panelu „Dane” → „Szablon .docx”.",
      503
    );
  }
  return downloadOwnerDocxFromStorage(supabase, cfg.docx_storage_path);
}

export async function resolveBaseCvMarkdown(
  supabase: SupabaseClient
): Promise<string> {
  const cfg = await readOwnerConfig(supabase);
  const stored = cfg?.base_cv_md?.trim();
  if (!stored) {
    throw new CvConfigError(
      "Brak danych base_cv.md w Supabase. Uzupełnij je w panelu „Dane” → „base_cv.md”.",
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
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        err instanceof Error
          ? err.message
          : "Nie udało się odczytać tabeli owner_config w Supabase.",
    };
  }

  const hasSupabaseDocx = Boolean(ownerCfg?.docx_storage_path);
  const hasBaseCvMd = Boolean(ownerCfg?.base_cv_md?.trim());
  const hasPrompt = hasEnvPrompt || Boolean(ownerCfg?.cv_system_prompt?.trim());

  if (!hasSupabaseDocx) {
    return {
      ready: false,
      hasDocxTemplate: false,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Brak szablonu base_cv.docx w Supabase. Wgraj go w panelu „Dane” → „Szablon .docx”.",
    };
  }

  if (!hasBaseCvMd) {
    return {
      ready: false,
      hasDocxTemplate: true,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Brak base_cv.md w Supabase. Uzupełnij go w panelu „Dane” → „base_cv.md”.",
    };
  }

  if (!hasPrompt) {
    return {
      ready: false,
      hasDocxTemplate: true,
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
      hasGitHubConfig: false,
      hasLlmConfig: false,
      reason:
        "Brak zmiennych CV_LLM_API_KEY lub CV_LLM_MODEL po stronie serwera.",
    };
  }

  return {
    ready: true,
    hasDocxTemplate: true,
    hasGitHubConfig: false,
    hasLlmConfig: true,
  };
}
