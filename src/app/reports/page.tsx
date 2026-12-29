"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { money, STATUSES, STATUS_LABEL } from "../ui";
import { AppShell } from "../shell";

export default function Reports() {
  const [user, setUser] = useState<any>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    call("/api/conversations").then((d) => setUser(d.user)).catch(() => {});
    const tick = () => call("/api/reports").then(setData).catch(() => {});
    tick();
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, []);

  if (!user || !data) return <div className="empty">Loading…</div>;

  const maxPipeline = Math.max(1, ...STATUSES.map((s) => data.pipeline[s]));
  const maxSent = Math.max(1, ...data.messagesByRep.map((r: any) => r.sent));

  return (
    <AppShell active="reports" user={user} title="Reports">
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">Messages received</span>
          <span className="stat-value">{data.messages.received}</span>
          <span className="stat-hint">From customers</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Messages sent</span>
          <span className="stat-value">{data.messages.sent}</span>
          <span className="stat-hint">By your team</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Closed leads</span>
          <span className="stat-value">{data.conversion.closed}</span>
          <span className="stat-hint">{data.conversion.won} won · {data.conversion.lost} lost</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Win rate</span>
          <span className="stat-value">{data.conversion.rate === null ? "—" : `${Math.round(data.conversion.rate * 100)}%`}</span>
          <span className="stat-hint">Of closed leads</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pipeline value</span>
          <span className="stat-value">{money(data.pipelineValue)}</span>
          <span className="stat-hint">Sum of estimated deal value</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Group conversations</span>
          <span className="stat-value">{data.groupConversations}</span>
          <span className="stat-hint">Of your conversations</span>
        </div>
      </div>

      <div className="panel-grid">
        <div className="card">
          <div className="panel-head"><h2>Pipeline by stage</h2></div>
          {STATUSES.map((s) => (
            <div key={s} className="pipeline-row">
              <span>{STATUS_LABEL[s]}</span>
              <span className="pipeline-bar"><span style={{ width: `${(data.pipeline[s] / maxPipeline) * 100}%` }} /></span>
              <span className="pipeline-count">{data.pipeline[s]}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="panel-head"><h2>Replies sent by rep</h2></div>
          {!data.messagesByRep.length && <div className="empty">No replies sent yet.</div>}
          {data.messagesByRep.map((r: any) => (
            <div key={r.userId} className="pipeline-row">
              <span className="truncate">{r.name}</span>
              <span className="pipeline-bar"><span style={{ width: `${(r.sent / maxSent) * 100}%` }} /></span>
              <span className="pipeline-count">{r.sent}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>Representative activity</h2></div>
        <table className="lead-table">
          <thead>
            <tr>
              <th>Representative</th>
              <th>Leads</th>
              <th>Messages captured</th>
              <th>Pipeline value</th>
            </tr>
          </thead>
          <tbody>
            {data.activityByRep.map((r: any) => (
              <tr key={r.userId}>
                <td>{r.name}</td>
                <td>{r.leads}</td>
                <td>{r.messages}</td>
                <td>{money(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 11, marginTop: 10 }}>
          Metrics are calculated from your own records, not Meta delivery or read receipts.
        </p>
      </div>
    </AppShell>
  );
}
