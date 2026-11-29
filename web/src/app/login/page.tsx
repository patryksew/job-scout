import { BriefcaseBusiness } from "lucide-react";
import LoginForm from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = typeof params.next === "string" ? params.next : "/";

  return (
    <main className="login-shell">
      <section className="login-card">
        <div className="login-head">
          <span className="brand-mark" aria-hidden="true">
            <BriefcaseBusiness size={18} />
          </span>
          <div>
            <h1>Job-Scout</h1>
            <p>Zaloguj się, aby przeglądać rekomendacje ofert.</p>
          </div>
        </div>
        <LoginForm nextPath={nextPath} />
      </section>
    </main>
  );
}
