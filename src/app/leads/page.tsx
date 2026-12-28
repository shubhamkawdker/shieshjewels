"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, day } from "../ui";
import { AppShell } from "../shell";

const STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"];

export default function Leads() {
  const [user, setUser] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  function refresh() {
    return call("/api/conversations").then((d) => { setUser(d.user); setList(d.conversations); });
  }

  useEffect(() => {
    refresh().catch(() => {});
    const timer = setInterval(() => refresh().catch(() => {}), 10000);
    return () => clearInterval(timer);
  }, []);

  async function setLeadStatus(id: number, value: string) {
    setError("");
    try {
      await call(`/api/conversations/${id}`, { status: value }, "PATCH");
      await refresh();
    } catch (e: any) {
      setError(e.message);
    }
  }

  if (!user) return <div className="empty">Loading…</div>;

  const q = search.trim().toLowerCase();
  const shown = list.filter(
    (c) => (!status || c.status === status) && `${c.title} ${c.customerCompany} ${c.ownerName}`.toLowerCase().includes(q)
  );

  return (
    <AppShell active="leads" user={user} title="Leads & Customers">
      <div className="card stack">
        <div className="filter-bar">
          <input type="search" placeholder="Search by name, company or owner" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="grow" />
          <span className="muted">{shown.length} of {list.length} leads</span>
        </div>

        {error && <div className="alert">{error}</div>}

        <table className="lead-table">
          <thead>
            <tr>
              <th className="wrap">Lead</th>
              <th>Company</th>
              <th>Owner</th>
              <th>Messages</th>
              <th>Last activity</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.id}>
                <td className="wrap">
                  <div className="row" style={{ flexWrap: "nowrap" }}>
                    <Avatar name={c.title} size={30} />
                    <span className="truncate">{c.title}</span>
                  </div>
                </td>
                <td className="truncate">{c.customerCompany || "—"}</td>
                <td>{c.ownerName}</td>
                <td>{c.messageCount}</td>
                <td>{day(c.updatedAt)}</td>
                <td>
                  <select className="status-select" value={c.status} onChange={(e) => setLeadStatus(c.id, e.target.value)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </td>
                <td><a href={`/chats?id=${c.id}`}>Open chat →</a></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <div className="empty">No leads match your filters.</div>}
      </div>
    </AppShell>
  );
}
