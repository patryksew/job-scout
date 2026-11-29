import type { SupabaseClient } from "@supabase/supabase-js";
import type { OfferRow, ScanRunRow } from "./types";

const OFFER_SELECT_COLUMNS = [
  "id",
  "source",
  "external_id",
  "title",
  "company",
  "url",
  "locations",
  "workplace_type",
  "experience_level",
  "salary_min_pln",
  "salary_max_pln",
  "skills",
  "status",
  "match_score",
  "evaluation",
  "published_at",
  "created_at",
  "user_status",
  "user_status_updated_at",
].join(",");

export async function fetchWorkspaceData(supabase: SupabaseClient): Promise<{
  offers: OfferRow[];
  scanRuns: ScanRunRow[];
  error: string | null;
}> {
  const [offersRes, runsRes] = await Promise.all([
    supabase
      .from("offers")
      .select(OFFER_SELECT_COLUMNS)
      .eq("status", "shortlisted")
      .order("created_at", { ascending: false })
      .order("match_score", { ascending: false, nullsFirst: false })
      .limit(1000),
    supabase
      .from("scan_runs")
      .select(
        "id,started_at,finished_at,fetched,duplicates_skipped,rule_rejected,llm_rejected,shortlisted,dry_run,source_stats"
      )
      .order("started_at", { ascending: false })
      .limit(5),
  ]);

  if (offersRes.error) {
    return { offers: [], scanRuns: [], error: offersRes.error.message };
  }

  return {
    offers: (offersRes.data ?? []) as unknown as OfferRow[],
    scanRuns: (runsRes.data ?? []) as unknown as ScanRunRow[],
    error: runsRes.error ? runsRes.error.message : null,
  };
}
