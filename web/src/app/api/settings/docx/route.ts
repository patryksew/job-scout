import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import { buildContentDisposition } from "@/lib/cv/docx";
import { CvConfigError } from "@/lib/cv/github";
import {
  OWNER_ASSETS_BUCKET,
  OWNER_DOCX_PATH,
  readOwnerConfig,
  resolveBaseCvDocx,
} from "@/lib/cv/ownerConfig";
import { DOCX_MIME } from "@/lib/cv/types";

export const runtime = "nodejs";

const MAX_DOCX_BYTES = 10 * 1024 * 1024;

export async function GET() {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  try {
    const cfg = await readOwnerConfig(supabase);
    if (!cfg?.docx_storage_path) {
      return NextResponse.json(
        { error: "Brak szablonu base_cv.docx w Supabase." },
        { status: 404 }
      );
    }
    const buffer = await resolveBaseCvDocx(supabase);
    const fileName = cfg.docx_file_name?.trim() || "base_cv.docx";
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": DOCX_MIME,
        "Content-Disposition": buildContentDisposition(fileName),
        "Cache-Control": "no-store",
        "X-CV-Filename": fileName.replace(/[^\x20-\x7e]/g, "_"),
      },
    });
  } catch (err) {
    if (err instanceof CvConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("GET /api/settings/docx unexpected error:", err);
    return NextResponse.json(
      { error: "Nie udało się pobrać pliku base_cv.docx." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Nieprawidłowy format żądania (oczekiwano multipart/form-data)." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Nie wybrano pliku .docx." },
      { status: 400 }
    );
  }

  if (!file.name.toLowerCase().endsWith(".docx")) {
    return NextResponse.json(
      { error: "Dozwolone są wyłącznie pliki z rozszerzeniem .docx." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_DOCX_BYTES) {
    return NextResponse.json(
      { error: "Plik .docx musi być niepusty i mniejszy niż 10 MB." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return NextResponse.json(
      { error: "Wybrany plik nie jest prawidłowym archiwum Word (.docx)." },
      { status: 400 }
    );
  }

  const { error: uploadErr } = await supabase.storage
    .from(OWNER_ASSETS_BUCKET)
    .upload(OWNER_DOCX_PATH, bytes, {
      upsert: true,
      contentType: DOCX_MIME,
    });

  if (uploadErr) {
    console.error("POST /api/settings/docx storage error:", uploadErr.message);
    return NextResponse.json(
      {
        error:
          "Nie udało się zapisać pliku w Supabase Storage. Upewnij się, że migracja 003_owner_config.sql została uruchomiona.",
      },
      { status: 500 }
    );
  }

  const nowIso = new Date().toISOString();
  const safeName = file.name.slice(0, 120);
  const { error: dbErr } = await supabase.from("owner_config").upsert(
    {
      singleton: true,
      docx_storage_path: OWNER_DOCX_PATH,
      docx_file_name: safeName,
      docx_updated_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: "singleton" }
  );

  if (dbErr) {
    console.error("POST /api/settings/docx metadata error:", dbErr.message);
    return NextResponse.json(
      { error: "Nie udało się zapisać metadanych szablonu .docx." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    docx_file_name: safeName,
    docx_updated_at: nowIso,
  });
}

export async function DELETE() {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  await supabase.storage.from(OWNER_ASSETS_BUCKET).remove([OWNER_DOCX_PATH]);
  const nowIso = new Date().toISOString();
  const { error } = await supabase.from("owner_config").upsert(
    {
      singleton: true,
      docx_storage_path: null,
      docx_file_name: null,
      docx_updated_at: null,
      updated_at: nowIso,
    },
    { onConflict: "singleton" }
  );

  if (error) {
    console.error("DELETE /api/settings/docx metadata error:", error.message);
    return NextResponse.json(
      { error: "Nie udało się usunąć metadanych szablonu .docx." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
