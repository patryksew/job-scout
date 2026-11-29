"use client";

import {
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  EyeOff,
  MapPin,
  Laptop,
  Banknote,
  Calendar,
} from "lucide-react";
import {
  formatRelativeDate,
  formatSalary,
  formatShortDate,
  formatWorkplace,
  getOfferScore,
  normalizeOfferCities,
} from "@/lib/format";
import type { OfferRow, UserStatus } from "@/lib/types";

interface OfferCardProps {
  offer: OfferRow;
  pending: boolean;
  onStatusChange: (offerId: number, nextStatus: UserStatus) => void;
}

export default function OfferCard({
  offer,
  pending,
  onStatusChange,
}: OfferCardProps) {
  const score = getOfferScore(offer);
  const scoreClass =
    score >= 8 ? "score-high" : score >= 6 ? "score-mid" : "score-low";

  const cities = normalizeOfferCities(offer.locations);
  const salaryLabel = formatSalary(offer.salary_min_pln, offer.salary_max_pln);
  const evaluation = offer.evaluation;
  const redFlags = evaluation?.red_flags ?? [];
  const cvTips = evaluation?.cv_focus_tips ?? [];

  const toggleStatus = (target: UserStatus) => {
    const next: UserStatus = offer.user_status === target ? "new" : target;
    onStatusChange(offer.id, next);
  };

  return (
    <article className="offer-card" data-offer-id={offer.id}>
      <div className="card-top">
        <div className="card-source-row">
          <span className="card-company">{offer.company}</span>
          <span aria-hidden="true">·</span>
          <span className="source-tag">{offer.source}</span>
          <span aria-hidden="true">·</span>
          <span
            title={`Zeskanowano: ${formatShortDate(offer.created_at)}${
              offer.published_at
                ? ` | Opublikowano: ${formatShortDate(offer.published_at)}`
                : ""
            }`}
          >
            {formatRelativeDate(offer.created_at)}
          </span>
        </div>

        <span className={`score-pill ${scoreClass}`} aria-label={`Dopasowanie ${score} na 10`}>
          {score}/10
        </span>
      </div>

      <a
        className="card-title-link"
        href={offer.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>{offer.title}</span>
        <ExternalLink size={15} className="card-title-icon" aria-hidden="true" />
      </a>

      <div className="card-facts">
        <span className="fact-item">
          <Laptop size={14} aria-hidden="true" />
          {formatWorkplace(offer.workplace_type)}
        </span>
        <span className="fact-item">
          <MapPin size={14} aria-hidden="true" />
          {cities.join(", ")}
        </span>
        <span className="fact-item">
          <Banknote size={14} aria-hidden="true" />
          {salaryLabel ? (
            <span className="fact-salary">{salaryLabel}</span>
          ) : (
            <span className="fact-salary-muted">Nieujawnione</span>
          )}
        </span>
        {offer.published_at && (
          <span className="fact-item" title="Data publikacji na portalu">
            <Calendar size={14} aria-hidden="true" />
            <span className="mono-num">{formatShortDate(offer.published_at)}</span>
          </span>
        )}
      </div>

      {evaluation?.one_line_pitch && (
        <p className="card-pitch">{evaluation.one_line_pitch}</p>
      )}

      <div className="flags-row">
        {redFlags.length > 0 ? (
          redFlags.map((flag, idx) => (
            <span key={idx} className="flag-chip flag-chip-warn">
              {flag}
            </span>
          ))
        ) : (
          <span className="flag-chip flag-chip-ok">Brak red flags</span>
        )}
      </div>

      {cvTips.length > 0 && (
        <details className="tips-details">
          <summary>
            <span>Wskazówki pod CV ({cvTips.length})</span>
            <ChevronDown size={15} aria-hidden="true" />
          </summary>
          <ul className="tips-list">
            {cvTips.map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </details>
      )}

      <div className="card-actions">
        <button
          type="button"
          className={`action-btn ${
            offer.user_status === "saved" ? "action-btn-saved" : ""
          }`}
          aria-pressed={offer.user_status === "saved"}
          disabled={pending}
          onClick={() => toggleStatus("saved")}
        >
          <Bookmark size={15} aria-hidden="true" />
          <span>{offer.user_status === "saved" ? "Zapisano" : "Zapisz"}</span>
        </button>

        <button
          type="button"
          className={`action-btn ${
            offer.user_status === "applied" ? "action-btn-applied" : ""
          }`}
          aria-pressed={offer.user_status === "applied"}
          disabled={pending}
          onClick={() => toggleStatus("applied")}
        >
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>Aplikowałem</span>
        </button>

        <button
          type="button"
          className={`action-btn ${
            offer.user_status === "hidden" ? "action-btn-hidden" : ""
          }`}
          aria-pressed={offer.user_status === "hidden"}
          disabled={pending}
          onClick={() => toggleStatus("hidden")}
        >
          <EyeOff size={15} aria-hidden="true" />
          <span>{offer.user_status === "hidden" ? "Ukryta" : "Ukryj"}</span>
        </button>
      </div>
    </article>
  );
}
