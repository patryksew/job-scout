# Job-Scout Web App (Next.js SSR + Supabase + Vercel)

Prywatna, responsywna aplikacja webowa (SSR) do przeglądania rekomendacji ofert z telefonu i komputera, oznaczania statusów (`Nowe`, `Zapisane`, `Aplikowałem`, `Ukryte`), sprawdzania kondycji źródeł oraz uruchamiania skanu w GitHub Actions.

## Instrukcja wdrożenia krok po kroku (0 zł/mies.)

### 1. Konfiguracja Supabase (baza danych + logowanie)

1. Załóż darmowy projekt w [Supabase](https://supabase.com/dashboard).
2. Otwórz **SQL Editor** i uruchom cały plik [`../supabase/migrations/001_initial_schema.sql`](../supabase/migrations/001_initial_schema.sql), a następnie [`../supabase/migrations/002_owner_only_access.sql`](../supabase/migrations/002_owner_only_access.sql).
   - Utworzą tabele `public.offers` i `public.scan_runs`, indeksy oraz ścisłe polityki **Row Level Security (RLS)**: brak dostępu dla `anon`; dostęp (odczyt + aktualizacja kolumn `user_status`, `user_status_updated_at`) **wyłącznie dla jednego konta-właściciela** zapisanego w `private.app_owner`.
3. Otwórz **Authentication → Users → Add user → Create new user** i utwórz swoje jedyne konto (e-mail + hasło, zaznacz **Auto Confirm User**).
4. W **SQL Editor** zarejestruj to konto jako właściciela (jednorazowo):
   ```sql
   INSERT INTO private.app_owner (user_id)
   SELECT id FROM auth.users WHERE email = 'twoj@email.pl'
   ON CONFLICT DO NOTHING;
   ```
   Dopóki tego nie zrobisz, nikt (również Ty) nie zobaczy danych — polityki działają w trybie *fail-closed*.
5. Otwórz **Authentication → Sign In / Providers → Email** (lub **User Signups**) i **wyłącz publiczną rejestrację** (*Allow new users to sign up* = OFF). Dzięki krokowi 4 nawet przypadkowo włączona rejestracja nie da obcym dostępu do danych, ale nadal warto ją wyłączyć.
6. Z **Project Settings → API** skopiuj:
   - `Project URL` (`SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`)
   - `anon public` key (`NEXT_PUBLIC_SUPABASE_ANON_KEY`)
   - `service_role secret` key (`SUPABASE_SERVICE_ROLE_KEY` — **wyłącznie** do GitHub Actions i lokalnej migracji, nigdy do frontendu).

### 2. Jednorazowa migracja historii z `jobs.db`

W katalogu głównym `job-scout`:

```bash
# 1. Podgląd bez zapisu (dry-run)
uv run job-scout migrate-supabase --db-path ../job-scout-data/data/jobs.db --dry-run

# 2. Właściwa migracja wszystkich rekordów do Supabase
SUPABASE_URL="https://<project-ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
uv run job-scout migrate-supabase --db-path ../job-scout-data/data/jobs.db
```

Migracja jest idempotentna (`on_conflict=source,external_id`) i nie nadpisuje statusów ustawionych w aplikacji webowej.

### 3. Podpięcie skanera w `job-scout-data` pod Supabase

1. W prywatnym repo `patryksew/job-scout-data` otwórz **Settings → Secrets and variables → Actions → Secrets** i dodaj:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
2. Gdy oba sekrety są ustawione, workflow `daily_scan.yml` automatycznie przełącza się na zapis ofert oraz statystyk `scan_runs` do Supabase i nie generuje już plików HTML/MD w repozytorium (chyba że jawnie ustawisz zmienną `GENERATE_FILE_REPORTS=true`).
3. **Uwaga o pauzowaniu Supabase Free:** darmowy plan Supabase pauzuje bazę po 7 dniach bez zapytań. Aby temu zapobiec, możesz dodać harmonogram w `job-scout-data/.github/workflows/daily_scan.yml`, np.:
   ```yaml
   on:
     schedule:
       - cron: '0 7 * * 1,4' # poniedziałki i czwartki o 07:00 UTC
   ```

### 4. Token GitHuba do przycisku „Skanuj”

1. Na GitHubie przejdź do **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** wybierz *Only select repositories* → `patryksew/job-scout-data`.
3. **Repository permissions:** ustaw wyłącznie **Actions: Read and write** (wszystkie pozostałe pozostaw na *No access*).
4. Skopiuj wygenerowany token (`GITHUB_TOKEN`).

### 5. Deploy na Vercel (Hobby — darmowy)

1. Zaloguj się w [Vercel](https://vercel.com) i zaimportuj repozytorium `patryksew/job-scout`.
2. Ustaw **Root Directory** na `web`.
3. Dodaj zmienne środowiskowe (Environment Variables):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GITHUB_TOKEN` *(Fine-grained PAT z kroku 4 — wyłącznie po stronie serwera)*
   - `GITHUB_DATA_REPO` = `patryksew/job-scout-data`
   - `GITHUB_DATA_BRANCH` = `master`
   - `GITHUB_WORKFLOW_FILE` = `daily_scan.yml`
4. Kliknij **Deploy**.

## Uruchomienie lokalne (development)

```bash
cd web
cp .env.local.example .env.local
# Uzupełnij zmienne w .env.local
npm install
npm run dev
```
