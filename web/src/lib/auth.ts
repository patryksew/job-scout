import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";

export type OwnerCheck =
  | { ok: true; user: User }
  | { ok: false; user: User | null; response: NextResponse };

/**
 * Returns true only for the single owner registered in `private.app_owner`
 * (see supabase/migrations/002_owner_only_access.sql). Fails closed on any error.
 */
export async function isOwner(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_owner");
  if (error) {
    console.error("is_owner RPC failed:", error.message);
    return false;
  }
  return data === true;
}

/**
 * Auth guard for API routes: 401 when not logged in, 403 when logged in but not the owner.
 */
export async function requireOwner(supabase: SupabaseClient): Promise<OwnerCheck> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      user: null,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  if (!(await isOwner(supabase))) {
    return {
      ok: false,
      user,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { ok: true, user };
}
