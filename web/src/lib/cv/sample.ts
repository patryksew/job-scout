import { parseAndNormalizeTailoredCv } from "./llm";
import type { CvLanguage, TailoredCvData } from "./types";

export function getSampleTailoredCv(language: CvLanguage): TailoredCvData {
  if (language === "en") {
    return parseAndNormalizeTailoredCv({
      language: "en",
      target_role: "Python & AI Backend Engineer (Test Template)",
      summary:
        "Software engineer experienced in building backend services in Python and Go, integrating LLM workflows, and designing reliable PostgreSQL schemas. Focused on clean modular architecture, automated testing, and end-to-end delivery from prototype to containerized production.",
      experience: [
        {
          role: "Backend Software Engineer",
          company: "Example FinTech Sp. z o.o.",
          period: "04.2024 – 01.2025",
          location: "Warsaw (Hybrid)",
          bullets: [
            "Designed and shipped REST API modules in Python (FastAPI) and Go backed by PostgreSQL with automated integration tests.",
            "Integrated third-party SaaS and billing APIs, reducing manual reconciliation work across internal finance workflows.",
            "Implemented structured LLM fallback classification for ambiguous invoice records using OpenAI-compatible JSON schemas.",
          ],
        },
        {
          role: "Junior Full-Stack Developer",
          company: "Sample Transit Systems",
          period: "03.2022 – 12.2022",
          location: "Warsaw",
          bullets: [
            "Documented legacy admin panel modules and collaborated directly with backend engineers during a Vue.js migration.",
            "Implemented REST API communication (OpenAPI) and JWT-based authentication flows integrated with Keycloak.",
          ],
        },
      ],
      projects: [
        {
          name: "Structured LLM Function-Calling Engine",
          tech: "Python, FSM, pytest",
          period: "2025",
          bullets: [
            "Built a token-level constrained decoding engine using finite state machines to enforce 100% valid JSON outputs.",
            "Covered core state-transition logic and edge cases with comprehensive pytest unit suites.",
          ],
        },
        {
          name: "Hybrid RAG Document Search",
          tech: "Python, LangChain, ChromaDB, BM25",
          period: "2025",
          bullets: [
            "Combined lexical BM25 indexing with dense vector retrieval and cross-encoder re-ranking for technical documentation.",
            "Integrated local inference and embeddings with automated evaluation on precision@k.",
          ],
        },
      ],
      skills: [
        {
          category: "Languages",
          items: "Python, Go, SQL, TypeScript, C",
        },
        {
          category: "AI & LLM Engineering",
          items: "Structured Outputs, RAG, LangChain, ChromaDB, PyTorch, OpenAI API",
        },
        {
          category: "Backend & Databases",
          items: "FastAPI, REST API, PostgreSQL, MS SQL Server, JWT, OAuth2",
        },
        {
          category: "Infrastructure & Tools",
          items: "Docker, Docker Compose, Linux (Debian), Git, GitHub Actions, pytest",
        },
      ],
      education: [
        {
          school: "Example University of Computer Science",
          degree: "B.Sc. in Computer Science (Software Engineering)",
          period: "2024 – 2028",
        },
        {
          school: "Peer-to-Peer Software Engineering Academy",
          degree: "Systems & Applied AI Program",
          period: "2025 – 2027",
        },
      ],
      languages: "Polish (Native), English (C1 – Advanced)",
    });
  }

  return parseAndNormalizeTailoredCv({
    language: "pl",
    target_role: "Python & AI Backend Developer (Szablon testowy)",
    summary:
      "Inżynier oprogramowania z doświadczeniem w budowaniu usług backendowych w Pythonie i Go, integracjach systemów AI/LLM oraz projektowaniu relacyjnych baz danych PostgreSQL. Stawiam na czytelną architekturę modułową, testy automatyczne i samodzielne dowożenie funkcji od projektu po wdrożenie w kontenerach Docker.",
    experience: [
      {
        role: "Backend Software Engineer",
        company: "Przykładowy FinTech Sp. z o.o.",
        period: "04.2024 – 01.2025",
        location: "Warszawa (Hybrydowo)",
        bullets: [
          "Projektowałem i wdrażałem moduły REST API w Pythonie (FastAPI) i Go z bazą PostgreSQL oraz testami integracyjnymi.",
          "Zintegrowałem zewnętrzne API fakturowe i płatnicze, automatyzując cykliczne przetwarzanie rozliczeń.",
          "Wdrożyłem ustrukturyzowaną klasyfikację LLM (JSON Schema) jako fallback dla niejednoznacznych rekordów z faktur.",
        ],
      },
      {
        role: "Junior Full-Stack Developer",
        company: "Przykładowe Systemy Miejskie",
        period: "03.2022 – 12.2022",
        location: "Warszawa",
        bullets: [
          "Przeprowadziłem inwentaryzację starszego panelu administracyjnego i przygotowałem dokumentację przed migracją do Vue.js.",
          "Zaimplementowałem komunikację z API (OpenAPI) oraz uwierzytelnianie oparte o tokeny JWT i Keycloak.",
        ],
      },
    ],
    projects: [
      {
        name: "Silnik Constrained Decoding & Function Calling",
        tech: "Python, FSM, pytest",
        period: "2025",
        bullets: [
          "Zbudowałem mechanizm maszyny stanów (FSM) wymuszający w 100% poprawny format JSON na poziomie generowania tokenów.",
          "Pokryłem kluczową logikę przejść stanów i przypadki brzegowe zestawem testów jednostkowych w pytest.",
        ],
      },
      {
        name: "System Hybrid RAG do przeszukiwania dokumentacji",
        tech: "Python, LangChain, ChromaDB, BM25",
        period: "2025",
        bullets: [
          "Połączyłem wyszukiwanie leksykalne BM25 z wektorowym (ChromaDB) oraz re-rankingiem wyników dla dokumentów technicznych.",
          "Zintegrowałem lokalną inferencję i osadzanie wektorowe z pomiarem jakości odpowiedzi.",
        ],
      },
    ],
    skills: [
      {
        category: "Języki programowania",
        items: "Python, Go, SQL, TypeScript, C",
      },
      {
        category: "AI & LLM Engineering",
        items: "Structured Outputs, RAG, LangChain, ChromaDB, PyTorch, OpenAI API",
      },
      {
        category: "Backend & Bazy danych",
        items: "FastAPI, REST API, PostgreSQL, MS SQL Server, JWT, OAuth2",
      },
      {
        category: "Infrastruktura & Narzędzia",
        items: "Docker, Docker Compose, Linux (Debian), Git, GitHub Actions, pytest",
      },
    ],
    education: [
      {
        school: "Przykładowa Uczelnia Informatyczna",
        degree: "Informatyka — studia inżynierskie",
        period: "2024 – 2028",
      },
      {
        school: "Akademia Inżynierii Oprogramowania Peer-to-Peer",
        degree: "Programowanie systemowe i zastosowania AI",
        period: "2025 – 2027",
      },
    ],
    languages: "Polski (ojczysty), Angielski (C1)",
  });
}
