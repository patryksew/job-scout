"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import type { ScanRunRow } from "@/lib/types";

interface SourceHealthModalProps {
  runs: ScanRunRow[];
  onClose: () => void;
}

export default function SourceHealthModal({
  runs,
  onClose,
}: SourceHealthModalProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const current = runs[selectedIdx] ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-health-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet">
        <div className="modal-header">
          <h2 id="source-health-title" className="modal-title">
            Kondycja źródeł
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

        {!current ? (
          <div className="empty-state">
            <h3>Brak zapisanych przebiegów</h3>
            <p>
              Statystyki portali pojawią się tutaj automatycznie po pierwszym skanie
              uruchomionym z włączonym zapisem do Supabase.
            </p>
          </div>
        ) : (
          <>
            {runs.length > 1 && (
              <div className="run-selector" role="tablist" aria-label="Ostatnie skany">
                {runs.map((run, idx) => (
                  <button
                    key={run.id}
                    type="button"
                    className="date-pill"
                    aria-pressed={idx === selectedIdx}
                    onClick={() => setSelectedIdx(idx)}
                  >
                    {idx === 0 ? "Ostatni" : `#${runs.length - idx}`} ·{" "}
                    <span className="mono-num">{formatDateTime(run.started_at)}</span>
                  </button>
                ))}
              </div>
            )}

            <p style={{ margin: "0 0 0.8rem", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
              Start: <span className="mono-num">{formatDateTime(current.started_at)}</span>
              {current.finished_at && (
                <>
                  {" · "}Koniec:{" "}
                  <span className="mono-num">{formatDateTime(current.finished_at)}</span>
                </>
              )}
            </p>

            <div className="metrics-strip">
              <div className="metric-tile">
                <div className="metric-val">{current.fetched}</div>
                <div className="metric-lbl">Pobrane</div>
              </div>
              <div className="metric-tile">
                <div className="metric-val">{current.duplicates_skipped}</div>
                <div className="metric-lbl">Duplikaty</div>
              </div>
              <div className="metric-tile">
                <div className="metric-val">{current.rule_rejected}</div>
                <div className="metric-lbl">Odrz. reguły</div>
              </div>
              <div className="metric-tile">
                <div className="metric-val">{current.llm_rejected}</div>
                <div className="metric-lbl">Odrz. LLM</div>
              </div>
              <div className="metric-tile">
                <div className="metric-val">{current.shortlisted}</div>
                <div className="metric-lbl">Rekomendowane</div>
              </div>
            </div>

            {current.source_stats && current.source_stats.length > 0 ? (
              <div className="health-table-wrap">
                <table className="health-table">
                  <thead>
                    <tr>
                      <th>Portal</th>
                      <th className="num">Pobrane</th>
                      <th className="num">Pre-filtr</th>
                      <th className="num">Duplikaty</th>
                      <th className="num">LLM</th>
                      <th className="num">Rek.</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.source_stats.map((st) => {
                      const hasError = Boolean(st.error);
                      const isDisabled = ["wyłączony", "pominięty"].includes(
                        st.status.toLowerCase()
                      );
                      const statusLabel = st.error ? `BŁĄD: ${st.error}` : st.status;
                      return (
                        <tr key={st.source}>
                          <td>
                            <strong>{st.source}</strong>
                          </td>
                          <td className="num">{st.fetched}</td>
                          <td className="num">{st.passed_prefilter}</td>
                          <td className="num">{st.duplicates_skipped}</td>
                          <td className="num">{st.llm_evaluated}</td>
                          <td className="num">{st.shortlisted}</td>
                          <td>
                            <span
                              className={`flag-chip ${
                                hasError
                                  ? "flag-chip-warn"
                                  : isDisabled
                                  ? ""
                                  : "flag-chip-ok"
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ fontSize: "0.86rem", color: "var(--ink-muted)" }}>
                Brak szczegółowych statystyk portali dla tego skanu.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
