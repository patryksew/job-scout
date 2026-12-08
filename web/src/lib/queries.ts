import type { SupabaseClient } from "@supabase/supabase-js";
import type { GeneratedCvMeta, OfferRow, ScanRunRow } from "./types";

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
  "has_description",
].join(",");

export async function fetchWorkspaceData(supabase: SupabaseClient): Promise<{
  offers: OfferRow[];
  scanRuns: ScanRunRow[];
  error: string | null;
}> {
  const [offersRes, runsRes, cvsRes] = await Promise.all([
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
    supabase
      .from("generated_cvs")
      .select("offer_id,file_name,language,model,generated_at,updated_at")
      .limit(1000),
  ]);

  if (offersRes.error) {
    return { offers: [], scanRuns: [], error: offersRes.error.message };
  }

  const cvByOfferId = new Map<number, GeneratedCvMeta>();
  if (cvsRes.error) {
    console.warn("generated_cvs query failed:", cvsRes.error.message);
  } else {
    for (const cv of (cvsRes.data ?? []) as unknown as GeneratedCvMeta[]) {
      cvByOfferId.set(cv.offer_id, cv);
    }
  }

  const rawOffers = (offersRes.data ?? []) as unknown as Array<
    Omit<OfferRow, "has_description" | "generated_cv"> & {
      has_description?: boolean | null;
    }
  >;
  const offers: OfferRow[] = rawOffers.map((row) => ({
    ...row,
    has_description: Boolean(row.has_description),
    generated_cv: cvByOfferId.get(row.id) ?? null,
  }));

  return {
    offers,
    scanRuns: (runsRes.data ?? []) as unknown as ScanRunRow[],
    error: runsRes.error ? runsRes.error.message : null,
  };
}
