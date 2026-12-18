"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { formatShortDate } from "@/lib/format";
import { parseCvFilenameFromHeaders, triggerBlobDownload } from "@/lib/download";

type SettingsTab = "base_cv" | "profile" | "prompt" | "docx";

interface SettingsModalProps {
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface SettingsPayload {
  config: {
    profile_yaml: string;
    base_cv_md: string;
    cv_system_prompt: string;
    docx_file_name: string | null;
    docx_updated_at: string | null;
    updated_at: string | null;
    has_supabase_docx: boolean;
  };
  has_env_prompt: boolean;
  has_github_config: boolean;
}

const TABS: { key: SettingsTab; label: string }[] = [
  { key: "base_cv", label: "base_cv.md" },
  { key: "profile", label: "profile.yaml" },
  { key: "prompt", label: "Prompt CV" },
  { key: "docx", label: "Szablon .docx" },
];

export default function SettingsModal({ onClose, onSaved }: SettingsModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>("base_cv");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [docxBusy, setDocxBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [baseCvMd, setBaseCvMd] = useState("");
  const [profileYaml, setProfileYaml] = useState("");
  const [cvSystemPrompt, setCvSystemPrompt] = useState("");
  const [docxFileName, setDocxFileName] = useState<string | null>(null);
  const [docxUpdatedAt, setDocxUpdatedAt] = useState<string | null>(null);
  const [hasSupabaseDocx, setHasSupabaseDocx] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [hasEnvPrompt, setHasEnvPrompt] = useState(false);
  const [hasGitHubConfig, setHasGitHubConfig] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          router.replace("/login");
          return null;
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || "Nie udało się pobrać ustawień.");
        }
        return (await res.json()) as SettingsPayload;
      })
      .then((data) => {
        if (!cancelled && data) {
          setBaseCvMd(data.config.base_cv_md);
          setProfileYaml(data.config.profile_yaml);
          setCvSystemPrompt(data.config.cv_system_prompt);
          setDocxFileName(data.config.docx_file_name);
          setDocxUpdatedAt(data.config.docx_updated_at);
          setHasSupabaseDocx(data.config.has_supabase_docx);
          setUpdatedAt(data.config.updated_at);
          setHasEnvPrompt(data.has_env_prompt);
          setHasGitHubConfig(data.has_github_config);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Błąd podczas ładowania danych."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleImportFromGitHub() {
    setError(null);
    setNotice(null);
    setImporting(true);
    try {
      const res = await fetch("/api/settings?source=github", {
        cache: "no-store",
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        throw new Error("Nie udało się pobrać plików z GitHuba.");
      }
      const data = (await res.json()) as {
        profile_yaml?: string;
        base_cv_md?: string;
        cv_system_prompt?: string;
      };
      if (data.base_cv_md) setBaseCvMd(data.base_cv_md);
      if (data.profile_yaml) setProfileYaml(data.profile_yaml);
      if (data.cv_system_prompt) setCvSystemPrompt(data.cv_system_prompt);
      setNotice(
        "Wczytano pliki z GitHuba do edytora. Kliknij „Zapisz zmiany”, aby zapisać je w Supabase."
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Błąd importu z GitHuba."
      );
    } finally {
      setImporting(false);
    }
  }

  async function handleSaveTextConfig(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base_cv_md: baseCvMd,
          profile_yaml: profileYaml,
          cv_system_prompt: cvSystemPrompt,
        }),
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        updated_at?: string;
      };
      if (!res.ok) {
        setError(data.error || "Nie udało się zapisać zmian.");
        return;
      }
      if (data.updated_at) setUpdatedAt(data.updated_at);
      setNotice("Zapisano dane w Supabase.");
      await onSaved();
    } catch {
      setError("Błąd sieci podczas zapisywania ustawień.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDocxUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    setNotice(null);
    setDocxBusy(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/settings/docx", {
        method: "POST",
        body: formData,
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        docx_file_name?: string;
        docx_updated_at?: string;
      };
      if (!res.ok) {
        setError(data.error || "Nie udało się wgrać pliku .docx.");
        return;
      }
      setHasSupabaseDocx(true);
      setDocxFileName(data.docx_file_name ?? file.name);
      setDocxUpdatedAt(data.docx_updated_at ?? new Date().toISOString());
      setNotice("Wgrano nowy szablon base_cv.docx do prywatnego Supabase Storage.");
      await onSaved();
    } catch {
      setError("Błąd sieci podczas wgrywania pliku .docx.");
    } finally {
      setDocxBusy(false);
    }
  }

  async function handleDocxDownload() {
    setError(null);
    setNotice(null);
    setDocxBusy(true);
    try {
      const res = await fetch("/api/settings/docx", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Nie udało się pobrać pliku .docx.");
        return;
      }
      const blob = await res.blob();
      const fileName = parseCvFilenameFromHeaders(
        res,
        docxFileName || "base_cv.docx"
      );
      triggerBlobDownload(blob, fileName);
      setNotice(`Pobrano ${fileName}.`);
    } catch {
      setError("Błąd sieci podczas pobierania pliku .docx.");
    } finally {
      setDocxBusy(false);
    }
  }

  async function handleDocxDelete() {
    setError(null);
    setNotice(null);
    setDocxBusy(true);
    try {
      const res = await fetch("/api/settings/docx", { method: "DELETE" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Nie udało się usunąć szablonu z Supabase.");
        return;
      }
      setHasSupabaseDocx(false);
      setDocxFileName(null);
      setDocxUpdatedAt(null);
      setNotice(
        "Usunięto szablon base_cv.docx z Supabase. Generowanie i test CV są zablokowane, dopóki nie wgrasz nowego pliku."
      );
      await onSaved();
    } catch {
      setError("Błąd sieci podczas usuwania pliku .docx.");
    } finally {
      setDocxBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: "760px" }}>
        <div className="modal-header">
          <div>
            <h2 id="settings-modal-title" className="modal-title">
              Moje dane i konfiguracja
            </h2>
            {updatedAt && (
              <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                Ostatni zapis: {formatShortDate(updatedAt)}
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-icon-only"
            aria-label="Zamknij"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label="Sekcje danych">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              className="tab-pill"
              onClick={() => {
                setActiveTab(tab.key);
                setError(null);
                setNotice(null);
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div style={{ padding: "2rem", textAlign: "center", color: "var(--ink-muted)" }}>
            <Loader2 size={20} className="spin" aria-hidden="true" />
            <div style={{ marginTop: "0.5rem", fontSize: "0.86rem" }}>
              Ładowanie ustawień z Supabase...
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="error-box" role="alert" style={{ marginBottom: "0.8rem" }}>
                {error}
              </div>
            )}
            {notice && (
              <div
                className="info-box"
                role="status"
                style={{
                  marginBottom: "0.8rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45rem",
                }}
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{notice}</span>
              </div>
            )}

            {activeTab === "docx" ? (
              <div className="settings-file-card">
                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                  <FileText size={20} aria-hidden="true" />
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {hasSupabaseDocx
                        ? docxFileName || "base_cv.docx"
                        : "Brak pliku base_cv.docx w Supabase Storage"}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                      {hasSupabaseDocx && docxUpdatedAt
                        ? `Zapisany w prywatnym bucketcie owner-assets · ${formatShortDate(docxUpdatedAt)}`
                        : "Wgraj szablon ze znacznikami {summary}, {#experience}...{/experience} itd. (max 10 MB)."}
                    </div>
                  </div>
                </div>

                <div className="settings-file-actions">
                  <label className="btn btn-primary" style={{ cursor: docxBusy ? "not-allowed" : "pointer" }}>
                    {docxBusy ? (
                      <Loader2 size={15} className="spin" aria-hidden="true" />
                    ) : (
                      <Upload size={15} aria-hidden="true" />
                    )}
                    <span>Wgraj nowy .docx</span>
                    <input
                      type="file"
                      accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      style={{ display: "none" }}
                      disabled={docxBusy}
                      onChange={handleDocxUpload}
                    />
                  </label>

                  <button
                    type="button"
                    className="btn"
                    disabled={docxBusy || !hasSupabaseDocx}
                    onClick={handleDocxDownload}
                  >
                    <Download size={15} aria-hidden="true" />
                    <span>Pobierz obecny</span>
                  </button>

                  {hasSupabaseDocx && (
                    <button
                      type="button"
                      className="btn"
                      disabled={docxBusy}
                      onClick={handleDocxDelete}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      <span>Usuń z Supabase</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveTextConfig} className="login-form">
                {activeTab === "prompt" && hasEnvPrompt && (
                  <div className="demo-modal-notice" style={{ marginBottom: 0 }}>
                    Uwaga: na Vercel ustawiona jest zmienna środowiskowa{" "}
                    <code>CV_LLM_SYSTEM_PROMPT</code>, która ma wyższy priorytet
                    niż prompt zapisany tutaj w Supabase.
                  </div>
                )}

                {activeTab === "base_cv" && (
                  <div className="field">
                    <label htmlFor="settings-base-cv">
                      Bazowe CV (Markdown — używane do oceny ofert i generowania CV)
                    </label>
                    <textarea
                      id="settings-base-cv"
                      className="settings-editor"
                      value={baseCvMd}
                      onChange={(e) => setBaseCvMd(e.target.value)}
                      placeholder="# Twoje Master CV w formacie Markdown..."
                      spellCheck={false}
                    />
                  </div>
                )}

                {activeTab === "profile" && (
                  <div className="field">
                    <label htmlFor="settings-profile-yaml">
                      Profil i filtry (YAML — składnia walidowana przy zapisie)
                    </label>
                    <textarea
                      id="settings-profile-yaml"
                      className="settings-editor"
                      value={profileYaml}
                      onChange={(e) => setProfileYaml(e.target.value)}
                      placeholder={"min_match_score: 7\nmust_have_any_tech:\n  - python\n"}
                      spellCheck={false}
                    />
                  </div>
                )}

                {activeTab === "prompt" && (
                  <div className="field">
                    <label htmlFor="settings-cv-prompt">
                      Tajny prompt systemowy do generowania CV (.docx)
                    </label>
                    <textarea
                      id="settings-cv-prompt"
                      className="settings-editor"
                      value={cvSystemPrompt}
                      onChange={(e) => setCvSystemPrompt(e.target.value)}
                      placeholder="Instrukcje systemowe dla modelu LLM generującego CV..."
                      spellCheck={false}
                    />
                  </div>
                )}

                <div className="settings-actions-row">
                  {hasGitHubConfig ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={importing || saving}
                      onClick={handleImportFromGitHub}
                    >
                      <RefreshCw
                        size={14}
                        className={importing ? "spin" : ""}
                        aria-hidden="true"
                      />
                      <span>Załaduj obecne z GitHuba</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={saving || importing}
                  >
                    {saving ? (
                      <Loader2 size={15} className="spin" aria-hidden="true" />
                    ) : (
                      <Save size={15} aria-hidden="true" />
                    )}
                    <span>{saving ? "Zapisywanie..." : "Zapisz zmiany"}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
