"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";

export default function SignOutButton({ label = "Wyloguj się" }: { label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/");
      router.refresh();
    }
  }

  return (
    <button
      id="sign-out-btn"
      type="button"
      className="btn"
      onClick={handleSignOut}
      disabled={loading}
      style={{ marginTop: "1rem", minHeight: "42px", width: "100%" }}
    >
      {loading ? (
        <>
          <Loader2 size={15} className="spin" aria-hidden="true" />
          Wylogowywanie...
        </>
      ) : (
        <>
          <LogOut size={15} aria-hidden="true" />
          {label}
        </>
      )}
    </button>
  );
}
