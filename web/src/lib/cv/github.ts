import type { CvFeatureStatus } from "@/lib/types";

export class CvConfigError extends Error {
  readonly status: number;

  constructor(message: string, status = 503) {
    super(message);
    this.name = "CvConfigError";
    this.status = status;
  }
}

export function getGitHubCvConfig() {
  const token = process.env.GITHUB_TOKEN?.trim() || "";
  const repo = process.env.GITHUB_DATA_REPO?.trim() || "";
  const branch = process.env.GITHUB_DATA_BRANCH?.trim() || "master";
  const docxPath = (
    process.env.GITHUB_BASE_CV_DOCX_PATH?.trim() || "config/base_cv.docx"
  ).replace(/^\/+|\/+$/g, "");
  const mdPath = (
    process.env.GITHUB_BASE_CV_MD_PATH?.trim() || "config/base_cv.md"
  ).replace(/^\/+|\/+$/g, "");
  const promptPath = (
    process.env.GITHUB_CV_SYSTEM_PROMPT_PATH?.trim() ||
    "config/cv_system_prompt.md"
  ).replace(/^\/+|\/+$/g, "");
  return { token, repo, branch, docxPath, mdPath, promptPath };
}

export function encodeGitHubPath(filePath: string): string {
  return filePath
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function githubApiHeaders(token: string, accept: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

export async function checkCvFeatureStatus(): Promise<CvFeatureStatus> {
  const { token, repo, branch, docxPath, promptPath } = getGitHubCvConfig();
  const hasGitHubConfig = Boolean(token && repo);
  const hasLlmConfig = Boolean(
    process.env.CV_LLM_API_KEY?.trim() && process.env.CV_LLM_MODEL?.trim()
  );
  const hasEnvPrompt = Boolean(process.env.CV_LLM_SYSTEM_PROMPT?.trim());

  if (!hasGitHubConfig) {
    return {
      ready: false,
      hasDocxTemplate: false,
      hasGitHubConfig: false,
      hasLlmConfig,
      reason:
        "Brak zmiennych GITHUB_TOKEN lub GITHUB_DATA_REPO po stronie serwera.",
    };
  }

  const slashIdx = docxPath.lastIndexOf("/");
  const parentDir = slashIdx >= 0 ? docxPath.slice(0, slashIdx) : "";
  const fileName = slashIdx >= 0 ? docxPath.slice(slashIdx + 1) : docxPath;
  const encodedParent = encodeGitHubPath(parentDir);
  const contentsPath = encodedParent ? `/contents/${encodedParent}` : "/contents";
  const url = `https://api.github.com/repos/${repo}${contentsPath}?ref=${encodeURIComponent(
    branch
  )}`;

  try {
    const res = await fetch(url, {
      headers: githubApiHeaders(token, "application/vnd.github+json"),
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });

    if (res.status === 401 || res.status === 403) {
      return {
        ready: false,
        hasDocxTemplate: false,
        hasGitHubConfig: true,
        hasLlmConfig,
        reason: `Token GITHUB_TOKEN wymaga uprawnienia Contents: Read-only dla repozytorium ${repo}.`,
      };
    }

    if (res.status === 404) {
      return {
        ready: false,
        hasDocxTemplate: false,
        hasGitHubConfig: true,
        hasLlmConfig,
        reason: `Brak pliku bazowego CV (${docxPath}) w repozytorium ${repo}.`,
      };
    }

    if (!res.ok) {
      return {
        ready: false,
        hasDocxTemplate: false,
        hasGitHubConfig: true,
        hasLlmConfig,
        reason: `Nie udało się sprawdzić szablonu CV w GitHub API (${res.status}).`,
      };
    }

    const listing = (await res.json()) as unknown;
    const entries = Array.isArray(listing) ? listing : [];
    const hasDocxTemplate = entries.some(
      (entry: unknown) =>
        typeof entry === "object" &&
        entry !== null &&
        (entry as { type?: unknown }).type === "file" &&
        ((entry as { name?: unknown }).name === fileName ||
          (entry as { path?: unknown }).path === docxPath)
    );

    if (!hasDocxTemplate) {
      return {
        ready: false,
        hasDocxTemplate: false,
        hasGitHubConfig: true,
        hasLlmConfig,
        reason: `Brak pliku bazowego CV (${docxPath}) w repozytorium ${repo}.`,
      };
    }

    if (!hasLlmConfig) {
      return {
        ready: false,
        hasDocxTemplate: true,
        hasGitHubConfig: true,
        hasLlmConfig: false,
        reason:
          "Brak zmiennych CV_LLM_API_KEY lub CV_LLM_MODEL po stronie serwera.",
      };
    }

    let hasSystemPrompt = hasEnvPrompt;
    if (!hasSystemPrompt && promptPath) {
      const promptSlash = promptPath.lastIndexOf("/");
      const promptParent = promptSlash >= 0 ? promptPath.slice(0, promptSlash) : "";
      const promptName = promptSlash >= 0 ? promptPath.slice(promptSlash + 1) : promptPath;

      if (promptParent === parentDir) {
        hasSystemPrompt = entries.some(
          (entry: unknown) =>
            typeof entry === "object" &&
            entry !== null &&
            (entry as { type?: unknown }).type === "file" &&
            ((entry as { name?: unknown }).name === promptName ||
              (entry as { path?: unknown }).path === promptPath)
        );
      } else {
        const promptUrl = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(
          promptPath
        )}?ref=${encodeURIComponent(branch)}`;
        const promptRes = await fetch(promptUrl, {
          headers: githubApiHeaders(token, "application/vnd.github+json"),
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        hasSystemPrompt = promptRes.ok;
      }
    }

    if (!hasSystemPrompt) {
      return {
        ready: false,
        hasDocxTemplate: true,
        hasGitHubConfig: true,
        hasLlmConfig: true,
        reason: `Brak prywatnego promptu systemowego CV (${promptPath} w repozytorium ${repo} lub zmiennej CV_LLM_SYSTEM_PROMPT).`,
      };
    }

    return {
      ready: true,
      hasDocxTemplate: true,
      hasGitHubConfig: true,
      hasLlmConfig: true,
    };
  } catch (err) {
    console.error("GitHub CV template check failed:", err);
    return {
      ready: false,
      hasDocxTemplate: false,
      hasGitHubConfig: true,
      hasLlmConfig,
      reason:
        "Nie udało się połączyć z GitHub API podczas sprawdzania szablonu CV.",
    };
  }
}

export async function fetchBaseCvDocx(): Promise<Buffer> {
  const { token, repo, branch, docxPath } = getGitHubCvConfig();
  if (!token || !repo) {
    throw new CvConfigError(
      "Brak konfiguracji GITHUB_TOKEN lub GITHUB_DATA_REPO po stronie serwera.",
      503
    );
  }

  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(
    docxPath
  )}?ref=${encodeURIComponent(branch)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: githubApiHeaders(token, "application/vnd.github.raw+json"),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    console.error("fetchBaseCvDocx network error:", err);
    throw new CvConfigError(
      "Przekroczono limit czasu podczas pobierania szablonu CV z GitHuba.",
      502
    );
  }

  if (res.status === 404) {
    throw new CvConfigError(
      `Nie znaleziono pliku ${docxPath} w repozytorium ${repo}.`,
      503
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new CvConfigError(
      `Token GITHUB_TOKEN nie ma uprawnień Contents: Read-only do repozytorium ${repo}.`,
      503
    );
  }
  if (!res.ok) {
    throw new CvConfigError(
      `GitHub API zwróciło błąd (${res.status}) podczas pobierania ${docxPath}.`,
      502
    );
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    throw new CvConfigError(
      `Plik ${docxPath} w repozytorium ${repo} nie jest prawidłowym dokumentem .docx (ZIP).`,
      502
    );
  }
  return buf;
}

async function fetchGitHubTextFile(filePath: string): Promise<string | null> {
  const { token, repo, branch } = getGitHubCvConfig();
  if (!token || !repo || !filePath) {
    return null;
  }

  const url = `https://api.github.com/repos/${repo}/contents/${encodeGitHubPath(
    filePath
  )}?ref=${encodeURIComponent(branch)}`;

  try {
    const res = await fetch(url, {
      headers: githubApiHeaders(token, "application/vnd.github.raw+json"),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      console.warn(`fetchGitHubTextFile returned HTTP ${res.status} for ${filePath}`);
      return null;
    }
    const text = (await res.text()).trim();
    return text || null;
  } catch (err) {
    console.warn(`fetchGitHubTextFile failed for ${filePath}:`, err);
    return null;
  }
}

export async function fetchBaseCvMarkdown(): Promise<string | null> {
  const { mdPath } = getGitHubCvConfig();
  return fetchGitHubTextFile(mdPath);
}

export async function fetchCvSystemPrompt(): Promise<string | null> {
  const { promptPath } = getGitHubCvConfig();
  return fetchGitHubTextFile(promptPath);
}
