# Job-Scout Web App (Next.js SSR + Public Demo + Supabase + Vercel)

A responsive web application (SSR) for browsing job offer recommendations on mobile and desktop, tracking statuses (`New`, `Saved`, `Applied`, `Hidden`), monitoring source health, and triggering scans in GitHub Actions.

## Access & Demo Mode Behavior

- **Unauthenticated visitors (`/`):** Immediately see a standalone interactive **Demo Mode** powered by mock Polish IT offers and scan statistics ([`src/lib/mockData.ts`](src/lib/mockData.ts)), with in-browser status changes and a disabled scan modal. No database data is exposed.
- **Owner sign-in (`/login`):** After signing in with the owner account registered in `private.app_owner`, `/` loads the live workspace backed by Supabase and enables persistent status updates and GitHub Actions scan triggering.
- **Logged-in non-owner accounts:** See an **Access Denied** screen (`Brak dostępu`) with a sign-out button back to the demo.
- **Local development without Supabase env vars:** Falls back to Demo Mode automatically even without `.env.local`.

## Step-by-Step Deployment Guide ($0/month)

### 1. Supabase Setup (Database + Authentication)

1. Create a free project in [Supabase](https://supabase.com/dashboard).
2. Open the **SQL Editor** and run [`../supabase/migrations/001_initial_schema.sql`](../supabase/migrations/001_initial_schema.sql), [`../supabase/migrations/002_cv_generation.sql`](../supabase/migrations/002_cv_generation.sql), and [`../supabase/migrations/003_owner_config.sql`](../supabase/migrations/003_owner_config.sql).
   - `001_initial_schema.sql` creates `public.offers`, `public.scan_runs`, indexes, and strict **Row Level Security (RLS)** policies: no access for `anon`; access is granted **exclusively to the single owner account** stored in `private.app_owner`.
   - `002_cv_generation.sql` adds `description` & `has_description` to `public.offers`, creates `public.generated_cvs` metadata cache, and provisions the private `generated-cvs` Supabase Storage bucket with owner-only RLS policies.
   - `003_owner_config.sql` creates `public.owner_config` and the private `owner-assets` Storage bucket so you can edit `base_cv.md`, `profile.yaml`, `cv_system_prompt.md`, and upload `base_cv.docx` directly from the web app (**„Dane”** button). In Supabase mode both the web app and the Python scanner read strictly from Supabase with **no silent fallbacks** — if any required data is missing, an explicit error is shown.
3. Open **Authentication → Users → Add user → Create new user** and create your sole account (email + password, check **Auto Confirm User**).
4. In the **SQL Editor**, register this account as the owner (one-time step):
   ```sql
   INSERT INTO private.app_owner (user_id)
   SELECT id FROM auth.users WHERE email = 'your@email.com'
   ON CONFLICT DO NOTHING;
   ```
   Until you do this, nobody (including you) will see any data — the policies operate in *fail-closed* mode.
5. Open **Authentication → Sign In / Providers → Email** (or **User Signups**) and **disable public sign-ups** (*Allow new users to sign up* = OFF). Thanks to step 4, even accidentally enabling sign-ups will not grant strangers access to your data, though it is still best to keep it disabled.
6. From **Project Settings**:
   - **Data API → Project URL**: copy (`SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL`)
   - **API Keys → Publishable key** (`sb_publishable_...`): copy (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - **API Keys → Secret keys** (`sb_secret_...`): copy (`SUPABASE_SECRET_KEY` — **strictly** for GitHub Actions and local migration, never for the frontend).

### 2. One-Time History Migration from `jobs.db`

From the `job-scout` root directory:

```bash
# 1. Dry-run preview without writing
uv run job-scout migrate-supabase --db-path ../job-scout-data/data/jobs.db --dry-run

# 2. Actual migration of all records to Supabase
SUPABASE_URL="https://<project-ref>.supabase.co" \
SUPABASE_SECRET_KEY="sb_secret_..." \
uv run job-scout migrate-supabase --db-path ../job-scout-data/data/jobs.db
```

The migration is idempotent (`on_conflict=source,external_id`) and does not overwrite statuses set in the web application.

### 3. Connecting the Scanner in `job-scout-data` to Supabase

1. In the private repository `patryksew/job-scout-data`, open **Settings → Secrets and variables → Actions → Secrets** and add:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY`
2. Once both secrets are configured, the `daily_scan.yml` workflow automatically switches to saving offers and `scan_runs` statistics to Supabase and stops generating HTML/MD files in the repository (unless you explicitly set `GENERATE_FILE_REPORTS=true`).
3. **Note on Supabase Free tier pausing:** the free Supabase plan pauses the database after 7 days of inactivity. To prevent this, you can add a schedule in `job-scout-data/.github/workflows/daily_scan.yml`, for example:
   ```yaml
   on:
     schedule:
       - cron: '0 7 * * 1,4' # Mondays and Thursdays at 07:00 UTC
   ```

### 4. GitHub Token for "Scan" and Tailored CV Template Access

1. On GitHub, go to **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Repository access:** select *Only select repositories* → `patryksew/job-scout-data`.
3. **Repository permissions:**
   - **Actions:** *Read and write* (for triggering and polling scans)
   - **Contents:** *Read-only* (for reading `config/base_cv.docx` and `config/base_cv.md` during on-demand CV generation)
   - Leave all other permissions as *No access*.
4. Copy the generated token (`GITHUB_TOKEN`).
5. Prepare your tagged Word template in `patryksew/job-scout-data/config/base_cv.docx` following [`../config/base_cv_docx_guide.md`](../config/base_cv_docx_guide.md), and optionally place your private CV system prompt in `patryksew/job-scout-data/config/cv_system_prompt.md` (see [`../config/cv_system_prompt.example.md`](../config/cv_system_prompt.example.md)).

### 5. Deploy on Vercel (Hobby — Free)

1. Sign in to [Vercel](https://vercel.com) and import the `patryksew/job-scout` repository.
2. Set **Root Directory** to `web`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `GITHUB_TOKEN` *(Fine-grained PAT from step 4 — server-side only)*
   - `GITHUB_DATA_REPO` = `patryksew/job-scout-data`
   - `GITHUB_DATA_BRANCH` = `master`
   - `GITHUB_WORKFLOW_FILE` = `daily_scan.yml`
   - `GITHUB_BASE_CV_DOCX_PATH` = `config/base_cv.docx` *(optional override)*
   - `GITHUB_BASE_CV_MD_PATH` = `config/base_cv.md` *(optional override)*
   - `GITHUB_CV_SYSTEM_PROMPT_PATH` = `config/cv_system_prompt.md` *(optional override for private prompt in `job-scout-data`)*
   - `CV_LLM_API_KEY` *(dedicated OpenAI-compatible key for on-demand CV tailoring — server-side only)*
   - `CV_LLM_BASE_URL` *(e.g. `https://api.openai.com/v1`, OpenRouter, or Gemini OpenAI endpoint)*
   - `CV_LLM_MODEL` *(model used specifically for tailored CV generation)*
   - `CV_LLM_REASONING_EFFORT` *(optional; leave unset/empty if unsupported by provider)*
   - `CV_LLM_SYSTEM_PROMPT` *(optional server-only override if you prefer storing the prompt in Vercel env vars instead of GitHub)*
4. Click **Deploy**.

## Local Development

```bash
cd web
npm install

# Optional: configure Supabase & GitHub Actions for live owner mode
# cp .env.local.example .env.local

npm run dev
```
