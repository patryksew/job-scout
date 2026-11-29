import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchWorkspaceData } from "@/lib/queries";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { offers, scanRuns, error } = await fetchWorkspaceData(supabase);
  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json({ offers, scanRuns });
}
