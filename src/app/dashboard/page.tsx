"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, day } from "../ui";
import { AppShell } from "../shell";

const STATUS_LABEL: Record<string, string> = { NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", WON: "Won", LOST: "Lost" };
const STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "WON", "LOST"];
const OPEN_STATUSES = new Set(["NEW", "CONTACTED", "QUALIFIED"]);

function isDueToday(iso: string | null) {
  if (!iso) return false;
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return new Date(iso) <= endOfToday;
}

export default function Dashboard() {
  const [user, setUser] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);

  useEffect(() => {
    const tick = () => call("/api/conversations").then((d) => { setUser(d.user); setList(d.conversations); }).catch(() => {});
    tick();
    const timer = setInterval(tick, 10000);
    return () => clearInterval(timer);
  }, []);

  if (!user) return <div className="empty">Loading…</div>;

  const totalLeads = list.length;
  const openConversations = list.filter((c) => OPEN_STATUSES.has(c.status)).length;
  const messagesCaptured = list.reduce((sum, c) => sum + c.messageCount, 0);
  const followUpsDue = list.filter((c) => !["WON", "LOST"].includes(c.status) && isDueToday(c.followUpAt)).length;
  const recent = list.slice(0, 5);
  const pipeline = STATUSES.map((s) => ({ status: s, count: list.filter((c) => c.status === s).length }));
  const maxPipeline = Math.max(1, ...pipeline.map((p) => p.count));

  return (
    <AppShell
      active="dashboard"
      user={user}
      title={`Good day, ${user.name.split(" ")[0]}`}
      actions={<a className="btn" href="/chats">Open communication inbox →</a>}
    >
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Total leads</span>
          <span className="stat-value">{totalLeads}</span>
          <span className="stat-hint">Active pipeline</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Open conversations</span>
          <span className="stat-value">{openConversations}</span>
          <span className="stat-hint">Not yet won or lost</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Messages captured</span>
          <span className="stat-value">{messagesCaptured}</span>
          <span className="stat-hint">Across all conversations</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Follow-ups due</span>
          <span className="stat-value">{followUpsDue}</span>
          <span className="stat-hint">Due today or earlier</span>
        </div>
      </div>

      <div className="panel-grid">
        <div className="card">
          <div className="panel-head">
            <h2>Recent conversations</h2>
          </div>
          {!recent.length && <div className="empty">No leads yet.</div>}
          {recent.map((c) => (
            <div key={c.id} className="convo-row">
              <Avatar name={c.title} />
              <div className="convo-main">
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <strong className="grow truncate">{c.title}</strong>
                  <span className="muted">{day(c.updatedAt)}</span>
                </div>
                <div className="convo-snippet truncate">{c.lastMessage ? c.lastMessage.body : "No messages yet"}</div>
              </div>
              <span className="badge">{c.customerWaId ? "1:1" : "Group"}</span>
            </div>
          ))}
          {recent.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <a href="/chats">View all conversations</a>
            </div>
          )}
        </div>

        <div className="card">
          <div className="panel-head">
            <h2>Lead pipeline</h2>
          </div>
          {pipeline.map((p) => (
            <div key={p.status} className="pipeline-row">
              <span>{STATUS_LABEL[p.status]}</span>
              <span className="pipeline-bar">
                <span style={{ width: `${(p.count / maxPipeline) * 100}%` }} />
              </span>
              <span className="pipeline-count">{p.count}</span>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
