import assert from "node:assert/strict";
import test from "node:test";
import PizZip from "pizzip";
import {
  buildContentDisposition,
  buildCvFilename,
  DocxTemplateError,
  extractDocxPlainText,
  renderCvDocx,
  renderCvDocxWithReport,
} from "../src/lib/cv/docx";
import {
  detectOfferLanguage,
  parseAndNormalizeTailoredCv,
  resolveCvSystemPrompt,
} from "../src/lib/cv/llm";
import { getSampleTailoredCv } from "../src/lib/cv/sample";

function buildMinimalDocx(documentBodyXml: string): Buffer {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${documentBodyXml}
  </w:body>
</w:document>`
  );
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

function paragraphXml(text: string): string {
  return `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
}

const SAMPLE_DOCX_TEMPLATE = buildMinimalDocx(
  [
    paragraphXml("{target_role}"),
    paragraphXml("{heading_summary}"),
    paragraphXml("{summary}"),
    paragraphXml("{heading_experience}"),
    paragraphXml("{#experience}"),
    paragraphXml("{role} | {company} ({period}) {location}"),
    paragraphXml("{#bullets}"),
    paragraphXml("- {text}"),
    paragraphXml("{/bullets}"),
    paragraphXml("{/experience}"),
    paragraphXml("{heading_projects}"),
    paragraphXml("{#projects}"),
    paragraphXml("{name} [{tech}] {period}"),
    paragraphXml("{#bullets}"),
    paragraphXml("- {text}"),
    paragraphXml("{/bullets}"),
    paragraphXml("{/projects}"),
    paragraphXml("{heading_skills}"),
    paragraphXml("{#skills}"),
    paragraphXml("{category}: {items}"),
    paragraphXml("{/skills}"),
    paragraphXml("{heading_education}"),
    paragraphXml("{#education}"),
    paragraphXml("{school} - {degree} ({period})"),
    paragraphXml("{/education}"),
    paragraphXml("{heading_languages}"),
    paragraphXml("{languages}"),
    paragraphXml("{rodo_clause}"),
  ].join("\n")
);

test("parseAndNormalizeTailoredCv cleans bullets/markdown and localizes PL & EN headings/RODO", () => {
  const pl = parseAndNormalizeTailoredCv({
    language: "pl",
    target_role: "**Python & AI Engineer**",
    summary: "Doświadczony **backend developer** w Python & Go.",
    experience: [
      {
        role: "Backend Developer",
        company: "Viropay",
        period: "04.2024 - 01.2025",
        location: "Warszawa",
        bullets: [
          "- Budowa **REST API** w Go i PostgreSQL",
          "• Integracja OpenAI API <v1>",
        ],
      },
    ],
    projects: [
      {
        name: "Hybrid RAG",
        tech: "Python, LangChain",
        period: "2025",
        bullets: ["* Wyszukiwanie BM25s + ChromaDB"],
      },
    ],
    skills: [
      { category: "Backend", items: "Python, Go, PostgreSQL" },
      { category: "AI", items: "RAG, LLM" },
    ],
    education: [{ school: "WWSI", degree: "Informatyka", period: "2024 - 2028" }],
    languages: "Polski (ojczysty), Angielski (C1)",
  });

  assert.equal(pl.language, "pl");
  assert.equal(pl.target_role, "Python & AI Engineer");
  assert.equal(pl.summary, "Doświadczony backend developer w Python & Go.");
  assert.equal(pl.experience[0].bullets[0].text, "Budowa REST API w Go i PostgreSQL");
  assert.equal(pl.experience[0].bullets[1].text, "Integracja OpenAI API <v1>");
  assert.equal(
    pl.experience[0].bullets_text,
    "Budowa REST API w Go i PostgreSQL\nIntegracja OpenAI API <v1>"
  );
  assert.equal(pl.projects[0].bullets[0].text, "Wyszukiwanie BM25s + ChromaDB");
  assert.equal(pl.skills_flat, "Backend: Python, Go, PostgreSQL | AI: RAG, LLM");
  assert.equal(pl.heading_experience, "Doświadczenie zawodowe");
  assert.match(pl.rodo_clause, /RODO/);

  const en = parseAndNormalizeTailoredCv({
    language: "en",
    target_role: "AI Backend Engineer",
    summary: "Software engineer building Python & LLM backends.",
    experience: [],
    projects: [],
    skills: [],
    education: [],
    languages: "Polish (Native), English (C1)",
  });

  assert.equal(en.language, "en");
  assert.equal(en.heading_summary, "Professional Summary");
  assert.equal(en.heading_experience, "Work Experience");
  assert.equal(en.heading_skills, "Technical Skills");
  assert.match(en.rodo_clause, /General Data Protection Regulation/);
});

test("renderCvDocx renders PL and EN templates, escapes XML chars, and leaves no placeholders", () => {
  const plainExtracted = extractDocxPlainText(SAMPLE_DOCX_TEMPLATE);
  assert.match(plainExtracted, /\{summary\}/);

  for (const lang of ["pl", "en"] as const) {
    const tailored = parseAndNormalizeTailoredCv({
      language: lang,
      target_role: lang === "pl" ? "Python & AI Engineer" : "Senior Python & AI Engineer",
      summary:
        lang === "pl"
          ? "Specjalista Python & AI (<3 lata doświadczenia)."
          : "Python & AI engineer (<3 years experience).",
      experience: [
        {
          role: "Backend Developer",
          company: "Acme & Co",
          period: "2024 - 2025",
          location: "Warszawa",
          bullets: ["API w Pythonie & Go <async>"],
        },
      ],
      projects: [
        {
          name: "Call Me Maybe",
          tech: "Python, FSM",
          period: "2025",
          bullets: ["Constrained decoding JSON & pytest"],
        },
      ],
      skills: [{ category: "Core", items: "Python, SQL & Docker" }],
      education: [{ school: "WWSI", degree: "BSc CS", period: "2024-2028" }],
      languages: "PL, EN (C1)",
    });

    const outBuf = renderCvDocx(SAMPLE_DOCX_TEMPLATE, tailored);
    assert.equal(outBuf[0], 0x50);
    assert.equal(outBuf[1], 0x4b);

    const outZip = new PizZip(outBuf);
    const outXml = outZip.file("word/document.xml")?.asText() ?? "";
    assert.ok(outXml.length > 0);
    assert.equal(/\{[^}]+\}/.test(outXml), false, "No unrendered template tags should remain");
    assert.match(outXml, /Acme &amp; Co/);
    assert.match(outXml, /&lt;3/);
    assert.match(outXml, /&lt;async&gt;/);

    const renderedText = extractDocxPlainText(outBuf);
    if (lang === "pl") {
      assert.match(renderedText, /Doświadczenie zawodowe/);
      assert.match(renderedText, /RODO/);
    } else {
      assert.match(renderedText, /Work Experience/);
      assert.match(renderedText, /General Data Protection Regulation/);
    }
  }
});

test("buildCvFilename and buildContentDisposition normalize Polish chars safely", () => {
  const fileName = buildCvFilename(
    "Żółć & Spółka Sp. z o.o.",
    "Inżynier Python / AI (Warszawa)",
    "pl"
  );
  assert.equal(
    fileName,
    "CV_Zolc_Spolka_Sp_z_o_o_Inzynier_Python_AI_Warszawa_PL.docx"
  );

  const cd = buildContentDisposition(fileName);
  assert.match(cd, /^attachment; filename="CV_.*_PL\.docx"; filename\*=UTF-8''/);
});

test("renderCvDocx throws DocxTemplateError cleanly on malformed template tag", () => {
  const malformedDocx = buildMinimalDocx(paragraphXml("Hello {unclosed"));
  const tailored = parseAndNormalizeTailoredCv({
    language: "pl",
    target_role: "Developer",
    summary: "Summary text",
    experience: [],
    projects: [],
    skills: [],
    education: [],
    languages: "PL",
  });

  assert.throws(
    () => renderCvDocx(malformedDocx, tailored),
    (err: unknown) =>
      err instanceof DocxTemplateError &&
      err.status === 422 &&
      err.message.includes("base_cv.docx")
  );
});

test("renderCvDocx renders {#bullets}{.}{/bullets} identically to {#bullets}{text}{/bullets}", () => {
  const dotTemplate = buildMinimalDocx(
    [
      paragraphXml("{#experience}"),
      paragraphXml("{#bullets}{.}{/bullets}"),
      paragraphXml("{/experience}"),
    ].join("\n")
  );
  const textTemplate = buildMinimalDocx(
    [
      paragraphXml("{#experience}"),
      paragraphXml("{#bullets}{text}{/bullets}"),
      paragraphXml("{/experience}"),
    ].join("\n")
  );

  const tailored = parseAndNormalizeTailoredCv({
    language: "pl",
    target_role: "Backend Engineer",
    summary: "Summary",
    experience: [
      {
        role: "Dev",
        company: "Acme",
        period: "2024",
        location: "Warszawa",
        bullets: ["Pierwszy punkt & testy", "Drugi punkt <FastAPI>"],
      },
    ],
    projects: [],
    skills: [],
    education: [],
    languages: "PL",
  });

  const dotOut = extractDocxPlainText(renderCvDocx(dotTemplate, tailored));
  const textOut = extractDocxPlainText(renderCvDocx(textTemplate, tailored));
  assert.equal(dotOut, textOut);
  assert.match(dotOut, /Pierwszy punkt & testy/);
  assert.match(dotOut, /Drugi punkt <FastAPI>/);
});

test("renderCvDocxWithReport renders sample PL/EN CV cleanly and reports detected/unknown tags", () => {
  for (const lang of ["pl", "en"] as const) {
    const sample = getSampleTailoredCv(lang);
    const report = renderCvDocxWithReport(SAMPLE_DOCX_TEMPLATE, sample);

    assert.deepEqual(report.unknownTags, []);
    for (const expectedTag of [
      "summary",
      "experience",
      "projects",
      "skills",
      "education",
      "rodo_clause",
      "target_role",
      "languages",
    ]) {
      assert.ok(
        report.detectedTags.includes(expectedTag),
        `Expected detectedTags to include ${expectedTag}`
      );
    }

    const text = extractDocxPlainText(report.buffer);
    assert.match(text, new RegExp(sample.heading_experience));
    assert.match(text, new RegExp(sample.experience[0].company));
  }

  const typoDocx = buildMinimalDocx(
    [
      paragraphXml("{sumary}"),
      paragraphXml("{#projects}"),
      paragraphXml("{name} - {company}"),
      paragraphXml("{/projects}"),
    ].join("\n")
  );
  const typoReport = renderCvDocxWithReport(typoDocx, getSampleTailoredCv("pl"));
  assert.ok(typoReport.unknownTags.includes("sumary"));
  assert.ok(typoReport.unknownTags.includes("company"));

  const plainDocx = buildMinimalDocx(paragraphXml("Plain CV without template tags"));
  const plainReport = renderCvDocxWithReport(plainDocx, getSampleTailoredCv("pl"));
  assert.deepEqual(plainReport.detectedTags, []);
  assert.deepEqual(plainReport.unknownTags, []);
});

test("resolveCvSystemPrompt fails closed when missing and prefers CV_LLM_SYSTEM_PROMPT over private repo prompt", () => {
  const prev = process.env.CV_LLM_SYSTEM_PROMPT;
  try {
    delete process.env.CV_LLM_SYSTEM_PROMPT;
    assert.throws(
      () => resolveCvSystemPrompt(null),
      (err: unknown) =>
        err instanceof Error &&
        err.name === "CvConfigError" &&
        (err as { status?: number }).status === 503 &&
        err.message.includes("cv_system_prompt.md")
    );
    assert.throws(
      () => resolveCvSystemPrompt("   "),
      (err: unknown) =>
        err instanceof Error &&
        err.name === "CvConfigError" &&
        (err as { status?: number }).status === 503
    );

    assert.equal(resolveCvSystemPrompt("  Secret repo prompt  "), "Secret repo prompt");

    process.env.CV_LLM_SYSTEM_PROMPT = "  Env override prompt  ";
    assert.equal(resolveCvSystemPrompt("Secret repo prompt"), "Env override prompt");
  } finally {
    if (prev === undefined) {
      delete process.env.CV_LLM_SYSTEM_PROMPT;
    } else {
      process.env.CV_LLM_SYSTEM_PROMPT = prev;
    }
  }
});

test("detectOfferLanguage distinguishes Polish and English job postings", () => {
  assert.equal(
    detectOfferLanguage(
      "Python Backend Developer",
      "Wymagania: doświadczenie w Python, oferujemy pracę hybrydową w Warszawie."
    ),
    "pl"
  );
  assert.equal(
    detectOfferLanguage(
      "Senior Python Engineer (AI)",
      "Requirements: 3+ years of experience with Python, FastAPI and PostgreSQL. Responsibilities: design scalable services. We offer flexible hours."
    ),
    "en"
  );
});

test("renderCvDocx renders reorderable {#sections} strictly in LLM section_order", () => {
  const reorderTemplate = buildMinimalDocx(
    [
      paragraphXml("{#sections}"),
      paragraphXml("{#is_summary}[SUMMARY]{summary}{/is_summary}"),
      paragraphXml("{#is_skills}[SKILLS]{#skills}{category}:{items}{/skills}{/is_skills}"),
      paragraphXml("{#is_experience}[EXPERIENCE]{#experience}{role}@{company}{/experience}{/is_experience}"),
      paragraphXml("{#is_projects}[PROJECTS]{#projects}{name}{/projects}{/is_projects}"),
      paragraphXml("{#is_education}[EDUCATION]{#education}{school}{/education}{/is_education}"),
      paragraphXml("{#is_languages}[LANGUAGES]{languages}{/is_languages}"),
      paragraphXml("{/sections}"),
    ].join("\n")
  );

  const tailored = parseAndNormalizeTailoredCv({
    language: "pl",
    section_order: ["skills", "projects", "summary", "experience"],
    target_role: "Python Engineer",
    summary: "Short bio",
    experience: [
      {
        role: "Backend Dev",
        company: "Acme",
        period: "2024",
        location: "Warszawa",
        bullets: ["Built APIs"],
      },
    ],
    projects: [
      {
        name: "Hybrid RAG",
        tech: "Python",
        period: "2025",
        bullets: ["Search"],
      },
    ],
    skills: [{ category: "Core", items: "Python, SQL" }],
    education: [{ school: "WWSI", degree: "CS", period: "2024-2028" }],
    languages: "PL, EN",
  });

  const out = extractDocxPlainText(renderCvDocx(reorderTemplate, tailored));
  const idxSkills = out.indexOf("[SKILLS]");
  const idxProjects = out.indexOf("[PROJECTS]");
  const idxSummary = out.indexOf("[SUMMARY]");
  const idxExp = out.indexOf("[EXPERIENCE]");
  const idxEdu = out.indexOf("[EDUCATION]");
  const idxLang = out.indexOf("[LANGUAGES]");

  assert.ok(idxSkills >= 0 && idxProjects > idxSkills);
  assert.ok(idxSummary > idxProjects);
  assert.ok(idxExp > idxSummary);
  // Missing sections from section_order are appended in default order without dropping data.
  assert.ok(idxEdu > idxExp && idxLang > idxEdu);
});
