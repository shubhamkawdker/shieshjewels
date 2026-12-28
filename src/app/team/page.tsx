"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, day } from "../ui";
import { AppShell } from "../shell";

const STATUS_LABEL: Record<string, string> = { NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", WON: "Won", LOST: "Lost" };

function AddRepForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return <button onClick={() => setOpen(true)}>+ Add sales rep</button>;

  return (
    <form
      className="card stack"
      style={{ maxWidth: 420 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        setBusy(true);
        try {
          await call("/api/team", { name, email, password }, "POST");
          setName(""); setEmail(""); setPassword(""); setOpen(false);
          await onAdded();
        } catch (err: any) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Add a sales rep</h2>
      <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
      <label className="field">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label className="field">Temporary password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></label>
      {error && <div className="alert">{error}</div>}
      <div className="row">
        <button disabled={busy}>{busy ? "Adding…" : "Add rep"}</button>
        <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

export default function Team() {
  const [user, setUser] = useState<any>(null);
  const [team, setTeam] = useState<any[]>([]);

  function refresh() {
    return call("/api/team").then((d) => setTeam(d.team));
  }

  useEffect(() => {
    call("/api/conversations").then((d) => setUser(d.user)).catch(() => {});
    refresh().catch(() => {});
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, []);

  if (!user) return <div className="empty">Loading…</div>;

  return (
    <AppShell active="team" user={user} title="Sales Team">
      <div className="stat-grid">
        {team.map((rep) => (
          <div key={rep.id} className="rep-card">
            <div className="rep-head">
              <Avatar name={rep.name} />
              <div className="grow">
                <strong>{rep.name}</strong>
                <div className="muted truncate">{rep.email}</div>
              </div>
              <span className="badge">{rep.role === "ADMIN" ? "Admin" : "Sales"}</span>
            </div>
            <div className="stat-value">{rep.total}<span className="stat-label" style={{ display: "inline", marginLeft: 6 }}>leads assigned</span></div>
            <div className="rep-counts">
              {Object.entries(rep.counts).map(([status, count]) => (
                Number(count) > 0 && <span key={status} className="badge">{STATUS_LABEL[status]}: {count as number}</span>
              ))}
            </div>
            <div className="muted">Joined {day(rep.createdAt)}</div>
          </div>
        ))}
      </div>

      {user.role === "ADMIN" && <AddRepForm onAdded={refresh} />}
    </AppShell>
  );
}
