"use client";
import { useState } from "react";
import { call } from "@/lib/client";
import { Brand } from "../ui";

export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await call("/api/login", Object.fromEntries(new FormData(e.currentTarget)));
      location.href = "/dashboard";
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <div className="card stack">
        <Brand />
        <div>
          <h1>Welcome back</h1>
          <span className="muted">Sign in to your company WhatsApp inbox</span>
        </div>
        <form className="stack" method="post" onSubmit={submit}>
          <label className="field">Email<input name="email" type="email" autoComplete="username" required /></label>
          <label className="field">Password<input name="password" type="password" autoComplete="current-password" required /></label>
          {error && <div className="alert">{error}</div>}
          <button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
      </div>
    </div>
  );
}
