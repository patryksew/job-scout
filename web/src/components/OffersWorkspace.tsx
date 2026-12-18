"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BriefcaseBusiness,
  FileCheck2,
  FlaskConical,
  Info,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  getOfferSalaryRank,
  getOfferScore,
  normalizeOfferCities,
} from "@/lib/format";
import { matchesOfferSearch } from "@/lib/search";
import { createMockWorkspaceData } from "@/lib/mockData";
import { parseCvFilenameFromHeaders, triggerBlobDownload } from "@/lib/download";
import type {
  CvFeatureStatus,
  GeneratedCvMeta,
  GitHubWorkflowRunInfo,
  OfferRow,
  ScanRunRow,
  UserStatus,
} from "@/lib/types";
import CvTemplateTestModal from "./CvTemplateTestModal";
import OfferCard from "./OfferCard";
import ScanControlModal from "./ScanControlModal";
import SettingsModal from "./SettingsModal";
import SourceHealthModal from "./SourceHealthModal";

type StatusTab = UserStatus | "all";
type DateRangeKey = "today" | "3d" | "7d" | "30d" | "all";
type SortKey = "created_desc" | "score_desc" | "published_desc" | "salary_desc";

const PAGE_SIZE = 30;

interface OffersWorkspaceProps {
  initialOffers: OfferRow[];
  initialScanRuns: ScanRunRow[];
  initialCvStatus: CvFeatureStatus;
  mode: "demo" | "live";
  userEmail?: string;
}

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "new", label: "Nowe" },
  { key: "saved", label: "Zapisane" },
  { key: "applied", label: "Aplikowałem" },
  { key: "hidden", label: "Ukryte" },
  { key: "all", label: "Wszystkie" },
];

const DATE_RANGES: { key: DateRangeKey; label: string }[] = [
  { key: "today", label: "Dziś" },
  { key: "3d", label: "3 dni" },
  { key: "7d", label: "7 dni" },
  { key: "30d", label: "30 dni" },
  { key: "all", label: "Wszystko" },
];

function matchesDateRange(iso: string, range: DateRangeKey): boolean {
  if (range === "all") return true;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;

  const now = new Date();
  if (range === "today") {
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    return ts >= startOfToday;
  }
  const days = range === "3d" ? 3 : range === "7d" ? 7 : 30;
  return ts >= Date.now() - days * 86_400_000;
}

export default function OffersWorkspace({
  initialOffers,
  initialScanRuns,
  initialCvStatus,
  mode,
  userEmail,
}: OffersWorkspaceProps) {
  const router = useRouter();
  const isDemo = mode === "demo";

  const [offers, setOffers] = useState<OfferRow[]>(initialOffers);
  const [scanRuns, setScanRuns] = useState<ScanRunRow[]>(initialScanRuns);
  const [cvStatus, setCvStatus] = useState<CvFeatureStatus>(initialCvStatus);
  const [workflowRun, setWorkflowRun] = useState<GitHubWorkflowRunInfo | null>(null);

  // Filters & view state
  const [statusTab, setStatusTab] = useState<StatusTab>("new");
  const [dateRange, setDateRange] = useState<DateRangeKey>("30d");
  const [searchQuery, setSearchQuery] = useState("");
  const [minScore, setMinScore] = useState<string>("all");
  const [workplace, setWorkplace] = useState<string>("all");
  const [city, setCity] = useState<string>("all");
  const [source, setSource] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("created_desc");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  // Modals & UI feedback
  const [healthOpen, setHealthOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [cvTestOpen, setCvTestOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingIds, setPendingIds] = useState<Record<number, boolean>>({});
  const [cvPendingIds, setCvPendingIds] = useState<Record<number, boolean>>({});
  const [cvBannerDismissed, setCvBannerDismissed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const prevRunActiveRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const refreshOffersData = useCallback(async () => {
    if (isDemo) return;
    setRefreshing(true);
    try {
      const res = await fetch("/api/offers", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("Refresh failed");
      const data = (await res.json()) as {
        offers: OfferRow[];
        scanRuns: ScanRunRow[];
        cvStatus?: CvFeatureStatus;
      };
      setOffers(data.offers);
      setScanRuns(data.scanRuns);
      if (data.cvStatus) {
        setCvStatus(data.cvStatus);
      }
    } catch {
      showToast("Nie udało się odświeżyć ofert.");
    } finally {
      setRefreshing(false);
    }
  }, [isDemo, router, showToast]);

  const fetchWorkflowStatus = useCallback(async () => {
    if (isDemo) return;
    try {
      const res = await fetch("/api/scan", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { run: GitHubWorkflowRunInfo };
      setWorkflowRun(data.run);

      const isActive =
        data.run.status === "queued" || data.run.status === "in_progress";
      if (prevRunActiveRef.current && !isActive && data.run.status === "completed") {
        await refreshOffersData();
        showToast(
          data.run.conclusion === "success"
            ? "Skan zakończony — lista ofert została zaktualizowana."
            : "Skan zakończył się z błędem. Sprawdź logi GitHub Actions."
        );
      }
      prevRunActiveRef.current = isActive;
    } catch {
      // Ignore silent polling errors
    }
  }, [isDemo, refreshOffersData, showToast]);

  useEffect(() => {
    if (isDemo) return;
    let cancelled = false;
    fetch("/api/scan", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { run: GitHubWorkflowRunInfo } | null) => {
        if (!cancelled && data?.run) {
          setWorkflowRun(data.run);
          prevRunActiveRef.current =
            data.run.status === "queued" || data.run.status === "in_progress";
        }
      })
      .catch(() => {
        // Ignore silent initial check errors
      });
    return () => {
      cancelled = true;
    };
  }, [isDemo]);

  const isScanActive =
    !isDemo &&
    (workflowRun?.status === "queued" || workflowRun?.status === "in_progress");

  useEffect(() => {
    if (!isScanActive) return;
    const interval = setInterval(() => {
      fetchWorkflowStatus();
    }, 10_000);
    return () => clearInterval(interval);
  }, [isScanActive, fetchWorkflowStatus]);

  // Derived filter option lists
  const availableCities = useMemo(() => {
    const set = new Set<string>();
    for (const offer of offers) {
      for (const c of normalizeOfferCities(offer.locations)) {
        if (c !== "Nie podano") set.add(c);
      }
    }
    return Array.from(set).sort((a, b) => {
      if (a === "Warszawa") return -1;
      if (b === "Warszawa") return 1;
      return a.localeCompare(b, "pl");
    });
  }, [offers]);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    for (const offer of offers) {
      if (offer.source) set.add(offer.source);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [offers]);

  const statusCounts = useMemo(() => {
    const counts: Record<StatusTab, number> = {
      new: 0,
      saved: 0,
      applied: 0,
      hidden: 0,
      all: offers.length,
    };
    for (const o of offers) {
      if (o.user_status in counts) {
        counts[o.user_status] += 1;
      }
    }
    return counts;
  }, [offers]);

  const activeAdvancedFilterCount = useMemo(() => {
    let n = 0;
    if (minScore !== "all") n += 1;
    if (workplace !== "all") n += 1;
    if (city !== "all") n += 1;
    if (source !== "all") n += 1;
    return n;
  }, [minScore, workplace, city, source]);

  const filteredOffers = useMemo(() => {
    const q = searchQuery.trim();
    const minScoreNum = minScore === "all" ? null : Number(minScore);

    const list = offers.filter((offer) => {
      if (statusTab !== "all" && offer.user_status !== statusTab) {
        return false;
      }
      if (!matchesDateRange(offer.created_at, dateRange)) {
        return false;
      }
      if (minScoreNum !== null && getOfferScore(offer) < minScoreNum) {
        return false;
      }
      if (workplace !== "all" && offer.workplace_type !== workplace) {
        return false;
      }
      if (city !== "all") {
        const cities = normalizeOfferCities(offer.locations);
        if (!cities.includes(city)) return false;
      }
      if (source !== "all" && offer.source !== source) {
        return false;
      }
      if (q && !matchesOfferSearch(offer.title, offer.company, q)) {
        return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      const scoreA = getOfferScore(a);
      const scoreB = getOfferScore(b);
      const createdA = Date.parse(a.created_at) || 0;
      const createdB = Date.parse(b.created_at) || 0;
      const pubA = Date.parse(a.published_at || a.created_at) || 0;
      const pubB = Date.parse(b.published_at || b.created_at) || 0;

      if (sortBy === "score_desc") {
        if (scoreB !== scoreA) return scoreB - scoreA;
        return createdB - createdA;
      }
      if (sortBy === "published_desc") {
        if (pubB !== pubA) return pubB - pubA;
        return scoreB - scoreA;
      }
      if (sortBy === "salary_desc") {
        const salDiff = getOfferSalaryRank(b) - getOfferSalaryRank(a);
        if (salDiff !== 0) return salDiff;
        return scoreB - scoreA;
      }
      // created_desc
      if (createdB !== createdA) return createdB - createdA;
      return scoreB - scoreA;
    });
  }, [offers, statusTab, dateRange, searchQuery, minScore, workplace, city, source, sortBy]);

  const visibleOffers = useMemo(
    () => filteredOffers.slice(0, visibleLimit),
    [filteredOffers, visibleLimit]
  );

  function resetAllFilters() {
    setDateRange("all");
    setSearchQuery("");
    setMinScore("all");
    setWorkplace("all");
    setCity("all");
    setSource("all");
    setSortBy("created_desc");
    setVisibleLimit(PAGE_SIZE);
  }

  function resetDemoData() {
    const fresh = createMockWorkspaceData();
    setOffers(fresh.offers);
    setScanRuns(fresh.scanRuns);
    setStatusTab("new");
    setDateRange("30d");
    setSearchQuery("");
    setMinScore("all");
    setWorkplace("all");
    setCity("all");
    setSource("all");
    setSortBy("created_desc");
    setVisibleLimit(PAGE_SIZE);
    showToast("Przywrócono początkowe dane demo.");
  }

  async function handleStatusChange(offerId: number, nextStatus: UserStatus) {
    const previous = offers.find((o) => o.id === offerId);
    if (!previous) return;

    const updatedAt = new Date().toISOString();

    if (isDemo) {
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offerId
            ? { ...o, user_status: nextStatus, user_status_updated_at: updatedAt }
            : o
        )
      );

      const labelMap: Record<UserStatus, string> = {
        new: "Przywrócono do Nowych (tylko w tej sesji)",
        saved: "Dodano do Zapisanych (tylko w tej sesji)",
        applied: "Oznaczono jako Aplikowałem (tylko w tej sesji)",
        hidden: "Ukryto ofertę (tylko w tej sesji)",
      };
      showToast(labelMap[nextStatus]);
      return;
    }

    // Optimistic update in live mode
    setPendingIds((prev) => ({ ...prev, [offerId]: true }));
    setOffers((prev) =>
      prev.map((o) =>
        o.id === offerId
          ? { ...o, user_status: nextStatus, user_status_updated_at: updatedAt }
          : o
      )
    );

    try {
      const res = await fetch(`/api/offers/${offerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_status: nextStatus }),
      });

      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        throw new Error("Update failed");
      }

      const labelMap: Record<UserStatus, string> = {
        new: "Przywrócono do Nowych",
        saved: "Dodano do Zapisanych",
        applied: "Oznaczono jako Aplikowałem",
        hidden: "Ukryto ofertę",
      };
      showToast(labelMap[nextStatus]);
    } catch {
      // Rollback on error
      setOffers((prev) => prev.map((o) => (o.id === offerId ? previous : o)));
      showToast("Nie udało się zapisać statusu. Spróbuj ponownie.");
    } finally {
      setPendingIds((prev) => {
        const next = { ...prev };
        delete next[offerId];
        return next;
      });
    }
  }

  async function handleDownloadCv(offer: OfferRow) {
    if (isDemo) return;
    setCvPendingIds((prev) => ({ ...prev, [offer.id]: true }));
    try {
      const res = await fetch(`/api/offers/${offer.id}/cv`, {
        method: "GET",
        cache: "no-store",
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error || "Nie udało się pobrać pliku CV.");
        return;
      }
      const blob = await res.blob();
      const fileName = parseCvFilenameFromHeaders(
        res,
        offer.generated_cv?.file_name || `CV_${offer.company}.docx`
      );
      triggerBlobDownload(blob, fileName);
      showToast("Pobrano zapisane CV (.docx).");
    } catch {
      showToast("Błąd sieci podczas pobierania CV.");
    } finally {
      setCvPendingIds((prev) => {
        const next = { ...prev };
        delete next[offer.id];
        return next;
      });
    }
  }

  async function handleGenerateCv(offer: OfferRow, force: boolean) {
    if (isDemo) return;
    setCvPendingIds((prev) => ({ ...prev, [offer.id]: true }));
    try {
      const res = await fetch(`/api/offers/${offer.id}/cv`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error || "Nie udało się wygenerować CV.");
        return;
      }

      const blob = await res.blob();
      const fileName = parseCvFilenameFromHeaders(res, `CV_${offer.company}.docx`);
      const langHeader = res.headers.get("X-CV-Language");
      const language: "pl" | "en" = langHeader === "en" ? "en" : "pl";
      const model = res.headers.get("X-CV-Model")?.trim() || null;
      const generatedAt =
        res.headers.get("X-CV-Generated-At")?.trim() || new Date().toISOString();

      const nextMeta: GeneratedCvMeta = {
        offer_id: offer.id,
        file_name: fileName,
        language,
        model,
        generated_at: generatedAt,
        updated_at: generatedAt,
      };
      setOffers((prev) =>
        prev.map((o) =>
          o.id === offer.id ? { ...o, generated_cv: nextMeta } : o
        )
      );

      triggerBlobDownload(blob, fileName);
      showToast(
        force
          ? "Wygenerowano nową wersję CV (.docx)."
          : "Wygenerowano i pobrano CV (.docx)."
      );
    } catch {
      showToast("Błąd sieci podczas generowania CV.");
    } finally {
      setCvPendingIds((prev) => {
        const next = { ...prev };
        delete next[offer.id];
        return next;
      });
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <BriefcaseBusiness size={17} />
            </span>
            <div className="brand-text">
              <div className="brand-title-row">
                <h1 className="brand-title">Job-Scout</h1>
                {isDemo && <span className="demo-badge">DEMO</span>}
              </div>
              <span className="brand-sub">
                {isDemo
                  ? "Przykładowe oferty · podgląd publiczny"
                  : userEmail ?? "Zalogowany użytkownik"}
              </span>
            </div>
          </div>

          <div className="topbar-actions">
            {isDemo ? (
              <button
                id="open-scan-btn"
                type="button"
                className="btn btn-demo-disabled"
                title="Skanowanie jest wyłączone w trybie demo"
                onClick={() => setScanOpen(true)}
              >
                <Lock size={14} aria-hidden="true" />
                <span className="btn-label-desktop">Skanuj</span>
              </button>
            ) : (
              <button
                id="open-scan-btn"
                type="button"
                className="btn btn-primary"
                onClick={() => setScanOpen(true)}
              >
                {isScanActive ? (
                  <Loader2 size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Play size={15} aria-hidden="true" />
                )}
                <span>{isScanActive ? "Skan trwa..." : "Skanuj"}</span>
              </button>
            )}

            <button
              id="open-health-btn"
              type="button"
              className="btn"
              title="Kondycja źródeł"
              onClick={() => setHealthOpen(true)}
            >
              <Activity size={16} aria-hidden="true" />
              <span className="btn-label-desktop">Źródła</span>
            </button>

            {!isDemo && (
              <>
                <button
                  id="open-cv-test-btn"
                  type="button"
                  className="btn"
                  title="Test szablonu CV na sucho (0 tokenów)"
                  onClick={() => setCvTestOpen(true)}
                >
                  <FileCheck2 size={16} aria-hidden="true" />
                  <span className="btn-label-desktop">Test CV</span>
                </button>

                <button
                  id="open-settings-btn"
                  type="button"
                  className="btn"
                  title="Moje dane i konfiguracja"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Settings size={16} aria-hidden="true" />
                  <span className="btn-label-desktop">Dane</span>
                </button>
              </>
            )}

            {isDemo ? (
              <>
                <button
                  id="reset-demo-btn"
                  type="button"
                  className="btn btn-icon-only"
                  title="Przywróć początkowe dane demo"
                  aria-label="Przywróć początkowe dane demo"
                  onClick={resetDemoData}
                >
                  <RotateCcw size={16} aria-hidden="true" />
                </button>

                <Link
                  id="login-link-btn"
                  href="/login"
                  className="btn btn-primary"
                  title="Zaloguj się jako właściciel"
                >
                  <LogIn size={15} aria-hidden="true" />
                  <span>Zaloguj się</span>
                </Link>
              </>
            ) : (
              <>
                <button
                  id="refresh-offers-btn"
                  type="button"
                  className="btn btn-icon-only"
                  title="Odśwież oferty"
                  aria-label="Odśwież oferty"
                  disabled={refreshing}
                  onClick={refreshOffersData}
                >
                  <RefreshCw
                    size={16}
                    className={refreshing ? "spin" : ""}
                    aria-hidden="true"
                  />
                </button>

                <button
                  id="logout-btn"
                  type="button"
                  className="btn btn-icon-only"
                  title="Wyloguj"
                  aria-label="Wyloguj"
                  onClick={handleLogout}
                >
                  <LogOut size={16} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="main-container">
        {isDemo && (
          <div className="demo-banner" role="status">
            <div className="demo-banner-left">
              <FlaskConical size={16} aria-hidden="true" className="demo-banner-icon" />
              <span>
                <strong>Tryb demo</strong> — wyświetlane oferty i rekomendacje AI są
                przykładowe, a zmiany statusów zapisują się tylko w tej sesji.{" "}
                <Link href="/login" className="demo-banner-link">
                  Zaloguj się jako właściciel
                </Link>
                , aby zobaczyć własne oferty.
              </span>
            </div>
          </div>
        )}

        {!isDemo && isScanActive && (
          <div className="scan-banner" role="status">
            <div className="scan-banner-left">
              <Loader2 size={16} className="spin" aria-hidden="true" />
              <span>
                {workflowRun?.status === "queued"
                  ? "Skan czeka w kolejce GitHub Actions..."
                  : "Trwa skanowanie portali i ocena LLM..."}
              </span>
            </div>
            {workflowRun?.html_url && (
              <a
                href={workflowRun.html_url}
                target="_blank"
                rel="noopener noreferrer"
                className="scan-banner-link"
              >
                Logi →
              </a>
            )}
          </div>
        )}

        {!isDemo && !cvStatus.ready && !cvBannerDismissed && (
          <div className="cv-status-banner" role="status">
            <div className="cv-status-banner-left">
              <Info
                size={15}
                aria-hidden="true"
                style={{ flexShrink: 0, marginTop: "2px" }}
              />
              <span>
                <strong>Generowanie CV wyłączone:</strong>{" "}
                {cvStatus.reason ||
                  "Uzupełnij konfigurację szablonu base_cv.docx i zmiennych CV_LLM_*."}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-icon-only"
              aria-label="Zamknij komunikat o CV"
              onClick={() => setCvBannerDismissed(true)}
            >
              <X size={15} />
            </button>
          </div>
        )}

        <nav className="tabs-scroll" aria-label="Status ofert">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className="tab-pill"
              aria-pressed={statusTab === tab.key}
              onClick={() => {
                setStatusTab(tab.key);
                setVisibleLimit(PAGE_SIZE);
              }}
            >
              <span>{tab.label}</span>
              <span className="tab-count">{statusCounts[tab.key]}</span>
            </button>
          ))}
        </nav>

        <div className="search-bar">
          <span className="search-icon" aria-hidden="true">
            <Search size={16} />
          </span>
          <input
            id="offer-search-input"
            type="text"
            inputMode="search"
            className="search-input"
            aria-label="Szukaj po nazwie firmy lub ogłoszenia"
            placeholder="Szukaj po nazwie firmy lub ogłoszenia..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setVisibleLimit(PAGE_SIZE);
            }}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              aria-label="Wyczyść wyszukiwanie"
              onClick={() => {
                setSearchQuery("");
                setVisibleLimit(PAGE_SIZE);
              }}
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="toolbar-row">
          <div className="date-pills" role="group" aria-label="Zakres dat skanu">
            {DATE_RANGES.map((dr) => (
              <button
                key={dr.key}
                type="button"
                className="date-pill"
                aria-pressed={dateRange === dr.key}
                onClick={() => {
                  setDateRange(dr.key);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                {dr.label}
              </button>
            ))}
          </div>

          <div className="toolbar-right">
            <button
              id="toggle-filters-btn"
              type="button"
              className="btn"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>Filtry</span>
              {activeAdvancedFilterCount > 0 && (
                <span className="filter-badge">{activeAdvancedFilterCount}</span>
              )}
            </button>

            <select
              id="sort-offers-select"
              aria-label="Sortowanie ofert"
              className="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="created_desc">Najnowsze (data skanu)</option>
              <option value="score_desc">Dopasowanie (najwyższe)</option>
              <option value="published_desc">Data publikacji</option>
              <option value="salary_desc">Wynagrodzenie (najwyższe)</option>
            </select>
          </div>
        </div>

        {filtersOpen && (
          <section className="filters-panel" aria-label="Filtry szczegółowe">
            <div className="field">
              <label htmlFor="filter-score">Minimalne dopasowanie</label>
              <select
                id="filter-score"
                value={minScore}
                onChange={(e) => {
                  setMinScore(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                <option value="all">Wszystkie</option>
                <option value="10">10/10</option>
                <option value="9">≥ 9/10</option>
                <option value="8">≥ 8/10</option>
                <option value="7">≥ 7/10</option>
                <option value="6">≥ 6/10</option>
                <option value="5">≥ 5/10</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="filter-workplace">Tryb pracy</label>
              <select
                id="filter-workplace"
                value={workplace}
                onChange={(e) => {
                  setWorkplace(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                <option value="all">Wszystkie</option>
                <option value="remote">Zdalna (remote)</option>
                <option value="hybrid">Hybrydowa (hybrid)</option>
                <option value="onsite">Stacjonarna (onsite)</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="filter-city">Miasto</label>
              <select
                id="filter-city"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                <option value="all">Wszystkie</option>
                {availableCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="filter-source">Portal</label>
              <select
                id="filter-source"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                <option value="all">Wszystkie</option>
                {availableSources.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="filters-footer">
              <span>
                Pasuje: <strong className="mono-num">{filteredOffers.length}</strong> ofert
              </span>
              <button
                type="button"
                className="btn"
                onClick={resetAllFilters}
              >
                Resetuj filtry
              </button>
            </div>
          </section>
        )}

        <div className="results-bar">
          <span>
            Wyświetlane:{" "}
            <strong className="mono-num">
              {visibleOffers.length} / {filteredOffers.length}
            </strong>
          </span>
          {dateRange !== "all" && filteredOffers.length === 0 && statusCounts[statusTab] > 0 && (
            <button
              type="button"
              className="date-pill"
              onClick={() => setDateRange("all")}
              style={{ color: "var(--accent-ink)" }}
            >
              Pokaż cały okres ({statusCounts[statusTab]})
            </button>
          )}
        </div>

        {visibleOffers.length === 0 ? (
          <div className="empty-state">
            <h3>Brak ofert dla wybranych filtrów</h3>
            <p>
              {statusCounts[statusTab] > 0
                ? "W tej zakładce są oferty, ale zostały ukryte przez filtr daty lub kryteria szczegółowe."
                : "Nie ma jeszcze ofert w tej kategorii."}
            </p>
            {(dateRange !== "all" || activeAdvancedFilterCount > 0) && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={resetAllFilters}
              >
                Pokaż wszystkie w tej zakładce
              </button>
            )}
          </div>
        ) : (
          <section className="offers-list" aria-label="Lista rekomendowanych ofert">
            {visibleOffers.map((offer) => (
              <OfferCard
                key={offer.id}
                offer={offer}
                mode={mode}
                cvStatus={cvStatus}
                pending={Boolean(pendingIds[offer.id])}
                cvPending={Boolean(cvPendingIds[offer.id])}
                onStatusChange={handleStatusChange}
                onDownloadCv={handleDownloadCv}
                onGenerateCv={handleGenerateCv}
              />
            ))}
          </section>
        )}

        {filteredOffers.length > visibleOffers.length && (
          <div className="load-more-wrap">
            <button
              id="load-more-btn"
              type="button"
              className="btn"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
            >
              Pokaż więcej (pozostało{" "}
              <span className="mono-num">
                {filteredOffers.length - visibleOffers.length}
              </span>
              )
            </button>
          </div>
        )}
      </main>

      {healthOpen && (
        <SourceHealthModal
          runs={scanRuns}
          onClose={() => setHealthOpen(false)}
        />
      )}

      {scanOpen && (
        <ScanControlModal
          demoMode={isDemo}
          workflowRun={workflowRun}
          onClose={() => setScanOpen(false)}
          onDispatched={() => {
            prevRunActiveRef.current = true;
            setWorkflowRun((prev) => ({
              ...(prev ?? { configured: true }),
              configured: true,
              status: "queued",
            }));
            showToast("Skan uruchomiony w GitHub Actions!");
            setTimeout(() => {
              fetchWorkflowStatus();
            }, 4000);
          }}
        />
      )}

      {!isDemo && cvTestOpen && (
        <CvTemplateTestModal
          cvStatus={cvStatus}
          onClose={() => setCvTestOpen(false)}
          onRefreshStatus={refreshOffersData}
        />
      )}

      {!isDemo && settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onSaved={refreshOffersData}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
