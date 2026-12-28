"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, Brand } from "../ui";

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
    <>
      <header className="topbar">
        <Brand />
        <span className="grow" />
        <a className="btn ghost small" href="/chats">← Back to chats</a>
      </header>
      <div className="page">
        <div className="card stack">
          <div className="row"><h1 className="grow">Team</h1><span className="badge">{users.length} members</span></div>
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><span className="row" style={{ flexWrap: "nowrap" }}><Avatar name={u.name} size={30} /><strong>{u.name}</strong></span></td>
                  <td style={{ overflowWrap: "anywhere" }}>{u.email}</td>
                  <td><span className={"badge" + (u.role === "ADMIN" ? " warn" : "")}>{u.role === "ADMIN" ? "Admin" : "Salesperson"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card stack">
          <h2>Add a salesperson</h2>
          <form className="stack" method="post" onSubmit={add}>
            <div className="grid2">
              <label className="field">Name<input name="name" required /></label>
              <label className="field">Email<input name="email" type="email" autoComplete="off" required /></label>
              <label className="field">Password (8+ characters)<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
            </div>
            {error && <div className="alert">{error}</div>}
            <div><button>Add salesperson</button></div>
          </form>
        </div>
      </div>
    </>
  );
}
