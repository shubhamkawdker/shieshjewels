"use client";
import { useCallback, useEffect, useState } from "react";
import { call } from "@/lib/client";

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
    <div className="card stack">
      <h2>Customer simulator (test mode)</h2>
      <p className="muted">Stands in for a customer's phone. Using a new phone number joins the group, like tapping the invite link.</p>
      <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>
        <option value="">Choose a WhatsApp group</option>
        {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.participants.length}/7 joined)</option>)}
      </select>
      {group && (
        <>
          <div className="messages" style={{ background: "#efeae2", maxHeight: 360 }}>
            {feed.map((m, i) => (
              <div key={i} className={"bubble" + (m.out ? " out" : "")}>
                <div className="muted">{m.from}</div>
                {m.body}
              </div>
            ))}
            {!feed.length && <span className="muted">No messages yet.</span>}
          </div>
          <form className="stack" onSubmit={submit}>
            <div className="row">
              <input name="name" placeholder="Customer name" required />
              <input name="phone" placeholder="Phone, e.g. 919800000001" required />
            </div>
            <input name="text" placeholder="Message (leave empty to only join)" />
            <button>Send as customer</button>
          </form>
        </>
      )}
      {error && <span className="error">{error}</span>}
    </div>
  );
}
