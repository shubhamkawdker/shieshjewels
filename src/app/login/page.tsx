"use client";
import { useState } from "react";
import { call } from "@/lib/client";

export default function Login() {
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await call("/api/login", Object.fromEntries(new FormData(e.currentTarget)));
      location.href = "/chats";
    } catch (err: any) {
      setError(err.message);
    }
  }
  return (
    <div className="card" style={{ maxWidth: 360, marginTop: 80 }}>
      <h2>Team Inbox</h2>
      <form className="stack" onSubmit={submit}>
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password" required />
        <button>Log in</button>
        {error && <span className="error">{error}</span>}
      </form>
    </div>
  );
}
