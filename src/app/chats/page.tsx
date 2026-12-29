"use client";
import { Fragment, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { call } from "@/lib/client";
import { Avatar, clock, day, money, STATUSES, STATUS_LABEL } from "../ui";
import { AppShell } from "../shell";

function ScheduleFollowUp({ conversationId, defaultOwnerId, onAdded }: { conversationId: number; defaultOwnerId: number; onAdded: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [dueAt, setDueAt] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!open) return <button type="button" className="secondary" style={{ width: "100%" }} onClick={() => setOpen(true)}>+ Schedule follow-up</button>;

  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!dueAt || !note.trim()) { setError("Enter a date and a note."); return; }
        setBusy(true);
        setError("");
        try {
          await call("/api/followups", { conversationId, dueAt, note: note.trim(), ownerId: defaultOwnerId });
          await onAdded();
          setOpen(false);
          setDueAt("");
          setNote("");
        } catch (err: any) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {error && <div className="alert">{error}</div>}
      <input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
      <input placeholder="Follow-up note" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="row">
        <button type="button" className="ghost small" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="small" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export default function Chats() {
  return (
    <Suspense fallback={<div className="empty">Loading…</div>}>
      <ChatsInner />
    </Suspense>
  );
}

function ChatsInner() {
  const openLeadId = useSearchParams().get("id");
  const [user, setUser] = useState<any>(null);
  const [list, setList] = useState<any[]>([]);
  const [openId, setOpenId] = useState<number | null>(openLeadId ? Number(openLeadId) : null);
  const [chat, setChat] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [search, setSearch] = useState("");
  const [phone, setPhone] = useState("");
  const [draft, setDraft] = useState("");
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
    setOpenId(id);
  }

  if (!user) return <div className="empty">Loading…</div>;
  const q = search.trim().toLowerCase();
  const shown = list.filter((c) => `${c.title} ${c.customerCompany}`.toLowerCase().includes(q));

  return (
    <AppShell active="chats" user={user} title="Communication Inbox" flush>
      <div className="inbox">
        <aside className="side">
          <div className="side-head stack">
            <div className="row">
              <h2 className="grow">Leads <span className="badge">{list.length}</span></h2>
              <button className="small" disabled={busy} onClick={() => run(() => call("/api/conversations/sync", {}))}>
                {busy ? "Syncing…" : "Sync from WhatsApp"}
              </button>
            </div>
            <input type="search" aria-label="Search chats" placeholder="Search chats" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          <div className="list">
            {shown.map((c) => (
              <button type="button" key={c.id} className={"item" + (c.id === openId ? " active" : "")} onClick={() => open(c.id)}>
                <Avatar name={c.title} />
                <span className="grow">
                  <span className="row" style={{ flexWrap: "nowrap" }}>
                    <strong className="grow truncate">{c.title}</strong>
                    <span className="muted">{day(c.updatedAt)}</span>
                  </span>
                  <span className="row" style={{ flexWrap: "nowrap" }}>
                    <span className="muted truncate grow">{c.customerCompany}</span>
                    <span className="badge">{c.status}</span>
                  </span>
                </span>
              </button>
            ))}
            {!shown.length && <div className="empty">{list.length ? "No chat matches your search." : "No leads yet."}</div>}
          </div>
        </aside>

        <main className="chat">
          {error && <div className="alert" style={{ margin: 12 }}>{error}</div>}
          {!chat && (
            <div className="empty">
              <span className="logo" style={{ width: 52, height: 52 }} aria-hidden>💬</span>
              <h2 style={{ color: "var(--ink)" }}>{openId ? "Loading chat…" : "Select a lead"}</h2>
              <span>Browse your leads on the left.</span>
            </div>
          )}
          {chat && (
            <>
              <div className="chat-head">
                <Avatar name={chat.title} />
                <div className="grow">
                  <h2 className="truncate">{chat.title}</h2>
                  <div className="muted truncate">{chat.customerCompany}</div>
                </div>
                <select
                  value={chat.status}
                  disabled={busy}
                  onChange={(e) => run(() => call(`/api/conversations/${chat.id}`, { status: e.target.value }, "PATCH"))}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                  ))}
                </select>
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
                      <button
                        type="button"
                        className="ghost small"
                        disabled={busy}
                        onClick={() => {
                          if (!window.confirm(`Delete "${g.name}"? This removes the group from WhatsApp itself, for every participant.`)) return;
                          if (chat.groups.length === 1) {
                            openRef.current = null; // last group: the whole chat disappears, stop refreshing it
                            setOpenId(null);
                            setChat(null);
                          }
                          run(() => call(`/api/conversations/${chat.id}/groups/${g.id}`, undefined, "DELETE"));
                        }}
                      >
                        Delete
                      </button>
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
                    <form
                      className="row"
                      style={{ flexWrap: "nowrap" }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!phone.trim()) return;
                        run(() => call(`/api/conversations/${chat.id}/groups/${g.id}/participants`, { phone })).then(() => setPhone(""));
                      }}
                    >
                      <input
                        className="grow"
                        type="tel"
                        placeholder="Add by phone number (e.g. 9198XXXXXXX)"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                      <button type="submit" className="ghost small" disabled={busy || !phone.trim()}>Add</button>
                    </form>
                  </div>
                ))}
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
                        {failed.length > 0 && (
                          <div className="alert">
                            {chat.groups.length ? `Not sent to ${failed.length} group(s): ${failed[0].error}` : `Not sent: ${failed[0].error}`}
                          </div>
                        )}
                      </div>
                    </Fragment>
                  );
                })}
                <div ref={bottom} />
              </div>

              <form
                className="row composer"
                style={{ flexWrap: "nowrap" }}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  run(() => call(`/api/conversations/${chat.id}/messages`, { body: draft })).then(() => setDraft(""));
                }}
              >
                <input
                  className="grow"
                  placeholder="Reply to this lead…"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button type="submit" disabled={busy || !draft.trim()}>Send</button>
              </form>
            </>
          )}
        </main>

        {chat && (
          <aside className="details">
            <h3>Conversation details</h3>
            <div className="detailrow">
              <label>Customer / group</label>
              <strong>{chat.title}</strong>
            </div>
            <div className="detailrow">
              <label>Type</label>
              <strong>{chat.customerWaId ? "Individual chat" : "WhatsApp group"}</strong>
            </div>
            <div className="detailrow">
              <label>Assigned owner</label>
              <strong>{chat.owner.name}</strong>
            </div>
            <div className="detailrow">
              <label>Linked company</label>
              <strong>{chat.customerCompany || "Not linked"}</strong>
            </div>
            <div className="detailrow">
              <label>Estimated value</label>
              <ValueField
                value={chat.estimatedValue}
                onSave={(v) => run(() => call(`/api/conversations/${chat.id}`, { estimatedValue: v }, "PATCH"))}
              />
            </div>

            <ScheduleFollowUp conversationId={chat.id} defaultOwnerId={chat.ownerId} onAdded={refresh} />

            {chat.followups.length > 0 && (
              <div className="detailrow" style={{ borderBottom: 0 }}>
                <label>Follow-ups</label>
                <div className="stack" style={{ gap: 6, marginTop: 6 }}>
                  {chat.followups.map((f: any) => (
                    <div key={f.id} className="followup-item">
                      <span className="muted">{day(f.dueAt)}</span>
                      <span className="truncate">{f.note}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </AppShell>
  );
}

function ValueField({ value, onSave }: { value: number; onSave: (value: number) => Promise<unknown> }) {
  const [text, setText] = useState(String(value));
  const [busy, setBusy] = useState(false);
  const dirty = Number(text) !== value && text.trim() !== "";

  return (
    <div className="value-field" title={money(value)}>
      <span className="muted">₹</span>
      <input
        type="number"
        min={0}
        className="value-input"
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        onBlur={async () => {
          if (!dirty) return;
          setBusy(true);
          try {
            await onSave(Number(text));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
