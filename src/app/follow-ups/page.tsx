"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, day } from "../ui";
import { AppShell } from "../shell";

function isDue(iso: string) {
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return new Date(iso) <= endOfToday;
}

function AddFollowUpForm({ leads, team, onAdd, onClose }: { leads: any[]; team: any[]; onAdd: (input: any) => Promise<void>; onClose: () => void }) {
  const [conversationId, setConversationId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      className="card stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!conversationId || !dueAt || !note.trim()) { setError("Fill in the customer, due date and note."); return; }
        setBusy(true);
        setError("");
        try {
          await onAdd({ conversationId: Number(conversationId), dueAt, note: note.trim(), ownerId: ownerId ? Number(ownerId) : undefined });
          onClose();
        } catch (err: any) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Add follow-up</h2>
      {error && <div className="alert">{error}</div>}
      <div className="formgrid">
        <div className="formgroup full">
          <label>Customer</label>
          <select value={conversationId} onChange={(e) => setConversationId(e.target.value)}>
            <option value="">Select a lead…</option>
            {leads.map((l) => <option key={l.id} value={l.id}>{l.title}{l.customerCompany ? ` · ${l.customerCompany}` : ""}</option>)}
          </select>
        </div>
        <div className="formgroup">
          <label>Due date</label>
          <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
        </div>
        <div className="formgroup">
          <label>Owner</label>
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">Keep lead's current owner</option>
            {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="formgroup full">
          <label>Follow-up note</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Call customer about quotation" />
        </div>
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="secondary" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export default function FollowUps() {
  const [user, setUser] = useState<any>(null);
  const [leads, setLeads] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [followups, setFollowups] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  function refresh() {
    return Promise.all([
      call("/api/conversations").then((d) => { setUser(d.user); setLeads(d.conversations); }),
      call("/api/followups").then((d) => setFollowups(d.followups)),
      call("/api/team").then((d) => setTeam(d.team)),
    ]);
  }

  useEffect(() => {
    refresh().catch(() => {});
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, []);

  async function add(input: any) {
    await call("/api/followups", input);
    await refresh();
  }

  async function remove(id: number) {
    setError("");
    try {
      await call(`/api/followups/${id}`, undefined, "DELETE");
      await refresh();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!user) return <div className="empty">Loading…</div>;

  const due = followups.filter((f) => isDue(f.dueAt)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const upcoming = followups.filter((f) => !isDue(f.dueAt)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const unscheduled = leads.filter((l) => !["WON", "LOST"].includes(l.status) && !followups.some((f) => f.conversationId === l.id));

  const table = (rows: any[]) => (
    <table className="lead-table">
      <thead>
        <tr>
          <th>Due date</th>
          <th className="wrap">Customer</th>
          <th className="wrap">Note</th>
          <th>Owner</th>
          <th>Status</th>
          <th></th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((f) => (
          <tr key={f.id}>
            <td>{day(f.dueAt)}</td>
            <td className="wrap">
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <Avatar name={f.conversation.title} size={30} />
                <span className="truncate">{f.conversation.title}</span>
              </div>
            </td>
            <td className="wrap">{f.note}</td>
            <td>{f.owner.name}</td>
            <td><span className={"badge" + (isDue(f.dueAt) ? " warn" : "")}>{isDue(f.dueAt) ? "Due" : "Upcoming"}</span></td>
            <td><a href={`/chats?id=${f.conversationId}`}>Open chat →</a></td>
            <td><button className="ghost small" onClick={() => remove(f.id)}>Done</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <AppShell
      active="followups"
      user={user}
      title="Follow-ups"
      actions={!showAdd && <button onClick={() => setShowAdd(true)}>+ Add follow-up</button>}
    >
      {error && <div className="alert">{error}</div>}

      {showAdd && <AddFollowUpForm leads={leads} team={team} onAdd={add} onClose={() => setShowAdd(false)} />}

      <div className="card stack">
        <h2>Due today or overdue <span className="badge warn">{due.length}</span></h2>
        {due.length ? table(due) : <div className="empty">Nothing due. You're all caught up.</div>}
      </div>

      <div className="card stack">
        <h2>Upcoming <span className="badge">{upcoming.length}</span></h2>
        {upcoming.length ? table(upcoming) : <div className="empty">No upcoming follow-ups scheduled.</div>}
      </div>

      <div className="card stack">
        <h2>Not scheduled <span className="badge">{unscheduled.length}</span></h2>
        {unscheduled.length ? (
          <table className="lead-table">
            <thead><tr><th className="wrap">Lead</th><th>Company</th><th>Owner</th><th></th></tr></thead>
            <tbody>
              {unscheduled.map((l) => (
                <tr key={l.id}>
                  <td className="wrap">
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      <Avatar name={l.title} size={30} />
                      <span className="truncate">{l.title}</span>
                    </div>
                  </td>
                  <td className="truncate">{l.customerCompany || "—"}</td>
                  <td>{l.ownerName}</td>
                  <td><a href={`/chats?id=${l.id}`}>Open chat →</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="empty">Every open lead has a follow-up scheduled.</div>}
      </div>
    </AppShell>
  );
}
