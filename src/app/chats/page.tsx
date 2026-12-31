"use client";
import { Fragment, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { call, poll } from "@/lib/client";
import { isSharedChat } from "@/lib/shared";
import { Avatar, clock, day, money, STATUSES, STATUS_LABEL } from "../ui";
import { AppShell } from "../shell";

function NewConversation({ user, shared, canWriteFirst, onClose, onCreated }: { user: any; shared: boolean; canWriteFirst: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const [title, setTitle] = useState("");
  const [customerCompany, setCustomerCompany] = useState("");
  const [people, setPeople] = useState("1");
  const [phoneNumbers, setPhoneNumbers] = useState("");
  const [team, setTeam] = useState<any[]>([]);
  const [ownerId, setOwnerId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user.role === "ADMIN") call("/api/team").then((d) => setTeam(d.team)).catch(() => {});
  }, [user.role]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const n = Number(people);
    if (!title.trim() || !customerCompany.trim()) { setError("Enter a group name and customer company."); return; }
    if (!Number.isInteger(n) || n < 1 || n > 70) { setError("Number of customer people must be between 1 and 70."); return; }
    setBusy(true);
    try {
      const phoneList = phoneNumbers.split(/[,\n]+/).map((s) => s.trim()).filter(Boolean);
      const body: any = { title: title.trim(), customerCompany: customerCompany.trim(), people: n, phoneNumbers: phoneList };
      if (user.role === "ADMIN" && ownerId) body.ownerId = Number(ownerId);
      const conv = await call("/api/conversations", body);
      onCreated(conv.id);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="card stack modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>New conversation</h2>
        {error && <div className="alert">{error}</div>}
        <div className="formgrid">
          <div className="formgroup full">
            <label>Group name</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Shiesh Jewels – Mumbai Retailers" />
          </div>
          <div className="formgroup full">
            <label>Customer company</label>
            <input value={customerCompany} onChange={(e) => setCustomerCompany(e.target.value)} placeholder="e.g. Raj Jewellers" />
          </div>
          <div className="formgroup">
            <label>Number of customer people</label>
            <input type="number" min={1} max={70} value={people} onChange={(e) => setPeople(e.target.value)} />
          </div>
          {user.role === "ADMIN" && (
            <div className="formgroup">
              <label>Owner</label>
              <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                <option value="">Assign to me</option>
                {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}
          <div className="formgroup full">
            <label>Phone numbers to invite directly (optional)</label>
            <textarea
              rows={3}
              value={phoneNumbers}
              onChange={(e) => setPhoneNumbers(e.target.value)}
              placeholder={"One per line, digits only, e.g.\n919800000001\n919800000002"}
            />
            <span className="muted" style={{ fontSize: 12 }}>
              {shared
                ? `Shared chat: each person must agree to it${canWriteFirst ? "" : ", and must have messaged our number in the last 24 hours"}. You can add more people later. More than 7 are split across several chats.`
                : "More than 7 people are split across several WhatsApp groups automatically. Anyone not listed here can join later with the invite link."}
            </span>
          </div>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Creating…" : "Create"}</button>
        </div>
      </form>
    </div>
  );
}

function NewMessage({ canWriteFirst, onClose, onCreated }: { canWriteFirst: boolean; onClose: () => void; onCreated: (id: number) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      onCreated((await call("/api/conversations", Object.fromEntries(new FormData(e.currentTarget)))).id);
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="card stack modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>New message</h2>
        {error && <div className="alert">{error}</div>}
        <div className="formgrid">
          <div className="formgroup full">
            <label htmlFor="nm-phone">Phone number</label>
            <input id="nm-phone" name="phone" type="tel" required placeholder="e.g. 919800000001" />
          </div>
          <div className="formgroup">
            <label htmlFor="nm-name">Name (optional)</label>
            <input id="nm-name" name="name" maxLength={128} />
          </div>
          <div className="formgroup">
            <label htmlFor="nm-company">Company (optional)</label>
            <input id="nm-company" name="customerCompany" maxLength={128} />
          </div>
          <div className="formgroup full">
            <label htmlFor="nm-body">Message</label>
            <textarea id="nm-body" name="body" rows={3} required />
            <span className="muted" style={{ fontSize: 12 }}>
              {canWriteFirst
                ? "If they haven't written to us in the last 24 hours, this goes out inside our approved WhatsApp template, which Meta charges for. Only write to people who agreed to hear from us."
                : "This person must have messaged our number in the last 24 hours, or WhatsApp will not deliver it."}
            </span>
          </div>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="submit" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
        </div>
      </form>
    </div>
  );
}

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
  const [groupsShared, setGroupsShared] = useState(false);
  const [canWriteFirst, setCanWriteFirst] = useState(false);
  const [list, setList] = useState<any[]>([]);
  const [openId, setOpenId] = useState<number | null>(openLeadId ? Number(openLeadId) : null);
  const [chat, setChat] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");
  const [search, setSearch] = useState("");
  const [phone, setPhone] = useState("");
  const [draft, setDraft] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showMessage, setShowMessage] = useState(false);
  const [team, setTeam] = useState<any[]>([]);
  const openRef = useRef<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  openRef.current = openId;

  const refresh = useCallback(async () => {
    const data = await call("/api/conversations");
    setUser(data.user);
    setGroupsShared(data.groupsShared);
    setCanWriteFirst(data.canWriteFirst);
    setList(data.conversations);
    const id = openRef.current;
    if (!id) return;
    const fresh = await call(`/api/conversations/${id}`);
    if (openRef.current === id) setChat(fresh); // ignore a late reply for a chat no longer open
  }, []);

  // Poll every few seconds; good enough for a POC.
  useEffect(() => poll(refresh, 3000), [refresh, openId]);

  useEffect(() => {
    bottom.current?.scrollIntoView();
  }, [chat?.id, chat?.messages.length]);

  useEffect(() => {
    if (user?.role === "ADMIN") call("/api/team").then((d) => setTeam(d.team)).catch(() => {});
  }, [user?.role]);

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
      {showMessage && (
        <NewMessage
          canWriteFirst={canWriteFirst}
          onClose={() => setShowMessage(false)}
          onCreated={async (id) => {
            setShowMessage(false);
            await refresh();
            open(id);
          }}
        />
      )}
      {showNew && (
        <NewConversation
          user={user}
          shared={groupsShared}
          canWriteFirst={canWriteFirst}
          onClose={() => setShowNew(false)}
          onCreated={async (id) => {
            setShowNew(false);
            await refresh();
            open(id);
          }}
        />
      )}
      <div className="inbox">
        <aside className="side">
          <div className="side-head stack">
            <div className="row">
              <h2 style={{ flexBasis: "100%" }}>Leads <span className="badge">{list.length}</span></h2>
              <button className="ghost small" onClick={() => setShowMessage(true)}>+ New message</button>
              <button className="ghost small" onClick={() => setShowNew(true)}>+ New conversation</button>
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

              {!chat.customerWaId && (
              <div className="groups">
                {chat.groups.map((g: any) => {
                  const deleteGroup = () => {
                    if (!window.confirm(`Delete "${g.name}"? ${isSharedChat(g.waGroupId) ? "Members will no longer receive each other's messages." : g.waGroupId ? "This removes the group from WhatsApp itself, for every participant." : "This removes the failed attempt."}`)) return;
                    if (chat.groups.length === 1) {
                      openRef.current = null; // last group: the whole chat disappears, stop refreshing it
                      setOpenId(null);
                      setChat(null);
                    }
                    run(() => call(`/api/conversations/${chat.id}/groups/${g.id}`, undefined, "DELETE"));
                  };
                  return (
                    <div key={g.id} className="group-card">
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <strong className="grow truncate">{g.name}</strong>
                        {isSharedChat(g.waGroupId) && <span className="badge warn">Shared chat</span>}
                        {g.waGroupId && <span className="badge">{g.participants.length}/7 joined</span>}
                        {g.error && <span className="badge warn">Failed</span>}
                        {!g.waGroupId && !g.error && <span className="badge warn">Creating…</span>}
                        <button type="button" className="ghost small" disabled={busy} onClick={deleteGroup}>Delete</button>
                      </div>
                      {g.error && (
                        <div className="alert">
                          WhatsApp couldn't create this group: {g.error}. Delete it and try again, or check your WhatsApp Business account's Groups API access.
                        </div>
                      )}
                      {!g.waGroupId && !g.error && (
                        <div className="muted">Waiting for WhatsApp to confirm this group…</div>
                      )}
                      {g.waGroupId && (
                        <>
                          {isSharedChat(g.waGroupId) && g.participants.length > 0 ? (
                            <div className="row" style={{ gap: 6 }}>
                              {g.participants.map((p: any) => (
                                <span key={p.id} className="badge" title={p.waId}>
                                  {p.name || p.waId}{" "}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${p.name || p.waId}`}
                                    title="Remove from this chat"
                                    disabled={busy}
                                    style={{ all: "unset", cursor: "pointer", padding: "0 2px" }}
                                    onClick={() => {
                                      if (!window.confirm(`Remove ${p.name || p.waId} from "${g.name}"? They will stop receiving its messages and can't rejoin with the invite link.`)) return;
                                      run(() => call(`/api/conversations/${chat.id}/groups/${g.id}/participants`, { waId: p.waId }, "DELETE"));
                                    }}
                                  >
                                    ×
                                  </button>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="muted truncate" title={g.participants.map((p: any) => p.name || p.waId).join(", ")}>
                              {g.participants.map((p: any) => p.name || p.waId).join(", ") || "Waiting for customers to join"}
                            </div>
                          )}
                          {g.inviteLink && (
                            <div className="row" style={{ flexWrap: "nowrap" }}>
                              <span className="muted grow truncate" title={g.inviteLink}>{g.inviteLink}</span>
                              <button type="button" className="ghost small" onClick={() => copy(g.inviteLink)}>{copied === g.inviteLink ? "Copied ✓" : "Copy link"}</button>
                            </div>
                          )}
                          {isSharedChat(g.waGroupId) && g.inviteLink && (
                            <div className="muted">Invite link: members can forward it to add people.</div>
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
                        </>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="ghost small"
                  style={{ flex: "none", alignSelf: "center", whiteSpace: "nowrap" }}
                  disabled={busy}
                  onClick={() => run(() => call(`/api/conversations/${chat.id}/groups`, {}))}
                >
                  {groupsShared ? "+ Add another shared chat" : "+ Add another WhatsApp group"}
                </button>
              </div>
              )}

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
                            {chat.groups.length ? `Not sent to ${failed.length} ${chat.groups.some((g: any) => isSharedChat(g.waGroupId)) ? "person(s)" : "group(s)"}: ${failed[0].error}` : `Not sent: ${failed[0].error}`}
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
              <strong>{chat.customerWaId ? "Individual chat" : chat.groups.some((g: any) => isSharedChat(g.waGroupId)) ? "Shared chat (not a WhatsApp group)" : "WhatsApp group"}</strong>
            </div>
            <div className="detailrow">
              <label>Assigned owner</label>
              {user.role === "ADMIN" ? (
                <select
                  value={chat.ownerId}
                  disabled={busy}
                  onChange={(e) => run(() => call(`/api/conversations/${chat.id}`, { ownerId: Number(e.target.value) }, "PATCH"))}
                >
                  {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              ) : (
                <strong>{chat.owner.name}</strong>
              )}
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
