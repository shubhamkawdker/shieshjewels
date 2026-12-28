"use client";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { Avatar, Brand, clock, day } from "../ui";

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
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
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
      const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
      const phoneNumbers = (data.phoneNumbers || "").split(/[\s,]+/).map((p) => p.replace(/\D/g, "")).filter(Boolean);
      const created = await call("/api/conversations", { ...data, phoneNumbers });
      form.reset();
      setCreating(false);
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

  if (!user) return <div className="empty">Loading…</div>;
  const admin = user.role === "ADMIN";
  const q = search.trim().toLowerCase();
  const shown = list.filter((c) => `${c.title} ${c.customerCompany} ${c.owner.name}`.toLowerCase().includes(q));

  return (
    <>
      <header className="topbar">
        <Brand />
        <span className="grow" />
        {admin && <a className="btn ghost small" href="/team">Team</a>}
        {admin && <a className="btn ghost small" href="/simulator" target="_blank">Customer simulator</a>}
        <Avatar name={user.name} size={34} />
        <div className="who">
          <strong>{user.name}</strong>
          <div className="muted">{admin ? "Admin" : "Salesperson"}</div>
        </div>
        <button className="ghost small" onClick={() => call("/api/logout", {}).then(() => (location.href = "/login"))}>Log out</button>
      </header>

      <div className="inbox">
        <aside className="side">
          <div className="side-head stack">
            <div className="row">
              <h2 className="grow">{admin ? "All chats" : "My chats"} <span className="badge">{list.length}</span></h2>
              <button className={"small" + (creating ? " ghost" : "")} onClick={() => setCreating(!creating)}>
                {creating ? "Cancel" : "+ New group"}
              </button>
            </div>
            <input type="search" aria-label="Search chats" placeholder="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {creating && (
            <form className="new-chat stack" onSubmit={create}>
              <label className="field">Group name<input name="title" maxLength={128} placeholder="e.g. Spring order" required /></label>
              <label className="field">Customer company<input name="customerCompany" maxLength={128} placeholder="e.g. Acme Ltd" required /></label>
              <label className="field">Number of customer people<input name="people" type="number" min={1} max={70} placeholder="7 per linked group" required /></label>
              <label className="field">Customer phone numbers (optional)
                <textarea name="phoneNumbers" rows={3} placeholder={"One per line or comma-separated, e.g.\n919800000001, 919800000002"} />
              </label>
              <span className="muted">Numbers you add here are invited straight into the group. Leave blank to invite everyone with the link instead.</span>
              {admin && (
                <label className="field">Salesperson
                  <select name="ownerId">
                    <option value="">Assign to me</option>
                    {team.filter((t) => t.role === "SALES").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              )}
              <button disabled={busy}>{busy ? "Creating…" : "Create group"}</button>
            </form>
          )}

          <div className="list">
            {shown.map((c) => (
              <button type="button" key={c.id} className={"item" + (c.id === openId ? " active" : "")} onClick={() => open(c.id)}>
                <Avatar name={c.title} />
                <span className="grow">
                  <span className="row" style={{ flexWrap: "nowrap" }}>
                    <strong className="grow truncate">{c.title}</strong>
                    <span className="muted">{day(c.updatedAt)}</span>
                  </span>
                  <span className="muted truncate" style={{ display: "block" }}>{c.customerCompany}{admin && ` · ${c.owner.name}`}</span>
                </span>
              </button>
            ))}
            {!shown.length && <div className="empty">{list.length ? "No chat matches your search." : "No chats yet. Create your first group."}</div>}
          </div>
        </aside>

        <main className="chat">
          {error && <div className="alert" style={{ margin: 12 }}>{error}</div>}
          {!chat && (
            <div className="empty">
              <span className="logo" style={{ width: 52, height: 52 }} aria-hidden>💬</span>
              <h2 style={{ color: "var(--ink)" }}>{openId ? "Loading chat…" : "Select a chat"}</h2>
              <span>Customers see your company name. Salesperson names stay inside this app.</span>
            </div>
          )}
          {chat && (
            <>
              <div className="chat-head">
                <Avatar name={chat.title} />
                <div className="grow">
                  <h2 className="truncate">{chat.title}</h2>
                  <div className="muted truncate">{chat.customerCompany}{admin && ` · handled by ${chat.owner.name}`}</div>
                </div>
                {chat.groups.length > 1 && (
                  <label className="row muted" title="Needs the customer's consent">
                    <input type="checkbox" checked={chat.relayReplies}
                      onChange={(e) => run(() => call(`/api/conversations/${chat.id}`, { relayReplies: e.target.checked }, "PATCH"))} />
                    Share replies across groups (with names)
                  </label>
                )}
              </div>

              <div className="groups">
                {chat.groups.map((g: any) => (
                  <div key={g.id} className="group-card">
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      <strong className="grow truncate">{g.name}</strong>
                      <span className="badge">{g.participants.length}/7 joined</span>
                    </div>
                    <div className="muted truncate" title={g.participants.map((p: any) => p.name || p.waId).join(", ")}>
                      {g.participants.map((p: any) => p.name || p.waId).join(", ") || "Waiting for customers to join"}
                    </div>
                    {g.inviteLink && (
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <span className="muted grow truncate" title={g.inviteLink}>{g.inviteLink}</span>
                        <button type="button" className="ghost small" onClick={() => copy(g.inviteLink)}>{copied === g.inviteLink ? "Copied ✓" : "Copy link"}</button>
                      </div>
                    )}
                    {g.inviteLink?.includes("/TEST") && <span><span className="badge warn">Test link · will not open in WhatsApp</span></span>}
                    {!g.waGroupId && !g.error && <span className="muted">Waiting for WhatsApp…</span>}
                    {g.error && <div className="alert">{g.error}</div>}
                  </div>
                ))}
                <button type="button" className="ghost small" style={{ flex: "none" }} disabled={busy}
                  onClick={() => run(() => call(`/api/conversations/${chat.id}/groups`, {}))}>
                  + Linked group
                </button>
              </div>

              <div className="messages">
                {!chat.messages.length && <div className="empty">No messages yet.</div>}
                {chat.messages.map((m: any, i: number) => {
                  const failed = m.deliveries.filter((d: any) => d.status === "failed");
                  const newDay = i === 0 || day(m.createdAt) !== day(chat.messages[i - 1].createdAt);
                  return (
                    <Fragment key={m.id}>
                      {newDay && <span className="daymark">{day(m.createdAt)}</span>}
                      <div className={"bubble" + (m.direction === "OUT" ? " out" : "")}>
                        <div className="sender">
                          {m.senderName}
                          {m.direction === "IN" && chat.groups.length > 1 && <span className="muted"> · {m.group?.name}</span>}
                        </div>
                        {m.body}
                        <div className="stamp">{clock(m.createdAt)}</div>
                        {failed.length > 0 && <div className="alert">Not sent to {failed.length} group(s): {failed[0].error}</div>}
                      </div>
                    </Fragment>
                  );
                })}
                <div ref={bottom} />
              </div>

              <form className="composer" onSubmit={send}>
                <input aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} maxLength={4096} placeholder="Type a message. The customer sees it from your company." />
                <button disabled={busy || !text.trim()}>Send</button>
              </form>
            </>
          )}
        </main>
      </div>
    </>
  );
}
