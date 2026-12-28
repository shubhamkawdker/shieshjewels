"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";

export default function Chats() {
  const [user, setUser] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [chat, setChat] = useState<any>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const openRef = useRef<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  openRef.current = openId;

  const refresh = useCallback(async () => {
    const data = await call("/api/conversations");
    setUser(data.user);
    setList(data.conversations);
    const id = openRef.current;
    if (!id) return;
    const fresh = await call(`/api/conversations/${id}`);
    if (openRef.current === id) setChat(fresh); // ignore a late reply for a chat no longer open
  }, []);

  // Poll every few seconds; good enough for a POC.
  useEffect(() => {
    const tick = () => refresh().catch(() => {});
    tick();
    const timer = setInterval(tick, 3000);
    return () => clearInterval(timer);
  }, [refresh, openId]);

  useEffect(() => {
    if (user?.role === "ADMIN") call("/api/users").then(setTeam).catch(() => {});
  }, [user?.role]);

  useEffect(() => {
    bottom.current?.scrollIntoView();
  }, [chat?.id, chat?.messages.length]);

  async function run(action: () => Promise<unknown>) {
    setError("");
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      // Browsers block the clipboard on plain http addresses other than localhost.
      window.prompt("Copy this link:", link);
    }
  }

  function open(id: number) {
    setChat(null);
    setText("");
    setOpenId(id);
  }

  function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    run(async () => {
      const created = await call("/api/conversations", Object.fromEntries(new FormData(form)));
      form.reset();
      open(created.id);
    });
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || !chat) return;
    run(async () => {
      await call(`/api/conversations/${chat.id}/messages`, { body });
      setText("");
    });
  }

  if (!user) return <p className="card">Loading…</p>;
  const admin = user.role === "ADMIN";

  return (
    <>
      <header>
        <strong>Team Inbox</strong>
        <span>{user.name} ({admin ? "Admin" : "Salesperson"})</span>
        <span className="spacer" />
        {admin && <a href="/team">Team</a>}
        {admin && <a href="/simulator" target="_blank">Customer simulator</a>}
        <button className="plain" onClick={() => call("/api/logout", {}).then(() => (location.href = "/login"))}>Log out</button>
      </header>
      <div className="inbox">
        <aside className="side">
          <form className="stack" onSubmit={create}>
            <strong>New customer group</strong>
            <input name="title" placeholder="Group name" maxLength={128} required />
            <input name="customerCompany" placeholder="Customer company" maxLength={128} required />
            <input name="people" type="number" min={1} max={70} placeholder="Number of customer people" required />
            {admin && (
              <select name="ownerId">
                <option value="">Assign to me</option>
                {team.filter((t) => t.role === "SALES").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            <button disabled={busy}>Create group</button>
          </form>
          {list.map((c) => (
            <div key={c.id} className={"item" + (c.id === openId ? " active" : "")} onClick={() => open(c.id)}>
              <strong>{c.title}</strong>
              <div className="muted">{c.customerCompany}{admin && ` · ${c.owner.name}`}</div>
            </div>
          ))}
          {!list.length && <p className="muted item">No chats yet.</p>}
        </aside>
        <main className="chat">
          {error && <div className="error info">{error}</div>}
          {!chat && <p className="muted info">Select a chat.</p>}
          {chat && (
            <>
              <div className="info stack">
                <strong>{chat.title} · {chat.customerCompany}{admin && ` · ${chat.owner.name}`}</strong>
                {chat.groups.map((g: any) => (
                  <div key={g.id} className="muted">
                    <b>{g.name}</b>: {g.participants.length} joined
                    {g.participants.length > 0 && ` (${g.participants.map((p: any) => p.name || p.waId).join(", ")})`}
                    {g.inviteLink && (
                      <>
                        {" · "}<button type="button" className="plain" onClick={() => copy(g.inviteLink)}>{copied === g.inviteLink ? "Copied ✓" : "Copy invite link"}</button> {g.inviteLink}
                        {g.inviteLink.includes("/TEST") && <span className="error"> Test link: it will not open in WhatsApp.</span>}
                      </>
                    )}
                    {!g.waGroupId && !g.error && " · waiting for WhatsApp"}
                    {g.error && <span className="error"> · {g.error}</span>}
                  </div>
                ))}
                <div className="row">
                  <button type="button" className="plain" disabled={busy} onClick={() => run(() => call(`/api/conversations/${chat.id}/groups`, {}))}>
                    Add linked group
                  </button>
                  {chat.groups.length > 1 && (
                    <label className="muted">
                      <input type="checkbox" checked={chat.relayReplies}
                        onChange={(e) => run(() => call(`/api/conversations/${chat.id}`, { relayReplies: e.target.checked }, "PATCH"))} />{" "}
                      Share replies between linked groups, with the writer's name (needs customer consent)
                    </label>
                  )}
                </div>
              </div>
              <div className="messages">
                {chat.messages.map((m: any) => {
                  const failed = m.deliveries.filter((d: any) => d.status === "failed");
                  return (
                    <div key={m.id} className={"bubble" + (m.direction === "OUT" ? " out" : "")}>
                      <div className="muted">
                        {m.senderName}
                        {m.direction === "OUT" ? " · customer sees the company name" : chat.groups.length > 1 ? ` · ${m.group?.name}` : ""}
                      </div>
                      {m.body}
                      <div className="muted">{new Date(m.createdAt).toLocaleString()}</div>
                      {failed.length > 0 && <div className="error">Not sent to {failed.length} group(s): {failed[0].error}</div>}
                    </div>
                  );
                })}
                <div ref={bottom} />
              </div>
              <form className="composer" onSubmit={send}>
                <input value={text} onChange={(e) => setText(e.target.value)} maxLength={4096} placeholder="Type a message" />
                <button disabled={busy || !text.trim()}>Send</button>
              </form>
            </>
          )}
        </main>
      </div>
    </>
  );
}
