"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";

export default function Team() {
  const [users, setUsers] = useState<any[]>([]);
  const [error, setError] = useState("");
  const load = () => call("/api/users").then(setUsers).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError("");
    try {
      await call("/api/users", Object.fromEntries(new FormData(form)));
      form.reset();
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  return (
    <div className="card stack">
      <a href="/chats">← Back to chats</a>
      <h2>Team</h2>
      {users.map((u) => <div key={u.id}>{u.name} <span className="muted">{u.email} · {u.role === "ADMIN" ? "Admin" : "Salesperson"}</span></div>)}
      <h3>Add a salesperson</h3>
      <form className="stack" onSubmit={add}>
        <input name="name" placeholder="Name" required />
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type="password" placeholder="Password (8+ characters)" minLength={8} required />
        <button>Add</button>
      </form>
      {error && <span className="error">{error}</span>}
    </div>
  );
}
