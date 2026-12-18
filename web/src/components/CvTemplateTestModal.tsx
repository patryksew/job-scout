"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { parseCvFilenameFromHeaders, triggerBlobDownload } from "@/lib/download";
import type { CvFeatureStatus } from "@/lib/types";

interface CvTemplateTestModalProps {
  cvStatus: CvFeatureStatus;
  onClose: () => void;
  onRefreshStatus: () => Promise<void>;
}

interface TestDiagnosticResult {
  fileName: string;
  language: "pl" | "en";
  detectedTags: string[];
  unknownTags: string[];
}

function parseTagHeader(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function CvTemplateTestModal({
  cvStatus,
  onClose,
  onRefreshStatus,
}: CvTemplateTestModalProps) {
  const router = useRouter();
  const [language, setLanguage] = useState<"pl" | "en">("pl");
  const [running, setRunning] = useState(false);
  const [checkingTemplate, setCheckingTemplate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TestDiagnosticResult | null>(null);

  async function handleRefreshTemplate() {
    setCheckingTemplate(true);
    setError(null);
    try {
      await onRefreshStatus();
    } finally {
      setCheckingTemplate(false);
    }
  }

  async function handleRunTest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setRunning(true);

    try {
      const res = await fetch("/api/cv/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(
          errData.error || "Nie udało się wykonać testu szablonu base_cv.docx."
        );
        return;
      }

      const blob = await res.blob();
      const fileName = parseCvFilenameFromHeaders(
        res,
        language === "en" ? "CV_TEST_EN.docx" : "CV_TEST_PL.docx"
      );
      const detectedTags = parseTagHeader(res.headers.get("X-CV-Detected-Tags"));
      const unknownTags = parseTagHeader(res.headers.get("X-CV-Unknown-Tags"));

      triggerBlobDownload(blob, fileName);
      setResult({
        fileName,
        language,
        detectedTags,
        unknownTags,
      });
    } catch {
      setError("Błąd sieci podczas uruchamiania testu szablonu CV.");
    } finally {
      setRunning(false);
    }
  }

  const hasSelectedDocx =
    language === "en"
      ? (cvStatus.hasDocxEn ?? cvStatus.hasDocxTemplate)
      : (cvStatus.hasDocxPl ?? cvStatus.hasDocxTemplate);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cv-test-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: "520px" }}>
        <div className="modal-header">
          <h2 id="cv-test-modal-title" className="modal-title">
            Test szablonu CV na sucho
          </h2>
          <button
            type="button"
            className="btn btn-icon-only"
            aria-label="Zamknij"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="info-box" style={{ marginBottom: "0.95rem" }}>
          Ten test pobiera <code>base_cv_{language}.docx</code> z prywatnego
          Supabase Storage i wypełnia wszystkie znaczniki przykładowymi danymi (
          <strong>0 tokenów LLM</strong>, działa nawet bez klucza{" "}
          <code>CV_LLM_API_KEY</code>).
        </div>

        {!hasSelectedDocx && (
          <div className="error-box" style={{ marginBottom: "0.95rem" }}>
            <div>
              Brak szablonu <code>base_cv_{language}.docx</code> w Supabase.
              Wgraj go w panelu „Dane” → „Szablony .docx”.
            </div>
            <button
              type="button"
              className="btn"
              style={{ marginTop: "0.6rem" }}
              disabled={checkingTemplate}
              onClick={handleRefreshTemplate}
            >
              <RefreshCw
                size={14}
                className={checkingTemplate ? "spin" : ""}
                aria-hidden="true"
              />
              <span>Sprawdź ponownie</span>
            </button>
          </div>
        )}

        <form className="login-form" onSubmit={handleRunTest}>
          <div className="field">
            <label>Język testowego CV</label>
            <div
              className="date-pills"
              role="group"
              aria-label="Język testowego CV"
            >
              <button
                type="button"
                className="date-pill"
                aria-pressed={language === "pl"}
                disabled={running}
                onClick={() => setLanguage("pl")}
              >
                Polski (PL)
              </button>
              <button
                type="button"
                className="date-pill"
                aria-pressed={language === "en"}
                disabled={running}
                onClick={() => setLanguage("en")}
              >
                Angielski (EN)
              </button>
            </div>
          </div>

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          {result && (
            <div
              className={
                result.detectedTags.length === 0 || result.unknownTags.length > 0
                  ? "demo-modal-notice"
                  : "info-box"
              }
              style={{ marginBottom: 0, flexDirection: "column", gap: "0.35rem" }}
              role="status"
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  fontWeight: 600,
                }}
              >
                {result.detectedTags.length === 0 ||
                result.unknownTags.length > 0 ? (
                  <AlertTriangle size={16} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={16} aria-hidden="true" />
                )}
                <span>Pobrano {result.fileName}</span>
              </div>

              {result.detectedTags.length === 0 ? (
                <div>
                  Uwaga: w dokumencie <code>base_cv.docx</code> nie wykryto
                  żadnych znaczników <code>{"{tag}"}</code>. Plik został zwrócony
                  bez zmian.
                </div>
              ) : (
                <>
                  <div>
                    Wypełniono{" "}
                    <strong className="mono-num">
                      {result.detectedTags.length}
                    </strong>{" "}
                    znaczników:{" "}
                    <code>
                      {result.detectedTags.map((t) => `{${t}}`).join(", ")}
                    </code>
                  </div>
                  {result.unknownTags.length > 0 && (
                    <div>
                      <strong>
                        Nierozpoznane znaczniki lub zły zakres pętli (
                        {result.unknownTags.length}):
                      </strong>{" "}
                      <code>
                        {result.unknownTags.map((t) => `{${t}}`).join(", ")}
                      </code>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <button
            id="run-cv-test-btn"
            type="submit"
            className="btn btn-primary"
            style={{ minHeight: "44px", width: "100%" }}
            disabled={!hasSelectedDocx || running}
          >
            {running ? (
              <>
                <Loader2 size={16} className="spin" aria-hidden="true" />
                <span>Generuję testowe CV...</span>
              </>
            ) : (
              <>
                <FileCheck2 size={16} aria-hidden="true" />
                <span>Pobierz testowe CV (.docx)</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
