"use client";
import { useCallback, useEffect, useState } from "react";
import { call } from "@/lib/client";
import { Brand } from "../ui";

export default function Simulator() {
  const [groups, setGroups] = useState<any[]>([]);
  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => call("/api/simulator").then(setGroups).catch((e) => setError(e.message)), []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 3000);
    return () => clearInterval(timer);
  }, [load]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError("");
    try {
      await call("/api/simulator", { ...Object.fromEntries(new FormData(form)), groupId });
      (form.elements.namedItem("text") as HTMLInputElement).value = "";
      load();
    } catch (err: any) {
      setError(err.message);
    }
  }

  const group = groups.find((g) => String(g.id) === groupId);
  // What a member of this WhatsApp group would see on their phone.
  const feed = group
    ? [
        ...group.messages.map((m: any) => ({ at: m.id, from: m.senderName, body: m.body, out: false })),
        ...group.deliveries.map((d: any) => ({
          at: d.message.id,
          from: "Your company",
          body: d.message.direction === "IN" ? `${d.message.senderName}: ${d.message.body}` : d.message.body,
          out: true,
        })),
      ].sort((a, b) => a.at - b.at)
    : [];

  return (
    <>
      <header className="topbar">
        <Brand />
        <span className="badge warn">Test mode</span>
        <span className="grow" />
        <a className="btn ghost small" href="/chats">← Back to chats</a>
      </header>
      <div className="page">
        <div className="card stack">
          <div>
            <h1>Customer simulator</h1>
            <span className="muted">Stands in for a customer's phone. A new phone number joins the group, like tapping the invite link.</span>
          </div>
          <label className="field">WhatsApp group
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">Choose a group</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.participants.length}/7 joined)</option>)}
            </select>
          </label>
          {group && (
            <>
              <div className="phone">
                <div className="chat-head"><strong>{group.name}</strong><span className="muted">as seen by customers</span></div>
                <div className="messages">
                  {feed.map((m, i) => (
                    <div key={i} className={"bubble" + (m.out ? "" : " out")}>
                      <div className="sender">{m.from}</div>
                      {m.body}
                    </div>
                  ))}
                  {!feed.length && <div className="empty">No messages yet.</div>}
                </div>
              </div>
              <form className="stack" method="post" onSubmit={submit}>
                <div className="grid2">
                  <label className="field">Customer name<input name="name" required /></label>
                  <label className="field">Phone number<input name="phone" placeholder="919800000001" required /></label>
                </div>
                <label className="field">Message (leave empty to only join)<input name="text" /></label>
                <div><button>Send as customer</button></div>
              </form>
            </>
          )}
          {error && <div className="alert">{error}</div>}
        </div>
      </div>
    </>
  );
}
