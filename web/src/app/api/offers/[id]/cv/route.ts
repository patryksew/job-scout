import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import {
  buildContentDisposition,
  buildCvFilename,
  DocxTemplateError,
  extractDocxPlainText,
  renderCvDocx,
} from "@/lib/cv/docx";
import { CvConfigError } from "@/lib/cv/github";
import {
  resolveBaseCvDocx,
  resolveBaseCvMarkdown,
  resolvePrivateCvSystemPrompt,
} from "@/lib/cv/ownerConfig";
import {
  CvLlmError,
  detectOfferLanguage,
  generateTailoredCv,
  getCvLlmConfig,
} from "@/lib/cv/llm";
import {
  CV_STORAGE_BUCKET,
  DOCX_MIME,
  type CvLanguage,
  type OfferForCvGeneration,
} from "@/lib/cv/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface GeneratedCvRow {
  storage_path: string;
  file_name: string;
  language: string;
  model: string | null;
  generated_at: string;
  updated_at: string;
}

function parseOfferId(rawId: string): number | null {
  const parsed = Number(rawId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, "_").replace(/[\r\n]/g, " ");
}

function buildDocxResponse(
  bytes: Uint8Array,
  meta: {
    file_name: string;
    language: string;
    model: string | null;
    generated_at: string;
  }
): NextResponse {
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": DOCX_MIME,
      "Content-Disposition": buildContentDisposition(meta.file_name),
      "Cache-Control": "no-store",
      "X-CV-Filename": sanitizeHeaderValue(meta.file_name),
      "X-CV-Language": meta.language === "en" ? "en" : "pl",
      "X-CV-Model": sanitizeHeaderValue(meta.model ?? ""),
      "X-CV-Generated-At": sanitizeHeaderValue(meta.generated_at),
    },
  });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const offerId = parseOfferId(id);
  if (offerId === null) {
    return NextResponse.json(
      { error: "Nieprawidłowe ID oferty." },
      { status: 400 }
    );
  }

  const { data: cvRow, error: cvErr } = await supabase
    .from("generated_cvs")
    .select("storage_path,file_name,language,model,generated_at,updated_at")
    .eq("offer_id", offerId)
    .maybeSingle<GeneratedCvRow>();

  if (cvErr) {
    console.error(`GET /api/offers/${offerId}/cv DB error:`, cvErr.message);
    return NextResponse.json(
      { error: "Nie udało się odczytać metadanych CV." },
      { status: 500 }
    );
  }

  if (!cvRow) {
    return NextResponse.json(
      { error: "Nie znaleziono wygenerowanego CV dla tej oferty." },
      { status: 404 }
    );
  }

  const { data: blob, error: dlErr } = await supabase.storage
    .from(CV_STORAGE_BUCKET)
    .download(cvRow.storage_path);

  if (dlErr || !blob) {
    console.error(
      `GET /api/offers/${offerId}/cv storage download error:`,
      dlErr?.message ?? "empty blob"
    );
    return NextResponse.json(
      { error: "Plik CV nie został znaleziony w Storage. Wygeneruj nową wersję." },
      { status: 404 }
    );
  }

  const bytes = new Uint8Array(await blob.arrayBuffer());
  return buildDocxResponse(bytes, cvRow);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const offerId = parseOfferId(id);
  if (offerId === null) {
    return NextResponse.json(
      { error: "Nieprawidłowe ID oferty." },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    force?: unknown;
    language?: unknown;
  };
  const force = body?.force === true;
  const requestedLanguage: CvLanguage | null =
    body?.language === "pl" || body?.language === "en" ? body.language : null;

  if (!force) {
    const { data: cachedRow } = await supabase
      .from("generated_cvs")
      .select("storage_path,file_name,language,model,generated_at,updated_at")
      .eq("offer_id", offerId)
      .maybeSingle<GeneratedCvRow>();

    if (cachedRow) {
      const { data: blob } = await supabase.storage
        .from(CV_STORAGE_BUCKET)
        .download(cachedRow.storage_path);
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return buildDocxResponse(bytes, cachedRow);
      }
    }
  }

  const { data: offerRow, error: offerErr } = await supabase
    .from("offers")
    .select(
      "id,source,title,company,url,locations,workplace_type,experience_level,salary_min_pln,salary_max_pln,skills,description,evaluation"
    )
    .eq("id", offerId)
    .maybeSingle<OfferForCvGeneration>();

  if (offerErr) {
    console.error(`POST /api/offers/${offerId}/cv offer fetch error:`, offerErr.message);
    return NextResponse.json(
      { error: "Nie udało się pobrać szczegółów oferty z bazy." },
      { status: 500 }
    );
  }

  if (!offerRow) {
    return NextResponse.json({ error: "Nie znaleziono oferty." }, { status: 404 });
  }

  if (!offerRow.description || !String(offerRow.description).trim()) {
    return NextResponse.json(
      {
        error:
          "Ta oferta nie ma zapisanego pełnego opisu. Generowanie CV jest dostępne tylko dla nowych ofert z opisem.",
      },
      { status: 400 }
    );
  }

  const { apiKey, model: llmModel } = getCvLlmConfig();
  if (!apiKey || !llmModel) {
    return NextResponse.json(
      {
        error:
          "Brak zmiennych środowiskowych CV_LLM_API_KEY lub CV_LLM_MODEL po stronie serwera.",
      },
      { status: 503 }
    );
  }

  const targetLanguage: CvLanguage =
    requestedLanguage ??
    detectOfferLanguage(offerRow.title, String(offerRow.description));

  try {
    const [templateBuffer, masterCvMarkdown, privateSystemPrompt] =
      await Promise.all([
        resolveBaseCvDocx(supabase, targetLanguage),
        resolveBaseCvMarkdown(supabase, targetLanguage),
        resolvePrivateCvSystemPrompt(supabase),
      ]);
    const templatePlainText = extractDocxPlainText(templateBuffer);

    const { data: tailored, model } = await generateTailoredCv({
      offer: offerRow,
      masterCvMarkdown,
      templatePlainText,
      systemPrompt: privateSystemPrompt,
      targetLanguage,
    });

    const docxBuffer = renderCvDocx(templateBuffer, tailored);
    const docxBytes = new Uint8Array(docxBuffer);
    const fileName = buildCvFilename(
      offerRow.company,
      offerRow.title,
      targetLanguage
    );
    const storagePath = `offers/${offerId}/cv.docx`;

    const { error: uploadErr } = await supabase.storage
      .from(CV_STORAGE_BUCKET)
      .upload(storagePath, docxBytes, {
        upsert: true,
        contentType: DOCX_MIME,
      });

    if (uploadErr) {
      console.error(
        `POST /api/offers/${offerId}/cv storage upload error:`,
        uploadErr.message
      );
      return NextResponse.json(
        {
          error:
            "Nie udało się zapisać pliku CV w Supabase Storage. Sprawdź czy migracja 002_cv_generation.sql została uruchomiona.",
        },
        { status: 502 }
      );
    }

    const nowIso = new Date().toISOString();
    const { error: metaErr } = await supabase.from("generated_cvs").upsert(
      {
        offer_id: offerId,
        storage_path: storagePath,
        file_name: fileName,
        language: tailored.language,
        model,
        generated_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "offer_id" }
    );

    if (metaErr) {
      console.error(
        `POST /api/offers/${offerId}/cv metadata upsert error:`,
        metaErr.message
      );
      return NextResponse.json(
        { error: "Nie udało się zapisać metadanych wygenerowanego CV." },
        { status: 502 }
      );
    }

    return buildDocxResponse(docxBytes, {
      file_name: fileName,
      language: tailored.language,
      model,
      generated_at: nowIso,
    });
  } catch (err) {
    if (
      err instanceof CvConfigError ||
      err instanceof CvLlmError ||
      err instanceof DocxTemplateError
    ) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error(`POST /api/offers/${offerId}/cv unexpected error:`, err);
    return NextResponse.json(
      { error: "Wystąpił nieoczekiwany błąd podczas generowania CV." },
      { status: 500 }
    );
  }
}
