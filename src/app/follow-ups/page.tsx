"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, day } from "../ui";
import { AppShell } from "../shell";

function toDateInput(iso: string | null) {
  return iso ? iso.slice(0, 10) : "";
}

function isDue(iso: string | null) {
  if (!iso) return false;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return new Date(iso) <= endOfToday;
}

function FollowUpRow({ c, onSave }: { c: any; onSave: (id: number, value: string | null) => Promise<void> }) {
  const [value, setValue] = useState(toDateInput(c.followUpAt));
  const [busy, setBusy] = useState(false);
  const dirty = value !== toDateInput(c.followUpAt);

  return (
    <tr>
      <td className="wrap">
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <Avatar name={c.title} size={30} />
          <span className="truncate">{c.title}</span>
          {isDue(c.followUpAt) && <span className="badge warn">Due</span>}
        </div>
      </td>
      <td className="truncate">{c.customerCompany || "—"}</td>
      <td>{c.ownerName}</td>
      <td><span className="badge">{c.status}</span></td>
      <td>
        <input type="date" value={value} onChange={(e) => setValue(e.target.value)} style={{ width: 150 }} />
      </td>
      <td>
        <button
          className="small"
          disabled={!dirty || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onSave(c.id, value || null);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </td>
      <td><a href={`/chats?id=${c.id}`}>Open chat →</a></td>
    </tr>
  );
}

export default function FollowUps() {
  const [user, setUser] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);
  const [error, setError] = useState("");

  function refresh() {
    return call("/api/conversations").then((d) => { setUser(d.user); setList(d.conversations); });
  }

  useEffect(() => {
    refresh().catch(() => {});
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, []);

  async function save(id: number, value: string | null) {
    setError("");
    try {
      await call(`/api/conversations/${id}`, { followUpAt: value }, "PATCH");
      await refresh();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!user) return <div className="empty">Loading…</div>;

  const open = list.filter((c) => !["WON", "LOST"].includes(c.status));
  const due = open.filter((c) => isDue(c.followUpAt)).sort((a, b) => a.followUpAt.localeCompare(b.followUpAt));
  const upcoming = open.filter((c) => c.followUpAt && !isDue(c.followUpAt)).sort((a, b) => a.followUpAt.localeCompare(b.followUpAt));
  const unscheduled = open.filter((c) => !c.followUpAt);

  const table = (rows: any[]) => (
    <table className="lead-table">
      <thead>
        <tr>
          <th className="wrap">Lead</th>
          <th>Company</th>
          <th>Owner</th>
          <th>Status</th>
          <th>Follow-up date</th>
          <th></th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => <FollowUpRow key={c.id} c={c} onSave={save} />)}
      </tbody>
    </table>
  );

  return (
    <AppShell active="followups" user={user} title="Follow-ups">
      {error && <div className="alert">{error}</div>}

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
        {unscheduled.length ? table(unscheduled) : <div className="empty">Every open lead has a follow-up date.</div>}
      </div>
    </AppShell>
  );
}
