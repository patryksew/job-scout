import { createClient } from "@/lib/supabase/server";
import { fetchWorkspaceData } from "@/lib/queries";
import { isOwner } from "@/lib/auth";
import { createMockWorkspaceData } from "@/lib/mockData";
import { checkCvFeatureStatusWithSupabase } from "@/lib/cv/ownerConfig";
import type { CvFeatureStatus } from "@/lib/types";
import OffersWorkspace from "@/components/OffersWorkspace";
import SignOutButton from "@/components/SignOutButton";

export const dynamic = "force-dynamic";

const DEMO_CV_STATUS: CvFeatureStatus = {
  ready: false,
  hasDocxTemplate: false,
  hasGitHubConfig: false,
  hasLlmConfig: false,
  reason: "Generowanie CV jest wyłączone w trybie demo.",
};

function renderDemoWorkspace() {
  const { offers, scanRuns } = createMockWorkspaceData();
  return (
    <OffersWorkspace
      key="demo"
      initialOffers={offers}
      initialScanRuns={scanRuns}
      initialCvStatus={DEMO_CV_STATUS}
      mode="demo"
    />
  );
}

export default async function HomePage() {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !(
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    )
  ) {
    return renderDemoWorkspace();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return renderDemoWorkspace();
  }

  if (!(await isOwner(supabase))) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>Brak dostępu</h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            To konto ({user.email ?? "zalogowany użytkownik"}) nie jest właścicielem
            tej instancji Job-Scout.
          </p>
          <SignOutButton label="Wyloguj się i wróć do demo" />
        </section>
      </main>
    );
  }

  const [{ offers, scanRuns, error }, cvStatus] = await Promise.all([
    fetchWorkspaceData(supabase),
    checkCvFeatureStatusWithSupabase(supabase),
  ]);

  if (error) {
    console.error("HomePage data fetch failed:", error);
    return (
      <main className="login-shell">
        <section className="login-card">
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
            Błąd odczytu danych z Supabase
          </h1>
          <div className="error-box">
            Nie udało się pobrać danych. Szczegóły w logach serwera.
          </div>
          <SignOutButton />
        </section>
      </main>
    );
  }

  return (
    <OffersWorkspace
      key="live"
      initialOffers={offers}
      initialScanRuns={scanRuns}
      initialCvStatus={cvStatus}
      mode="live"
      userEmail={user.email ?? "Zalogowany użytkownik"}
    />
  );
}
