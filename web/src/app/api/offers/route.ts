import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchWorkspaceData } from "@/lib/queries";
import { requireOwner } from "@/lib/auth";
import { checkCvFeatureStatusWithSupabase } from "@/lib/cv/ownerConfig";

export async function GET() {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const [{ offers, scanRuns, error }, cvStatus] = await Promise.all([
    fetchWorkspaceData(supabase),
    checkCvFeatureStatusWithSupabase(supabase),
  ]);
  if (error) {
    console.error("GET /api/offers failed:", error);
    return NextResponse.json(
      { error: "Nie udało się pobrać danych z bazy." },
      { status: 500 }
    );
  }

  return NextResponse.json({ offers, scanRuns, cvStatus });
}
