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

type SettingsTab = "base_cv_pl" | "base_cv_en" | "profile" | "prompt" | "docx";

interface SettingsModalProps {
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface SettingsPayload {
  config: {
    profile_yaml: string;
    base_cv_pl_md: string;
    base_cv_en_md: string;
    cv_system_prompt: string;
    docx_pl_file_name: string | null;
    docx_pl_updated_at: string | null;
    has_supabase_docx_pl: boolean;
    docx_en_file_name: string | null;
    docx_en_updated_at: string | null;
    has_supabase_docx_en: boolean;
    updated_at: string | null;
  };
  has_env_prompt: boolean;
  has_github_config: boolean;
}

const TABS: { key: SettingsTab; label: string }[] = [
  { key: "base_cv_pl", label: "base_cv_pl.md" },
  { key: "base_cv_en", label: "base_cv_en.md" },
  { key: "profile", label: "profile.yaml" },
  { key: "prompt", label: "Prompt CV" },
  { key: "docx", label: "Szablony .docx" },
];

export default function SettingsModal({ onClose, onSaved }: SettingsModalProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>("base_cv_pl");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [docxBusyLang, setDocxBusyLang] = useState<"pl" | "en" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [baseCvPlMd, setBaseCvPlMd] = useState("");
  const [baseCvEnMd, setBaseCvEnMd] = useState("");
  const [profileYaml, setProfileYaml] = useState("");
  const [cvSystemPrompt, setCvSystemPrompt] = useState("");

  const [docxPlFileName, setDocxPlFileName] = useState<string | null>(null);
  const [docxPlUpdatedAt, setDocxPlUpdatedAt] = useState<string | null>(null);
  const [hasSupabaseDocxPl, setHasSupabaseDocxPl] = useState(false);

  const [docxEnFileName, setDocxEnFileName] = useState<string | null>(null);
  const [docxEnUpdatedAt, setDocxEnUpdatedAt] = useState<string | null>(null);
  const [hasSupabaseDocxEn, setHasSupabaseDocxEn] = useState(false);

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
          setBaseCvPlMd(data.config.base_cv_pl_md);
          setBaseCvEnMd(data.config.base_cv_en_md);
          setProfileYaml(data.config.profile_yaml);
          setCvSystemPrompt(data.config.cv_system_prompt);
          setDocxPlFileName(data.config.docx_pl_file_name);
          setDocxPlUpdatedAt(data.config.docx_pl_updated_at);
          setHasSupabaseDocxPl(data.config.has_supabase_docx_pl);
          setDocxEnFileName(data.config.docx_en_file_name);
          setDocxEnUpdatedAt(data.config.docx_en_updated_at);
          setHasSupabaseDocxEn(data.config.has_supabase_docx_en);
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
        base_cv_pl_md?: string;
        cv_system_prompt?: string;
      };
      if (data.base_cv_pl_md) setBaseCvPlMd(data.base_cv_pl_md);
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
          base_cv_pl_md: baseCvPlMd,
          base_cv_en_md: baseCvEnMd,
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

  async function handleDocxUpload(
    lang: "pl" | "en",
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    setNotice(null);
    setDocxBusyLang(lang);
    try {
      const formData = new FormData();
      formData.append("lang", lang);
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
        file_name?: string;
        updated_at?: string;
      };
      if (!res.ok) {
        setError(data.error || "Nie udało się wgrać pliku .docx.");
        return;
      }
      const ts = data.updated_at ?? new Date().toISOString();
      if (lang === "en") {
        setHasSupabaseDocxEn(true);
        setDocxEnFileName(data.file_name ?? file.name);
        setDocxEnUpdatedAt(ts);
      } else {
        setHasSupabaseDocxPl(true);
        setDocxPlFileName(data.file_name ?? file.name);
        setDocxPlUpdatedAt(ts);
      }
      setNotice(
        `Wgrano szablon base_cv_${lang}.docx do prywatnego Supabase Storage.`
      );
      await onSaved();
    } catch {
      setError("Błąd sieci podczas wgrywania pliku .docx.");
    } finally {
      setDocxBusyLang(null);
    }
  }

  async function handleDocxDownload(lang: "pl" | "en") {
    setError(null);
    setNotice(null);
    setDocxBusyLang(lang);
    try {
      const res = await fetch(`/api/settings/docx?lang=${lang}`, {
        cache: "no-store",
      });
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
      const fallback = lang === "en" ? "base_cv_en.docx" : "base_cv_pl.docx";
      const storedName = lang === "en" ? docxEnFileName : docxPlFileName;
      const fileName = parseCvFilenameFromHeaders(res, storedName || fallback);
      triggerBlobDownload(blob, fileName);
      setNotice(`Pobrano ${fileName}.`);
    } catch {
      setError("Błąd sieci podczas pobierania pliku .docx.");
    } finally {
      setDocxBusyLang(null);
    }
  }

  async function handleDocxDelete(lang: "pl" | "en") {
    setError(null);
    setNotice(null);
    setDocxBusyLang(lang);
    try {
      const res = await fetch(`/api/settings/docx?lang=${lang}`, {
        method: "DELETE",
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Nie udało się usunąć szablonu z Supabase.");
        return;
      }
      if (lang === "en") {
        setHasSupabaseDocxEn(false);
        setDocxEnFileName(null);
        setDocxEnUpdatedAt(null);
      } else {
        setHasSupabaseDocxPl(false);
        setDocxPlFileName(null);
        setDocxPlUpdatedAt(null);
      }
      setNotice(
        `Usunięto szablon base_cv_${lang}.docx z Supabase. Generowanie i test CV w języku ${lang.toUpperCase()} są zablokowane, dopóki nie wgrasz nowego pliku.`
      );
      await onSaved();
    } catch {
      setError("Błąd sieci podczas usuwania pliku .docx.");
    } finally {
      setDocxBusyLang(null);
    }
  }

  function renderDocxSlot(params: {
    lang: "pl" | "en";
    label: string;
    hasFile: boolean;
    fileName: string | null;
    updatedAt: string | null;
  }) {
    const busy = docxBusyLang === params.lang;
    return (
      <div className="settings-file-card">
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <FileText size={20} aria-hidden="true" />
          <div>
            <div style={{ fontWeight: 600 }}>
              {params.label}:{" "}
              {params.hasFile
                ? params.fileName || `base_cv_${params.lang}.docx`
                : `brak pliku base_cv_${params.lang}.docx w Supabase`}
            </div>
            <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
              {params.hasFile && params.updatedAt
                ? `Zapisany w prywatnym buckecie owner-assets · ${formatShortDate(params.updatedAt)}`
                : "Wgraj szablon ze znacznikami {#sections}...{/sections} lub pojedynczymi tagami (max 10 MB)."}
            </div>
          </div>
        </div>

        <div className="settings-file-actions">
          <label
            className="btn btn-primary"
            style={{ cursor: busy ? "not-allowed" : "pointer" }}
          >
            {busy ? (
              <Loader2 size={15} className="spin" aria-hidden="true" />
            ) : (
              <Upload size={15} aria-hidden="true" />
            )}
            <span>Wgraj {params.lang.toUpperCase()} (.docx)</span>
            <input
              type="file"
              accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              style={{ display: "none" }}
              disabled={busy}
              onChange={(e) => handleDocxUpload(params.lang, e)}
            />
          </label>

          <button
            type="button"
            className="btn"
            disabled={busy || !params.hasFile}
            onClick={() => handleDocxDownload(params.lang)}
          >
            <Download size={15} aria-hidden="true" />
            <span>Pobierz</span>
          </button>

          {params.hasFile && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => handleDocxDelete(params.lang)}
            >
              <Trash2 size={15} aria-hidden="true" />
              <span>Usuń</span>
            </button>
          )}
        </div>
      </div>
    );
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
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                {renderDocxSlot({
                  lang: "pl",
                  label: "Polski szablon",
                  hasFile: hasSupabaseDocxPl,
                  fileName: docxPlFileName,
                  updatedAt: docxPlUpdatedAt,
                })}
                {renderDocxSlot({
                  lang: "en",
                  label: "Angielski szablon",
                  hasFile: hasSupabaseDocxEn,
                  fileName: docxEnFileName,
                  updatedAt: docxEnUpdatedAt,
                })}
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

                {activeTab === "base_cv_pl" && (
                  <div className="field">
                    <label htmlFor="settings-base-cv-pl">
                      Bazowe CV — Polski (base_cv_pl.md)
                    </label>
                    <textarea
                      id="settings-base-cv-pl"
                      className="settings-editor"
                      value={baseCvPlMd}
                      onChange={(e) => setBaseCvPlMd(e.target.value)}
                      placeholder="# Twoje polskie Master CV w formacie Markdown..."
                      spellCheck={false}
                    />
                  </div>
                )}

                {activeTab === "base_cv_en" && (
                  <div className="field">
                    <label htmlFor="settings-base-cv-en">
                      Bazowe CV — Angielski (base_cv_en.md)
                    </label>
                    <textarea
                      id="settings-base-cv-en"
                      className="settings-editor"
                      value={baseCvEnMd}
                      onChange={(e) => setBaseCvEnMd(e.target.value)}
                      placeholder="# Your English Master CV in Markdown..."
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
                      Tajny prompt systemowy do modyfikacji CV i kolejności sekcji
                    </label>
                    <textarea
                      id="settings-cv-prompt"
                      className="settings-editor"
                      value={cvSystemPrompt}
                      onChange={(e) => setCvSystemPrompt(e.target.value)}
                      placeholder="Instrukcje systemowe dla modelu LLM modyfikującego CV (w tym zasady section_order)..."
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
