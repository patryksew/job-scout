#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, "..");

function printUsage() {
  console.log(`Użycie:
  npm run test:cv-template -- <ścieżka-do-base_cv.docx> [--lang pl|en] [--out wynik.docx]

Przykłady:
  npm run test:cv-template -- ../../job-scout-data/config/base_cv.docx
  npm run test:cv-template -- ../../job-scout-data/config/base_cv.docx --lang en --out /tmp/cv_test_en.docx`);
}

function parseArgs(argv) {
  let inputPath = "";
  let lang = "pl";
  let outPath = "";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      printUsage();
      process.exit(0);
    } else if (arg === "--lang") {
      const val = (argv[i + 1] || "").toLowerCase();
      if (val !== "pl" && val !== "en") {
        console.error("Błąd: --lang musi mieć wartość 'pl' lub 'en'.");
        process.exit(1);
      }
      lang = val;
      i += 1;
    } else if (arg === "--out") {
      const val = argv[i + 1];
      if (!val) {
        console.error("Błąd: --out wymaga podania ścieżki pliku wyjściowego.");
        process.exit(1);
      }
      outPath = val;
      i += 1;
    } else if (arg.startsWith("-")) {
      console.error(`Błąd: nieznana flaga '${arg}'.`);
      printUsage();
      process.exit(1);
    } else if (!inputPath) {
      inputPath = arg;
    } else {
      console.error(`Błąd: nieoczekiwany argument '${arg}'.`);
      printUsage();
      process.exit(1);
    }
  }

  if (!inputPath) {
    console.error("Błąd: podaj ścieżkę do pliku bazowego CV (.docx).");
    printUsage();
    process.exit(1);
  }

  const resolvedInput = path.resolve(process.cwd(), inputPath);
  const resolvedOut = path.resolve(
    process.cwd(),
    outPath || (lang === "en" ? "CV_TEST_EN.docx" : "CV_TEST_PL.docx")
  );
  return { inputPath: resolvedInput, lang, outPath: resolvedOut };
}

function main() {
  const { inputPath, lang, outPath } = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(inputPath)) {
    console.error(`Błąd: plik nie istnieje: ${inputPath}`);
    process.exit(1);
  }

  const tscBin = path.join(
    webDir,
    "node_modules",
    ".bin",
    process.platform === "win32" ? "tsc.cmd" : "tsc"
  );
  if (!fs.existsSync(tscBin)) {
    console.error(
      "Błąd: nie znaleziono kompilatora TypeScript w web/node_modules/.bin/tsc. Uruchom najpierw `npm install` w katalogu web/."
    );
    process.exit(1);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "job-scout-cv-test-"));
  try {
    const outCompileDir = path.join(tmpDir, "dist");
    const tsconfigPath = path.join(tmpDir, "tsconfig.json");
    const nodeModulesLink = path.join(tmpDir, "node_modules");

    fs.symlinkSync(
      path.join(webDir, "node_modules"),
      nodeModulesLink,
      process.platform === "win32" ? "junction" : "dir"
    );

    fs.writeFileSync(
      tsconfigPath,
      JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            module: "commonjs",
            moduleResolution: "node",
            esModuleInterop: true,
            strict: true,
            skipLibCheck: true,
            outDir: outCompileDir,
            rootDir: webDir,
            baseUrl: webDir,
            paths: {
              "@/*": ["src/*"],
            },
          },
          include: [
            path.join(webDir, "src/lib/cv/types.ts"),
            path.join(webDir, "src/lib/cv/github.ts"),
            path.join(webDir, "src/lib/cv/llm.ts"),
            path.join(webDir, "src/lib/cv/sample.ts"),
            path.join(webDir, "src/lib/cv/docx.ts"),
            path.join(webDir, "src/lib/types.ts"),
          ],
        },
        null,
        2
      )
    );

    execFileSync(tscBin, ["-p", tsconfigPath], {
      cwd: webDir,
      stdio: "pipe",
    });

    const requireFromTmp = createRequire(path.join(outCompileDir, "index.js"));
    const { renderCvDocxWithReport } = requireFromTmp(
      path.join(outCompileDir, "src/lib/cv/docx.js")
    );
    const { getSampleTailoredCv } = requireFromTmp(
      path.join(outCompileDir, "src/lib/cv/sample.js")
    );

    const templateBuffer = fs.readFileSync(inputPath);
    const report = renderCvDocxWithReport(
      templateBuffer,
      getSampleTailoredCv(lang)
    );

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, report.buffer);

    console.log(`OK: Wygenerowano testowe CV (${lang.toUpperCase()}): ${outPath}`);
    console.log(
      `Wykryte znaczniki (${report.detectedTags.length}): ${
        report.detectedTags.length > 0
          ? report.detectedTags.map((t) => `{${t}}`).join(", ")
          : "brak"
      }`
    );

    if (report.detectedTags.length === 0) {
      console.warn(
        "UWAGA: W szablonie nie wykryto żadnych znaczników {tag}. Upewnij się, że znaczniki nie zostały rozbite formatowaniem w Wordzie."
      );
    } else if (report.unknownTags.length > 0) {
      console.warn(
        `UWAGA: Wykryto nierozpoznane znaczniki lub błędny zakres pętli (${report.unknownTags.length}): ${report.unknownTags
          .map((t) => `{${t}}`)
          .join(", ")}`
      );
    } else {
      console.log("Wszystkie wykryte znaczniki zostały poprawnie wypełnione (0 tokenów LLM).");
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Nieznany błąd podczas testu szablonu.";
    console.error(`BŁĄD: ${message}`);
    process.exitCode = 1;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
