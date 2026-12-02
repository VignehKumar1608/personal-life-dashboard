"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const totp = String(f.get("totp") ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/login", { method: "POST", body: { email: f.get("email"), password: f.get("password"), ...(totp ? { totp } : {}) } });
      router.replace("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="card">
        <h1>Sign in</h1>
        <p className="muted small" style={{ marginTop: 0 }}>Private dashboard. Only the owner can sign in.</p>
        <form className="stack" onSubmit={submit}>
          <label>Email<input name="email" type="email" autoComplete="username" required /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          <label>Authenticator code (if set up)<input name="totp" inputMode="numeric" pattern="\d{6}" autoComplete="one-time-code" /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      </div>
    </div>
  );
}
