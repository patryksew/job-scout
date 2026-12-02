import Link from "next/link";
import { ArrowLeft, BriefcaseBusiness } from "lucide-react";
import LoginForm from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = typeof params.next === "string" ? params.next : "/";
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  );

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="login-head">
          <span className="brand-mark" aria-hidden="true">
            <BriefcaseBusiness size={18} />
          </span>
          <div>
            <h1>Job-Scout</h1>
            <p>Zaloguj się jako właściciel, aby zobaczyć prywatne oferty.</p>
          </div>
        </div>

        {!supabaseConfigured ? (
          <div className="info-box">
            <strong>Brak konfiguracji Supabase.</strong> Logowanie jest niedostępne
            bez zmiennych <code>NEXT_PUBLIC_SUPABASE_URL</code> oraz{" "}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>. Możesz korzystać z wersji
            demo na stronie głównej.
          </div>
        ) : (
          <LoginForm nextPath={nextPath} />
        )}

        <div style={{ marginTop: "1rem", textAlign: "center" }}>
          <Link href="/" className="btn" style={{ width: "100%" }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Wróć do wersji demo
          </Link>
        </div>
      </section>
    </main>
  );
}
