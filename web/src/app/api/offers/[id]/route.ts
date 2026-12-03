import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import { USER_STATUS_VALUES, type UserStatus } from "@/lib/types";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const offerId = Number(id);
  if (!Number.isInteger(offerId) || offerId <= 0) {
    return NextResponse.json({ error: "Nieprawidłowe ID oferty." }, { status: 400 });
  }

  let body: { user_status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Nieprawidłowy format JSON." }, { status: 400 });
  }

  const nextStatus = body.user_status;
  if (
    typeof nextStatus !== "string" ||
    !USER_STATUS_VALUES.includes(nextStatus as UserStatus)
  ) {
    return NextResponse.json(
      { error: "Nieprawidłowy status oferty." },
      { status: 400 }
    );
  }

  const updatedAt = new Date().toISOString();
  const { data, error } = await supabase
    .from("offers")
    .update({
      user_status: nextStatus,
      user_status_updated_at: updatedAt,
    })
    .eq("id", offerId)
    .select("id,user_status,user_status_updated_at")
    .single();

  if (error) {
    console.error(`PATCH /api/offers/${offerId} failed:`, error.message);
    return NextResponse.json(
      { error: "Nie udało się zaktualizować statusu oferty." },
      { status: 500 }
    );
  }

  return NextResponse.json({ offer: data });
}
