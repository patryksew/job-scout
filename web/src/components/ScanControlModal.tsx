"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Info, Loader2, Lock, Play, X } from "lucide-react";
import { formatRelativeDate } from "@/lib/format";
import { AVAILABLE_SOURCES, type GitHubWorkflowRunInfo } from "@/lib/types";

interface ScanControlModalProps {
  demoMode: boolean;
  workflowRun: GitHubWorkflowRunInfo | null;
  onClose: () => void;
  onDispatched: () => void;
}

export default function ScanControlModal({
  demoMode,
  workflowRun,
  onClose,
  onDispatched,
}: ScanControlModalProps) {
  const [source, setSource] = useState("");
  const [limit, setLimit] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRunning =
    !demoMode &&
    (workflowRun?.status === "queued" || workflowRun?.status === "in_progress");

  async function handleDispatch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (demoMode) return;
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: source || undefined,
          limit: limit.trim() ? Number(limit.trim()) : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Nie udało się uruchomić skanu.");
        setSubmitting(false);
        return;
      }

      onDispatched();
      onClose();
    } catch {
      setError("Błąd sieci podczas uruchamiania skanu.");
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxWidth: "480px" }}>
        <div className="modal-header">
          <h2 id="scan-modal-title" className="modal-title">
            Uruchom skan ofert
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

        {demoMode ? (
          <div className="demo-modal-notice" role="status">
            <Info
              size={16}
              aria-hidden="true"
              style={{ flexShrink: 0, marginTop: "2px" }}
            />
            <div>
              <strong>Wyłączone w trybie demo.</strong> Po zalogowaniu jako
              właściciel ten panel uruchamia workflow GitHub Actions, który
              skanuje portale z ofertami, ocenia dopasowanie przez LLM i
              zapisuje wyniki w bazie danych.
            </div>
          </div>
        ) : (
          <>
            {workflowRun && !workflowRun.configured && (
              <div className="error-box" style={{ marginBottom: "0.9rem" }}>
                Brak zmiennych <code>GITHUB_TOKEN</code> lub{" "}
                <code>GITHUB_DATA_REPO</code> po stronie serwera. Dodaj je w
                ustawieniach Vercela, aby odpalać skan z aplikacji.
              </div>
            )}

            {workflowRun?.configured && workflowRun.status && (
              <div className="info-box" style={{ marginBottom: "0.9rem" }}>
                <div>
                  <strong>Ostatni przebieg GitHub Actions:</strong>{" "}
                  {workflowRun.status === "completed"
                    ? workflowRun.conclusion === "success"
                      ? "Zakończony pomyślnie"
                      : `Zakończony (${workflowRun.conclusion ?? "nieznany"})`
                    : workflowRun.status === "in_progress"
                    ? "W trakcie działania..."
                    : "W kolejce..."}
                  {workflowRun.updated_at &&
                    ` · ${formatRelativeDate(workflowRun.updated_at)}`}
                </div>
                {workflowRun.html_url && (
                  <a
                    href={workflowRun.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="scan-banner-link"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.25rem",
                      marginTop: "0.3rem",
                    }}
                  >
                    Zobacz logi w GitHub Actions
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            )}
          </>
        )}

        <form className="login-form" onSubmit={handleDispatch}>
          <div className="field">
            <label htmlFor="scan-source">Portal (opcjonalnie)</label>
            <select
              id="scan-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              disabled={demoMode || submitting || isRunning}
            >
              <option value="">Wszystkie włączone portale</option>
              {AVAILABLE_SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label} ({s.value})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="scan-limit">Limit ocen LLM (opcjonalnie)</label>
            <input
              id="scan-limit"
              type="number"
              min={1}
              max={200}
              inputMode="numeric"
              placeholder="Bez limitu (wszystkie nowe)"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              disabled={demoMode || submitting || isRunning}
            />
          </div>

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          {demoMode ? (
            <button
              id="confirm-scan-btn"
              type="button"
              className="btn btn-primary"
              style={{ minHeight: "44px", width: "100%" }}
              disabled
            >
              <Lock size={15} aria-hidden="true" />
              Skanowanie wyłączone w demo
            </button>
          ) : (
            <button
              id="confirm-scan-btn"
              type="submit"
              className="btn btn-primary"
              style={{ minHeight: "44px", width: "100%" }}
              disabled={
                submitting ||
                isRunning ||
                (workflowRun !== null && !workflowRun.configured)
              }
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Wysyłanie polecenia...
                </>
              ) : isRunning ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Skan już trwa w GitHub Actions
                </>
              ) : (
                <>
                  <Play size={16} />
                  Odpal skan teraz
                </>
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
