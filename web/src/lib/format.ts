import type { OfferRow } from "./types";

const CITY_ALIASES: Record<string, string> = {
  warsaw: "Warszawa",
  warzawa: "Warszawa",
  warszawa: "Warszawa",
  krakow: "Kraków",
  cracow: "Kraków",
  "kraków": "Kraków",
  wroclaw: "Wrocław",
  "wrocław": "Wrocław",
  gdansk: "Gdańsk",
  "gdańsk": "Gdańsk",
  lodz: "Łódź",
  "łódź": "Łódź",
  poznan: "Poznań",
  "poznań": "Poznań",
};

export function normalizeOfferCities(locations: string[] | null | undefined): string[] {
  if (!Array.isArray(locations) || locations.length === 0) {
    return ["Nie podano"];
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of locations) {
    const cleaned = String(raw ?? "").trim();
    if (!cleaned) continue;
    const canonical = CITY_ALIASES[cleaned.toLowerCase()] ?? cleaned;
    const key = canonical.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(canonical);
    }
  }
  return normalized.length > 0 ? normalized : ["Nie podano"];
}

export function formatSalary(minPln: number | null, maxPln: number | null): string | null {
  if (minPln == null && maxPln == null) {
    return null;
  }
  const fmt = (val: number) => val.toLocaleString("pl-PL").replace(/\u00a0/g, " ");
  if (minPln != null && maxPln != null) {
    if (minPln === maxPln) return `${fmt(minPln)} PLN`;
    return `${fmt(minPln)} – ${fmt(maxPln)} PLN`;
  }
  if (minPln != null) return `od ${fmt(minPln)} PLN`;
  return `do ${fmt(maxPln!)} PLN`;
}

export function formatWorkplace(workplace: string): string {
  switch (workplace.toLowerCase()) {
    case "remote":
      return "Zdalna";
    case "hybrid":
      return "Hybrydowa";
    case "onsite":
      return "Stacjonarna";
    default:
      return workplace;
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pl-PL", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatRelativeDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";

  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "przed chwilą";
  if (diffMin < 60) return `${diffMin} min temu`;

  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} godz. temu`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "wczoraj";
  if (diffDays < 7) return `${diffDays} dni temu`;

  return formatShortDate(iso);
}

export function getOfferScore(offer: OfferRow): number {
  return offer.evaluation?.match_score ?? offer.match_score ?? 0;
}

export function getOfferSalaryRank(offer: OfferRow): number {
  if (offer.salary_max_pln != null) return offer.salary_max_pln;
  if (offer.salary_min_pln != null) return offer.salary_min_pln;
  return -1;
}
