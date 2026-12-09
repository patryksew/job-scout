import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import type { CvLanguage, TailoredCvData } from "./types";

export class DocxTemplateError extends Error {
  readonly status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.name = "DocxTemplateError";
    this.status = status;
  }
}

const POLISH_CHAR_MAP: Record<string, string> = {
  ą: "a",
  ć: "c",
  ę: "e",
  ł: "l",
  ń: "n",
  ó: "o",
  ś: "s",
  ź: "z",
  ż: "z",
  Ą: "A",
  Ć: "C",
  Ę: "E",
  Ł: "L",
  Ń: "N",
  Ó: "O",
  Ś: "S",
  Ź: "Z",
  Ż: "Z",
};

function foldPolishChars(input: string): string {
  return input.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/g, (ch) => POLISH_CHAR_MAP[ch] ?? ch);
}

function slugPart(input: string, maxLen: number, fallback: string): string {
  const folded = foldPolishChars(input.normalize("NFKC"));
  const cleaned = folded
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const slice = cleaned.slice(0, maxLen).replace(/_+$/g, "");
  return slice || fallback;
}

export function buildCvFilename(
  company: string,
  title: string,
  language: CvLanguage
): string {
  const companySlug = slugPart(company, 28, "Firma");
  const titleSlug = slugPart(title, 44, "Stanowisko");
  const langTag = language === "en" ? "EN" : "PL";
  const combined = `CV_${companySlug}_${titleSlug}_${langTag}`;
  return `${combined.slice(0, 85).replace(/_+$/g, "")}.docx`;
}

export function buildContentDisposition(fileName: string): string {
  const safeAscii = fileName
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\;\r\n]/g, "_");
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

export function extractDocxPlainText(templateBuffer: Buffer): string {
  try {
    const zip = new PizZip(templateBuffer);
    const docXml = zip.file("word/document.xml")?.asText();
    if (!docXml) return "";

    return docXml
      .replace(/<w:br[^>]*\/>/gi, "\n")
      .replace(/<\/w:p>/gi, "\n")
      .replace(/<\/w:tc>/gi, " | ")
      .replace(/<\/w:tr>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } catch {
    return "";
  }
}

export interface RenderCvReport {
  buffer: Buffer;
  detectedTags: string[];
  unknownTags: string[];
}

function safeTagParser(tag: string, detectedTags?: Set<string>) {
  const trimmed = tag.trim();
  if (trimmed && detectedTags) {
    detectedTags.add(trimmed);
  }
  const segments = trimmed.split(".").filter(Boolean);

  return {
    get(scope: unknown) {
      if (trimmed === ".") {
        if (scope && typeof scope === "object" && "text" in scope) {
          return (scope as { text: unknown }).text;
        }
        return scope;
      }

      let current: unknown = scope;
      for (const key of segments) {
        if (
          key === "__proto__" ||
          key === "constructor" ||
          key === "prototype"
        ) {
          return undefined;
        }
        if (
          current === null ||
          current === undefined ||
          typeof current !== "object"
        ) {
          return undefined;
        }
        if (!Object.prototype.hasOwnProperty.call(current, key)) {
          return undefined;
        }
        current = (current as Record<string, unknown>)[key];
      }
      return current;
    },
  };
}

function formatDocxtemplaterError(err: unknown): string {
  if (!err || typeof err !== "object") {
    return "Nie udało się wyrenderować szablonu base_cv.docx.";
  }

  const errObj = err as {
    message?: unknown;
    properties?: {
      explanation?: unknown;
      xtag?: unknown;
      errors?: Array<{
        message?: unknown;
        properties?: {
          explanation?: unknown;
          xtag?: unknown;
          id?: unknown;
        };
      }>;
    };
  };

  const subErrors = errObj.properties?.errors;
  if (Array.isArray(subErrors) && subErrors.length > 0) {
    const details = subErrors
      .slice(0, 5)
      .map((sub) => {
        const tag = sub.properties?.xtag ? `{${String(sub.properties.xtag)}}` : "";
        const exp =
          sub.properties?.explanation || sub.message || sub.properties?.id || "";
        return [tag, String(exp)].filter(Boolean).join(": ");
      })
      .filter(Boolean);
    if (details.length > 0) {
      return `Błąd składni znaczników w szablonie base_cv.docx: ${details.join(" | ")}`;
    }
  }

  const xtag = errObj.properties?.xtag ? `{${String(errObj.properties.xtag)}}` : "";
  const explanation =
    errObj.properties?.explanation || errObj.message || "Nieznany błąd szablonu.";
  return `Błąd szablonu base_cv.docx${xtag ? ` (${xtag})` : ""}: ${String(explanation)}`;
}

export function renderCvDocxWithReport(
  templateBuffer: Buffer,
  data: TailoredCvData
): RenderCvReport {
  let zip: PizZip;
  try {
    zip = new PizZip(templateBuffer);
  } catch {
    throw new DocxTemplateError(
      "Plik base_cv.docx nie jest prawidłowym archiwum Word (.docx).",
      422
    );
  }

  const detectedTags = new Set<string>();
  const unknownTags = new Set<string>();

  try {
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      nullGetter: (part) => {
        const rawVal = (part as { value?: unknown } | undefined)?.value;
        if (typeof rawVal === "string") {
          const trimmed = rawVal.trim();
          if (trimmed) {
            unknownTags.add(trimmed);
          }
        }
        return "";
      },
      parser: (tag) => safeTagParser(tag, detectedTags),
    });
    doc.render(data);
    const buffer = doc.getZip().generate({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
    return {
      buffer,
      detectedTags: Array.from(detectedTags).sort(),
      unknownTags: Array.from(unknownTags).sort(),
    };
  } catch (err) {
    throw new DocxTemplateError(formatDocxtemplaterError(err), 422);
  }
}

export function renderCvDocx(
  templateBuffer: Buffer,
  data: TailoredCvData
): Buffer {
  return renderCvDocxWithReport(templateBuffer, data).buffer;
}
