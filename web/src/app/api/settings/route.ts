import { NextResponse, type NextRequest } from "next/server";
import YAML from "yaml";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import {
  encodeGitHubPath,
  fetchBaseCvMarkdown,
  fetchCvSystemPrompt,
  getGitHubCvConfig,
} from "@/lib/cv/github";
import { readOwnerConfig } from "@/lib/cv/ownerConfig";

export const runtime = "nodejs";

const MAX_TEXT_FIELD_CHARS = 100_000;

async function fetchGitHubProfileYaml(): Promise<string | null> {
  const { token, repo, branch } = getGitHubCvConfig();
  if (!token || !repo) return null;

  const profilePath = (
    process.env.GITHUB_PROFILE_YAML_PATH?.trim() || "config/profile.yaml"
  ).replace(/^\/+|\/+$/g, "");
  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(
    profilePath
  )}?ref=${encodeURIComponent(branch)}`;

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.raw+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    return text || null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const source = request.nextUrl.searchParams.get("source");
  if (source === "github") {
    const [profileYaml, baseCvMd, cvSystemPrompt] = await Promise.all([
      fetchGitHubProfileYaml(),
      fetchBaseCvMarkdown(),
      fetchCvSystemPrompt(),
    ]);
    return NextResponse.json({
      source: "github",
      profile_yaml: profileYaml ?? "",
      base_cv_md: baseCvMd ?? "",
      cv_system_prompt: cvSystemPrompt ?? "",
    });
  }

  const row = await readOwnerConfig(supabase);
  return NextResponse.json({
    config: {
      profile_yaml: row?.profile_yaml ?? "",
      base_cv_md: row?.base_cv_md ?? "",
      cv_system_prompt: row?.cv_system_prompt ?? "",
      docx_file_name: row?.docx_file_name ?? null,
      docx_updated_at: row?.docx_updated_at ?? null,
      updated_at: row?.updated_at ?? null,
      has_supabase_docx: Boolean(row?.docx_storage_path),
    },
    has_env_prompt: Boolean(process.env.CV_LLM_SYSTEM_PROMPT?.trim()),
    has_github_config: Boolean(
      getGitHubCvConfig().token && getGitHubCvConfig().repo
    ),
  });
}

export async function PUT(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  let body: {
    profile_yaml?: unknown;
    base_cv_md?: unknown;
    cv_system_prompt?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Nieprawidłowy format JSON." },
      { status: 400 }
    );
  }

  const normalizeField = (value: unknown, label: string): string | null => {
    if (value === undefined || value === null) return null;
    if (typeof value !== "string") {
      throw new Error(`Pole ${label} musi być tekstem.`);
    }
    if (value.length > MAX_TEXT_FIELD_CHARS) {
      throw new Error(
        `Pole ${label} przekracza limit ${MAX_TEXT_FIELD_CHARS} znaków.`
      );
    }
    return value.trim() ? value : null;
  };

  let profileYaml: string | null;
  let baseCvMd: string | null;
  let cvSystemPrompt: string | null;
  try {
    profileYaml = normalizeField(body.profile_yaml, "profile.yaml");
    baseCvMd = normalizeField(body.base_cv_md, "base_cv.md");
    cvSystemPrompt = normalizeField(body.cv_system_prompt, "cv_system_prompt.md");
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Nieprawidłowe dane." },
      { status: 400 }
    );
  }

  if (profileYaml !== null) {
    try {
      const parsed = YAML.parse(profileYaml) as unknown;
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        return NextResponse.json(
          { error: "profile.yaml musi być poprawnym obiektem (mapą klucz: wartość) YAML." },
          { status: 400 }
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Błąd składni YAML.";
      return NextResponse.json(
        { error: `Błąd składni w profile.yaml: ${msg}` },
        { status: 400 }
      );
    }
  }

  const nowIso = new Date().toISOString();
  const { error } = await supabase.from("owner_config").upsert(
    {
      singleton: true,
      profile_yaml: profileYaml,
      base_cv_md: baseCvMd,
      cv_system_prompt: cvSystemPrompt,
      updated_at: nowIso,
    },
    { onConflict: "singleton" }
  );

  if (error) {
    console.error("PUT /api/settings failed:", error.message);
    return NextResponse.json(
      {
        error:
          "Nie udało się zapisać ustawień w Supabase. Upewnij się, że migracja 003_owner_config.sql została uruchomiona.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    updated_at: nowIso,
  });
}
