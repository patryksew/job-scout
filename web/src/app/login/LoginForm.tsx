"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogIn } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm({ nextPath }: { nextPath: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError("Nieprawidłowy adres e-mail lub hasło.");
        setSubmitting(false);
        return;
      }

      const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Błąd konfiguracji lub połączenia z Supabase.");
      setSubmitting(false);
    }
  }

  return (
    <form className="login-form" onSubmit={handleSubmit}>
      <div className="field">
        <label htmlFor="login-email">Adres e-mail</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="twoj@email.pl"
          disabled={submitting}
        />
      </div>

      <div className="field">
        <label htmlFor="login-password">Hasło</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          disabled={submitting}
        />
      </div>

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      <button
        id="login-submit-btn"
        type="submit"
        className="btn btn-primary"
        style={{ minHeight: "44px", width: "100%" }}
        disabled={submitting}
      >
        {submitting ? (
          <>
            <Loader2 size={16} className="spin" />
            Logowanie...
          </>
        ) : (
          <>
            <LogIn size={16} />
            Zaloguj się
          </>
        )}
      </button>
    </form>
  );
}
