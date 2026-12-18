# Jak przygotować szablon `config/base_cv.docx`

Aplikacja webowa Job-Scout pozwala wygenerować spersonalizowane, w pełni edytowalne CV (`.docx`) pod konkretną ofertę pracy na podstawie Twojego własnego dokumentu Word. System **zachowuje w 100% Twój układ, czcionki, marginesy, kolory i style**, podmieniając wyłącznie oznaczone znaczniki (tagi `docxtemplater`).

---

## 1. Gdzie umieścić plik?

Wgraj swój plik szablonu do prywatnego repozytorium `job-scout-data` pod ścieżką:

```text
config/base_cv.docx
```

*(Ścieżkę można zmienić zmienną środowiskową `GITHUB_BASE_CV_DOCX_PATH` na Vercel. Pełna baza projektów i doświadczeń używana przez model AI pochodzi z `config/base_cv.md` oraz tekstu wyciągniętego z samego `.docx`.)*

---

## 2. Obsługiwane znaczniki (`{tagi}` i `{#pętle}...{/pętle}`)

**Wszystkie znaczniki są opcjonalne** — wstaw do swojego `.docx` tylko te, które chcesz, aby program aktualizował. Stałe elementy (imię i nazwisko, telefon, e-mail, linki GitHub/LinkedIn, zdjęcie) zostaw w Wordzie jako zwykły tekst.

### Pola pojedyncze

| Znacznik | Opis | Przykład wartości |
|---|---|---|
| `{target_role}` | Nazwa docelowego stanowiska dopasowana do oferty | `Python & AI Backend Engineer` |
| `{summary}` | Podsumowanie zawodowe (3–4 zdania pod wymagania oferty) | `Inżynier oprogramowania...` |
| `{skills_flat}` | Wszystkie grupy umiejętności w jednej linii (rozdzielone `\|`) | `Języki: Python, Go \| AI: RAG, LLM...` |
| `{languages}` | Znajomość języków obcych | `Polski (ojczysty), Angielski (C1 – CAE)` |
| `{rodo_clause}` | Klauzula RODO automatycznie po polsku lub angielsku | `Wyrażam zgodę na przetwarzanie...` |

### Zlokalizowane nagłówki sekcji (automatyczne PL / EN)

Jeśli aplikujesz także na oferty po angielsku, zastąp tytuły sekcji w szablonie poniższymi znacznikami — system sam przełączy je między językiem polskim a angielskim w zależności od języka ogłoszenia:

| Znacznik | Wersja PL | Wersja EN |
|---|---|---|
| `{heading_summary}` | `Profil zawodowy` | `Professional Summary` |
| `{heading_experience}` | `Doświadczenie zawodowe` | `Work Experience` |
| `{heading_projects}` | `Wybrane projekty` | `Selected Projects` |
| `{heading_skills}` | `Umiejętności` | `Technical Skills` |
| `{heading_education}` | `Wykształcenie` | `Education` |
| `{heading_languages}` | `Języki` | `Languages` |

### Pętle (sekcje powtarzalne)

#### Doświadczenie (`{#experience}...{/experience}`)
- `{role}` — stanowisko (np. `Backend Developer`)
- `{company}` — nazwa firmy (np. `Viropay`)
- `{period}` — okres zatrudnienia (np. `04.2024 – 01.2025`)
- `{location}` — lokalizacja lub tryb (np. `Warszawa / Zdalnie` albo puste)
- `{#bullets}{text}{/bullets}` — punkty opisu (najlepiej umieścić w akapicie z listą punktowaną w Wordzie)
- `{bullets_text}` — alternatywa: wszystkie punkty jako tekst wieloliniowy oddzielony znakami nowej linii

#### Projekty (`{#projects}...{/projects}`)
- `{name}` — nazwa projektu
- `{tech}` — główne technologie użyte w projekcie
- `{period}` — okres lub kontekst (opcjonalnie puste)
- `{#bullets}{text}{/bullets}` — punkty opisu projektu
- `{bullets_text}` — alternatywa: punkty rozdzielone nową linią

#### Umiejętności pogrupowane (`{#skills}...{/skills}`)
- `{category}` — nazwa kategorii (np. `AI & LLM Engineering`)
- `{items}` — lista umiejętności w kategorii (np. `Python, RAG, LangChain, ChromaDB`)

#### Wykształcenie (`{#education}...{/education}`)
- `{school}` — nazwa uczelni
- `{degree}` — kierunek i stopień
- `{period}` — lata nauki

---

## 3. Przykładowy szkielet do skopiowania do Worda

```text
PATRYK SEWASTIANOWICZ
{target_role}
email@... | +48 ... | GitHub | LinkedIn

{heading_summary}
{summary}

{heading_experience}
{#experience}
{role} — {company} ({period}) {location}
• {#bullets}{text}{/bullets}
{/experience}

{heading_projects}
{#projects}
{name} [{tech}]
• {#bullets}{text}{/bullets}
{/projects}

{heading_skills}
{#skills}
{category}: {items}
{/skills}

{heading_education}
{#education}
{school} — {degree} ({period})
{/education}

{heading_languages}
{languages}

{rodo_clause}
```

---

## 4. Praktyczne wskazówki edycji w Wordzie / LibreOffice

1. **Unikaj rozbicia znacznika przez formatowanie w środku wyrazu:**
   Word potrafi zapisać `{sum` i `mary}` jako dwa osobne elementy XML, jeśli zmieniałeś czcionkę w trakcie pisania lub wklejałeś fragmenty. Najbezpieczniej **wpisać cały znacznik (np. `{summary}`) jednym ciągiem** lub wkleić jako *Czysty tekst (Ctrl+Shift+V)*, a dopiero potem nadać mu czcionkę/kolor.
2. **Listy punktowane w pętlach (`{#bullets}`):**
   Jeśli wstawisz `{#bullets}` i `{/bullets}` w osobnych akapitach przed i po punkcie listy, np.:
   ```text
   {#bullets}
   • {text}
   {/bullets}
   ```
   `docxtemplater` (z włączonym `paragraphLoop: true`) usunie linie samego znacznika otwierającego/zamykającego i powieli wyłącznie punktowany akapit z zachowaniem stylu listy z Worda. To samo działa dla `{#experience}` / `{/experience}` oraz `{#projects}` / `{/projects}`.
3. **Pętle wewnątrz tabel:**
   Jeśli używasz dwukolumnowego układu (np. po lewej `skills`, po prawej `experience`), tagi otwierające `{#experience}` i zamykające `{/experience}` muszą znajdować się **w tej samej komórce tabeli** (albo obejmować cały wiersz tabeli). Nie otwieraj pętli w jednej komórce, a nie zamykaj w drugiej.
4. **Dwa oddzielne pliki (PL i EN) oraz zmiana kolejności sekcji (`{#sections}`):**
   - Aplikacja używa osobnych par: **`base_cv_pl.md` + `base_cv_pl.docx`** dla polskich ofert oraz **`base_cv_en.md` + `base_cv_en.docx`** dla angielskich ofert (model modyfikuje treść w tym samym języku, bez tłumaczenia całego CV).
   - Jeśli chcesz, aby model mógł **zamieniać kolejność sekcji** (zgodnie z instrukcją `section_order` w Twoim prywatnym prompcie `Prompt CV`) przy **100% zachowaniu Twojego formatowania Worda**, owiń sekcje jedną pętlą `{#sections}...{/sections}` z blokami warunkowymi:
   ```text
   {#sections}
   {#is_summary}
   PROFIL ZAWODOWY
   {summary}
   {/is_summary}
   {#is_experience}
   DOŚWIADCZENIE
   {#experience}
   {role} — {company} ({period})
   {#bullets}
   • {text}
   {/bullets}
   {/experience}
   {/is_experience}
   {#is_projects}
   PROJEKTY
   {#projects}
   {name} [{tech}]
   {#bullets}
   • {text}
   {/bullets}
   {/projects}
   {/is_projects}
   {#is_skills}
   UMIEJĘTNOŚCI
   {#skills}
   {category}: {items}
   {/skills}
   {/is_skills}
   {#is_education}
   WYKSZTAŁCENIE
   {#education}
   {school} — {degree} ({period})
   {/education}
   {/is_education}
   {#is_languages}
   JĘZYKI
   {languages}
   {/is_languages}
   {/sections}
   ```
   Dozwolone nazwy sekcji w `section_order`: `summary`, `experience`, `projects`, `skills`, `education`, `languages`. Nagłówki wewnątrz `{#is_*}` wpisujesz na stałe w swoim stylu (po polsku w `base_cv_pl.docx` i po angielsku w `base_cv_en.docx`).

---

## 5. Test na sucho (0 tokenów LLM)

Po wstawieniu znaczników do swojego `.docx` możesz przetestować dokument przykładową treścią bez wywoływania modelu AI (działa nawet bez skonfigurowanego `CV_LLM_API_KEY`):

1. **W aplikacji webowej (po wrzuceniu `config/base_cv.docx` na GitHub):**
   - Zaloguj się jako właściciel i kliknij przycisk **„Test CV”** w górnym pasku.
   - Wybierz język (**PL** lub **EN**) i kliknij **„Pobierz testowe CV (.docx)”**.
   - Aplikacja wygeneruje plik `CV_TEST_PL.docx` / `CV_TEST_EN.docx`, a w oknie od razu zobaczysz listę wykrytych znaczników oraz ewentualne ostrzeżenia (np. o literówkach, rozbitych tagach lub złym zakresie pętli).
2. **Lokalnie z linii poleceń (jeszcze przed wysłaniem pliku na GitHub):**
   ```bash
   cd web
   npm run test:cv-template -- ../../job-scout-data/config/base_cv.docx
   npm run test:cv-template -- ../../job-scout-data/config/base_cv.docx --lang en --out /tmp/cv_test_en.docx
   ```
   Skrypt zapisze wypełniony plik wyjściowy i wypisze w terminalu podsumowanie wszystkich wykrytych oraz nierozpoznanych znaczników.

