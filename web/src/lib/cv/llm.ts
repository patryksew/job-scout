import { CvConfigError } from "./github";
import {
  CV_SECTION_IDS,
  type CvEducationItem,
  type CvExperienceItem,
  type CvLanguage,
  type CvProjectItem,
  type CvSectionId,
  type CvSectionItem,
  type CvSkillGroup,
  type OfferForCvGeneration,
  type TailoredCvData,
} from "./types";

const MAX_DESCRIPTION_CHARS = 24_000;

export class CvLlmError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "CvLlmError";
    this.status = status;
  }
}

export function getCvLlmConfig() {
  const apiKey = process.env.CV_LLM_API_KEY?.trim() || "";
  const baseUrl = (
    process.env.CV_LLM_BASE_URL?.trim() || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");
  const model = process.env.CV_LLM_MODEL?.trim() || "";
  const reasoningEffort = process.env.CV_LLM_REASONING_EFFORT?.trim() || "";
  return { apiKey, baseUrl, model, reasoningEffort };
}

export const TAILORED_CV_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "language",
    "target_role",
    "summary",
    "experience",
    "projects",
    "skills",
    "education",
    "languages",
    "section_order",
  ],
  properties: {
    language: { type: "string", enum: ["pl", "en"] },
    section_order: {
      type: "array",
      items: {
        type: "string",
        enum: [...CV_SECTION_IDS],
      },
    },
    target_role: { type: "string" },
    summary: { type: "string" },
    experience: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["role", "company", "period", "location", "bullets"],
        properties: {
          role: { type: "string" },
          company: { type: "string" },
          period: { type: "string" },
          location: { type: "string" },
          bullets: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },
    projects: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "tech", "period", "bullets"],
        properties: {
          name: { type: "string" },
          tech: { type: "string" },
          period: { type: "string" },
          bullets: {
            type: "array",
            items: { type: "string" },
          },
        },
      },
    },
    skills: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "items"],
        properties: {
          category: { type: "string" },
          items: { type: "string" },
        },
      },
    },
    education: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["school", "degree", "period"],
        properties: {
          school: { type: "string" },
          degree: { type: "string" },
          period: { type: "string" },
        },
      },
    },
    languages: { type: "string" },
  },
} as const;

function cleanPlainText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/\r\n/g, "\n")
    .trim();
}

function cleanBulletText(value: unknown): string {
  const cleaned = cleanPlainText(value);
  return cleaned.replace(/^[\s•●▪◦\-–—*]+/, "").trim();
}

function localizedHeadings(language: CvLanguage) {
  if (language === "en") {
    return {
      heading_summary: "Professional Summary",
      heading_experience: "Work Experience",
      heading_projects: "Selected Projects",
      heading_skills: "Technical Skills",
      heading_education: "Education",
      heading_languages: "Languages",
      rodo_clause:
        "I agree to the processing of personal data provided in this document for realising the recruitment process pursuant to the Personal Data Protection Act of 10 May 2018 (Journal of Laws 2018, item 1000) and in agreement with Regulation (EU) 2016/679 of the European Parliament and of the Council of 27 April 2016 on the protection of natural persons with regard to the processing of personal data and on the free movement of such data, and repealing Directive 95/46/EC (General Data Protection Regulation).",
    };
  }

  return {
    heading_summary: "Profil zawodowy",
    heading_experience: "Doświadczenie zawodowe",
    heading_projects: "Wybrane projekty",
    heading_skills: "Umiejętności",
    heading_education: "Wykształcenie",
    heading_languages: "Języki",
    rodo_clause:
      "Wyrażam zgodę na przetwarzanie moich danych osobowych dla potrzeb niezbędnych do realizacji procesu rekrutacji zgodnie z Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 z dnia 27 kwietnia 2016 r. w sprawie ochrony osób fizycznych w związku z przetwarzaniem danych osobowych i w sprawie swobodnego przepływu takich danych oraz uchylenia dyrektywy 95/46/WE (RODO).",
  };
}

export function parseAndNormalizeTailoredCv(rawJson: unknown): TailoredCvData {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    throw new CvLlmError("Model LLM zwrócił nieprawidłową strukturę JSON dla CV.");
  }

  const obj = rawJson as Record<string, unknown>;
  const language: CvLanguage = obj.language === "en" ? "en" : "pl";
  const target_role = cleanPlainText(obj.target_role);
  const summary = cleanPlainText(obj.summary);

  if (!summary) {
    throw new CvLlmError("Model LLM zwrócił pusty profil zawodowy (summary).");
  }

  const rawExp = Array.isArray(obj.experience) ? obj.experience : [];
  const experience: CvExperienceItem[] = rawExp
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const rawBullets = Array.isArray(item.bullets) ? item.bullets : [];
      const bullets = rawBullets
        .map(cleanBulletText)
        .filter(Boolean)
        .map((text) => ({ text }));
      return {
        role: cleanPlainText(item.role),
        company: cleanPlainText(item.company),
        period: cleanPlainText(item.period),
        location: cleanPlainText(item.location),
        bullets,
        bullets_text: bullets.map((b) => b.text).join("\n"),
      };
    })
    .filter((item) => Boolean(item.role || item.company || item.bullets.length > 0));

  const rawProj = Array.isArray(obj.projects) ? obj.projects : [];
  const projects: CvProjectItem[] = rawProj
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const rawBullets = Array.isArray(item.bullets) ? item.bullets : [];
      const bullets = rawBullets
        .map(cleanBulletText)
        .filter(Boolean)
        .map((text) => ({ text }));
      return {
        name: cleanPlainText(item.name),
        tech: cleanPlainText(item.tech),
        period: cleanPlainText(item.period),
        bullets,
        bullets_text: bullets.map((b) => b.text).join("\n"),
      };
    })
    .filter((item) => Boolean(item.name || item.bullets.length > 0));

  const rawSkills = Array.isArray(obj.skills) ? obj.skills : [];
  const skills: CvSkillGroup[] = rawSkills
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      category: cleanPlainText(item.category),
      items: cleanPlainText(item.items),
    }))
    .filter((item) => Boolean(item.category || item.items));

  const skills_flat = skills
    .map((g) => (g.category && g.items ? `${g.category}: ${g.items}` : g.items || g.category))
    .filter(Boolean)
    .join(" | ");

  const rawEdu = Array.isArray(obj.education) ? obj.education : [];
  const education: CvEducationItem[] = rawEdu
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      school: cleanPlainText(item.school),
      degree: cleanPlainText(item.degree),
      period: cleanPlainText(item.period),
    }))
    .filter((item) => Boolean(item.school || item.degree));

  const languages = cleanPlainText(obj.languages);
  const headings = localizedHeadings(language);
  const section_order = normalizeSectionOrder(obj.section_order);
  const sections = buildSections(section_order, {
    summary,
    experience,
    projects,
    skills,
    skills_flat,
    education,
    languages,
    headings,
  });

  return {
    language,
    target_role,
    summary,
    experience,
    projects,
    skills,
    skills_flat,
    education,
    languages,
    ...headings,
    section_order,
    sections,
  };
}

export function detectOfferLanguage(title: string, description: string): CvLanguage {
  const sample = `${title}\n${description}`.toLowerCase();
  const polishDiacritics = (sample.match(/[ąćęłńóśźż]/g) ?? []).length;
  const polishMarkers =
    sample.match(
      /\b(wymagania|oferujemy|doświadczenie|stanowisko|obowiązki|umiejętności|praca|zespół|mile widziane|znajomość|tworzenie|rozwój|wykształcenie|zadania|będziesz|nasz|twoje|wynagrodzenie)\b/g
    )?.length ?? 0;
  const englishMarkers =
    sample.match(
      /\b(requirements|responsibilities|experience|benefits|we offer|you will|skills|team|nice to have|knowledge|software|development|role|about us|position|qualifications|engineering)\b/g
    )?.length ?? 0;

  if (polishDiacritics >= 5 || polishMarkers > englishMarkers) {
    return "pl";
  }
  if (englishMarkers > 0) {
    return "en";
  }
  return "pl";
}

function normalizeSectionOrder(raw: unknown): CvSectionId[] {
  const validSet = new Set<string>(CV_SECTION_IDS);
  const result: CvSectionId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        const cleaned = item.trim().toLowerCase();
        if (validSet.has(cleaned) && !result.includes(cleaned as CvSectionId)) {
          result.push(cleaned as CvSectionId);
        }
      }
    }
  }
  for (const id of CV_SECTION_IDS) {
    if (!result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}

function buildSections(
  order: CvSectionId[],
  content: {
    summary: string;
    experience: CvExperienceItem[];
    projects: CvProjectItem[];
    skills: CvSkillGroup[];
    skills_flat: string;
    education: CvEducationItem[];
    languages: string;
    headings: ReturnType<typeof localizedHeadings>;
  }
): CvSectionItem[] {
  const titleMap: Record<CvSectionId, string> = {
    summary: content.headings.heading_summary,
    experience: content.headings.heading_experience,
    projects: content.headings.heading_projects,
    skills: content.headings.heading_skills,
    education: content.headings.heading_education,
    languages: content.headings.heading_languages,
  };

  const items: CvSectionItem[] = [];
  for (const id of order) {
    const hasData =
      (id === "summary" && Boolean(content.summary)) ||
      (id === "experience" && content.experience.length > 0) ||
      (id === "projects" && content.projects.length > 0) ||
      (id === "skills" && content.skills.length > 0) ||
      (id === "education" && content.education.length > 0) ||
      (id === "languages" && Boolean(content.languages));

    if (!hasData) continue;

    items.push({
      id,
      title: titleMap[id],
      is_summary: id === "summary",
      is_experience: id === "experience",
      is_projects: id === "projects",
      is_skills: id === "skills",
      is_education: id === "education",
      is_languages: id === "languages",
      summary: id === "summary" ? content.summary : "",
      experience: id === "experience" ? content.experience : [],
      projects: id === "projects" ? content.projects : [],
      skills: id === "skills" ? content.skills : [],
      skills_flat: id === "skills" ? content.skills_flat : "",
      education: id === "education" ? content.education : [],
      languages: id === "languages" ? content.languages : "",
    });
  }
  return items;
}

function stripJsonCodeFence(content: string): string {
  const trimmed = content.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

function buildUserPrompt(params: {
  offer: OfferForCvGeneration;
  masterCvMarkdown: string | null;
  templatePlainText: string;
  targetLanguage?: CvLanguage;
}): string {
  const { offer, masterCvMarkdown, templatePlainText } = params;

  const locations = Array.isArray(offer.locations)
    ? offer.locations.map(String).filter(Boolean).join(", ")
    : "";

  const skillsList = Array.isArray(offer.skills)
    ? offer.skills
        .map((s) => {
          if (typeof s === "string") return s;
          if (s && typeof s === "object") {
            const name = String((s as { name?: unknown }).name ?? "").trim();
            const level = (s as { level?: unknown }).level;
            if (!name) return "";
            return level !== null && level !== undefined && String(level).trim()
              ? `${name} (${String(level)})`
              : name;
          }
          return "";
        })
        .filter(Boolean)
        .join(", ")
    : "";

  let salaryText = "Nieujawnione";
  if (offer.salary_min_pln !== null || offer.salary_max_pln !== null) {
    salaryText = `${offer.salary_min_pln ?? "?"} – ${offer.salary_max_pln ?? "?"} PLN`;
  }

  const evalObj =
    offer.evaluation && typeof offer.evaluation === "object"
      ? (offer.evaluation as {
          one_line_pitch?: unknown;
          cv_focus_tips?: unknown;
          red_flags?: unknown;
        })
      : null;

  const cvTips = Array.isArray(evalObj?.cv_focus_tips)
    ? evalObj.cv_focus_tips.map(String).filter(Boolean)
    : [];
  const pitch = typeof evalObj?.one_line_pitch === "string" ? evalObj.one_line_pitch : "";

  const rawDesc = (offer.description || "").trim();
  const description =
    rawDesc.length > MAX_DESCRIPTION_CHARS
      ? `${rawDesc.slice(0, MAX_DESCRIPTION_CHARS)}\n\n[...treść ogłoszenia skrócona...]`
      : rawDesc;

  const langLabel = params.targetLanguage === "en" ? "en" : "pl";
  const masterSections: string[] = [];
  if (masterCvMarkdown) {
    masterSections.push(`### Bazowe CV (base_cv_${langLabel}.md):\n${masterCvMarkdown}`);
  }
  if (templatePlainText) {
    masterSections.push(
      `### Tekst wyciągnięty z szablonu Word (base_cv_${langLabel}.docx):\n${templatePlainText}`
    );
  }

  return [
    `## DANE KANDYDATA (MASTER CV — język: ${langLabel.toUpperCase()})`,
    `Modyfikujesz gotowe bazowe CV w języku ${langLabel.toUpperCase()}. Ustaw w JSON "language": "${langLabel}" i wszystkie pola zwróć w języku ${langLabel.toUpperCase()} (nie tłumacz między językami).`,
    masterSections.join("\n\n") || "Brak dodatkowego opisu Master CV.",
    ``,
    `## DOCELOWA OFERTA PRACY`,
    `- Portal: ${offer.source}`,
    `- Stanowisko: ${offer.title}`,
    `- Firma: ${offer.company}`,
    `- Tryb pracy: ${offer.workplace_type}`,
    `- Lokalizacje: ${locations || "Nie podano"}`,
    `- Poziom: ${offer.experience_level || "Nie podano"}`,
    `- Widełki: ${salaryText}`,
    `- Tagi umiejętności: ${skillsList || "Brak"}`,
    `- URL: ${offer.url}`,
    pitch ? `- Wstępna ocena dopasowania: ${pitch}` : "",
    cvTips.length > 0
      ? `- Wskazówki pod CV (cv_focus_tips):\n${cvTips.map((t) => `  * ${t}`).join("\n")}`
      : "",
    ``,
    `### Pełny opis oferty:`,
    description,
  ]
    .filter((line) => line !== "")
    .join("\n");
}

async function callChatCompletion(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  reasoningEffort: string;
  messages: Array<{ role: "system" | "user"; content: string }>;
  useStrictSchema: boolean;
}): Promise<Response> {
  const payload: Record<string, unknown> = {
    model: params.model,
    messages: params.messages,
    response_format: params.useStrictSchema
      ? {
          type: "json_schema",
          json_schema: {
            name: "tailored_cv",
            strict: true,
            schema: TAILORED_CV_JSON_SCHEMA,
          },
        }
      : { type: "json_object" },
  };

  if (params.reasoningEffort) {
    payload.reasoning_effort = params.reasoningEffort;
  } else {
    payload.temperature = 0.25;
  }

  return fetch(`${params.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(48_000),
  });
}

export function resolveCvSystemPrompt(repoPrompt?: string | null): string {
  const envPrompt = process.env.CV_LLM_SYSTEM_PROMPT?.trim();
  if (envPrompt) return envPrompt;
  const privateRepoPrompt = repoPrompt?.trim();
  if (privateRepoPrompt) return privateRepoPrompt;
  throw new CvConfigError(
    "Brak prywatnego promptu systemowego CV. Dodaj config/cv_system_prompt.md w prywatnym repozytorium lub ustaw zmienną CV_LLM_SYSTEM_PROMPT po stronie serwera.",
    503
  );
}

export async function generateTailoredCv(params: {
  offer: OfferForCvGeneration;
  masterCvMarkdown: string | null;
  templatePlainText: string;
  systemPrompt?: string | null;
  targetLanguage?: CvLanguage;
}): Promise<{ data: TailoredCvData; model: string }> {
  const { apiKey, baseUrl, model, reasoningEffort } = getCvLlmConfig();
  if (!apiKey || !model) {
    throw new CvConfigError(
      "Brak zmiennych środowiskowych CV_LLM_API_KEY lub CV_LLM_MODEL po stronie serwera.",
      503
    );
  }

  const systemPrompt = resolveCvSystemPrompt(params.systemPrompt);
  const userPrompt = buildUserPrompt(params);
  let res: Response;
  try {
    res = await callChatCompletion({
      baseUrl,
      apiKey,
      model,
      reasoningEffort,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      useStrictSchema: true,
    });

    if (res.status === 400 || res.status === 422) {
      const schemaText = JSON.stringify(TAILORED_CV_JSON_SCHEMA, null, 2);
      res = await callChatCompletion({
        baseUrl,
        apiKey,
        model,
        reasoningEffort,
        messages: [
          {
            role: "system",
            content: `${systemPrompt}\n\nZwróć wyłącznie poprawny obiekt JSON zgodny z poniższym schematem JSON Schema:\n\`\`\`json\n${schemaText}\n\`\`\``,
          },
          { role: "user", content: userPrompt },
        ],
        useStrictSchema: false,
      });
    }
  } catch (err) {
    console.error("CV LLM request failed:", err);
    throw new CvLlmError(
      "Przekroczono czas oczekiwania lub błąd połączenia z modelem LLM do generowania CV.",
      502
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(`CV LLM returned HTTP ${res.status}:`, errText.slice(0, 600));
    throw new CvLlmError(
      `Model LLM do CV zwrócił błąd (${res.status}). Sprawdź konfigurację CV_LLM_* w ustawieniach Vercela.`,
      502
    );
  }

  const jsonBody = (await res.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const rawContent = jsonBody.choices?.[0]?.message?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    throw new CvLlmError("Model LLM nie zwrócił treści JSON dla CV.", 502);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonCodeFence(rawContent));
  } catch {
    console.error("Invalid JSON from CV LLM:", rawContent.slice(0, 400));
    throw new CvLlmError("Odpowiedź modelu LLM nie była poprawnym formatem JSON.", 502);
  }

  return {
    data: parseAndNormalizeTailoredCv(parsed),
    model,
  };
}
