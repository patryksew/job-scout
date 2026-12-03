import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import { AVAILABLE_SOURCES, type GitHubWorkflowRunInfo } from "@/lib/types";

const ALLOWED_SOURCES = new Set(AVAILABLE_SOURCES.map((s) => s.value));

function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN?.trim() || "";
  const repo = process.env.GITHUB_DATA_REPO?.trim() || "";
  const branch = process.env.GITHUB_DATA_BRANCH?.trim() || "master";
  const workflowFile = process.env.GITHUB_WORKFLOW_FILE?.trim() || "daily_scan.yml";
  return { token, repo, branch, workflowFile };
}

function githubHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

export async function GET() {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const { token, repo, workflowFile } = getGitHubConfig();
  if (!token || !repo) {
    const info: GitHubWorkflowRunInfo = { configured: false };
    return NextResponse.json({ run: info });
  }

  try {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?per_page=1`,
      {
        headers: githubHeaders(token),
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      console.error(`GitHub runs API ${res.status}:`, detail.slice(0, 500));
      return NextResponse.json({
        run: {
          configured: true,
          error: `GitHub API zwróciło błąd (${res.status}).`,
        } satisfies GitHubWorkflowRunInfo,
      });
    }

    const payload = (await res.json()) as {
      workflow_runs?: Array<{
        id: number;
        status: string;
        conclusion: string | null;
        created_at: string;
        updated_at: string;
        html_url: string;
      }>;
    };

    const latest = payload.workflow_runs?.[0];
    if (!latest) {
      return NextResponse.json({
        run: { configured: true } satisfies GitHubWorkflowRunInfo,
      });
    }

    return NextResponse.json({
      run: {
        configured: true,
        id: latest.id,
        status: latest.status,
        conclusion: latest.conclusion,
        created_at: latest.created_at,
        updated_at: latest.updated_at,
        html_url: latest.html_url,
      } satisfies GitHubWorkflowRunInfo,
    });
  } catch (err) {
    console.error("GitHub runs API request failed:", err);
    return NextResponse.json({
      run: {
        configured: true,
        error: "Błąd połączenia z GitHub API",
      } satisfies GitHubWorkflowRunInfo,
    });
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const { token, repo, branch, workflowFile } = getGitHubConfig();
  if (!token || !repo) {
    return NextResponse.json(
      {
        error:
          "Brak konfiguracji GITHUB_TOKEN lub GITHUB_DATA_REPO w zmiennych środowiskowych serwera.",
      },
      { status: 503 }
    );
  }

  let sourceInput = "";
  let limitInput = "";
  try {
    const body = (await request.json().catch(() => ({}))) as {
      source?: unknown;
      limit?: unknown;
    };
    if (typeof body.source === "string" && body.source.trim()) {
      const cleaned = body.source.trim();
      if (!ALLOWED_SOURCES.has(cleaned)) {
        return NextResponse.json(
          { error: `Nieobsługiwany portal: ${cleaned}` },
          { status: 400 }
        );
      }
      sourceInput = cleaned;
    }
    if (body.limit !== undefined && body.limit !== null && String(body.limit).trim() !== "") {
      const parsed = Number(body.limit);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
        return NextResponse.json(
          { error: "Limit ofert musi być liczbą całkowitą od 1 do 200." },
          { status: 400 }
        );
      }
      limitInput = String(parsed);
    }
  } catch {
    return NextResponse.json({ error: "Nieprawidłowe dane żądania." }, { status: 400 });
  }

  try {
    const dispatchRes = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/dispatches`,
      {
        method: "POST",
        headers: githubHeaders(token),
        body: JSON.stringify({
          ref: branch,
          inputs: {
            dry_run: false,
            limit: limitInput,
            source: sourceInput,
          },
        }),
      }
    );

    if (!dispatchRes.ok) {
      const detail = await dispatchRes.text();
      console.error(`GitHub dispatch API ${dispatchRes.status}:`, detail.slice(0, 500));
      return NextResponse.json(
        {
          error: `Nie udało się uruchomić workflow (${dispatchRes.status}).`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, dispatchedAt: new Date().toISOString() });
  } catch (err) {
    console.error("GitHub dispatch API request failed:", err);
    return NextResponse.json(
      { error: "Błąd wywołania GitHub API." },
      { status: 502 }
    );
  }
}
