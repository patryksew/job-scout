import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth";
import {
  buildContentDisposition,
  DocxTemplateError,
  renderCvDocxWithReport,
} from "@/lib/cv/docx";
import { CvConfigError } from "@/lib/cv/github";
import { resolveBaseCvDocx } from "@/lib/cv/ownerConfig";
import { getSampleTailoredCv } from "@/lib/cv/sample";
import { DOCX_MIME, type CvLanguage } from "@/lib/cv/types";

export const runtime = "nodejs";
export const maxDuration = 30;

function formatTagListHeader(tags: string[], maxChars = 500): string {
  if (tags.length === 0) return "";
  const joined = tags
    .map((t) => t.replace(/[^\x20-\x7e]/g, "_").replace(/[\r\n]/g, ""))
    .join(", ");
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars - 3)}...`;
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireOwner(supabase);
  if (!auth.ok) {
    return auth.response;
  }

  const body = (await request.json().catch(() => ({}))) as {
    language?: unknown;
  };
  const language: CvLanguage = body?.language === "en" ? "en" : "pl";

  try {
    const templateBuffer = await resolveBaseCvDocx(supabase, language);
    const { buffer, detectedTags, unknownTags } = renderCvDocxWithReport(
      templateBuffer,
      getSampleTailoredCv(language)
    );
    const fileName = language === "en" ? "CV_TEST_EN.docx" : "CV_TEST_PL.docx";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": DOCX_MIME,
        "Content-Disposition": buildContentDisposition(fileName),
        "Cache-Control": "no-store",
        "X-CV-Filename": fileName,
        "X-CV-Language": language,
        "X-CV-Detected-Count": String(detectedTags.length),
        "X-CV-Detected-Tags": formatTagListHeader(detectedTags, 500),
        "X-CV-Unknown-Tags": formatTagListHeader(unknownTags, 500),
      },
    });
  } catch (err) {
    if (err instanceof CvConfigError || err instanceof DocxTemplateError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/cv/test unexpected error:", err);
    return NextResponse.json(
      { error: "Wystąpił nieoczekiwany błąd podczas testu szablonu CV." },
      { status: 500 }
    );
  }
}
