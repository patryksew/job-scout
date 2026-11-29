import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { fetchWorkspaceData } from "@/lib/queries";
import { isOwner } from "@/lib/auth";
import OffersWorkspace from "@/components/OffersWorkspace";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
            Brak konfiguracji Supabase
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            Ustaw zmienne <code>NEXT_PUBLIC_SUPABASE_URL</code> oraz{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> w <code>.env.local</code> lub w
            ustawieniach projektu Vercel.
          </p>
        </section>
      </main>
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  if (!(await isOwner(supabase))) {
    return (
      <main className="login-shell">
        <section className="login-card">
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>Brak dostępu</h1>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            To konto nie jest właścicielem tej instancji Job-Scout.
          </p>
        </section>
      </main>
    );
  }

  const { offers, scanRuns, error } = await fetchWorkspaceData(supabase);

  if (error) {
    console.error("HomePage data fetch failed:", error);
    return (
      <main className="login-shell">
        <section className="login-card">
          <h1 style={{ margin: "0 0 0.5rem", fontSize: "1.2rem" }}>
            Błąd odczytu danych z Supabase
          </h1>
          <div className="error-box">Nie udało się pobrać danych. Szczegóły w logach serwera.</div>
        </section>
      </main>
    );
  }

  return (
    <OffersWorkspace
      initialOffers={offers}
      initialScanRuns={scanRuns}
      userEmail={user.email ?? "Zalogowany użytkownik"}
    />
  );
}
