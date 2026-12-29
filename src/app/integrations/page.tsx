"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/client";
import { AppShell } from "../shell";

function Check({ ok, label, hint }: { ok: boolean; label: string; hint?: string }) {
  return (
    <div className="check-row">
      <span className={"check-dot " + (ok ? "ok" : "bad")} />
      <span className="check-label">{label}</span>
      {hint && <span className="check-hint">{hint}</span>}
    </div>
  );
}

function PhoneAppSync({ status }: { status: any }) {
  const [note, setNote] = useState("");
  const co = status.coexistence ?? {};
  const on = co.onBusinessApp === true;

  async function sync(type: "smb_app_state_sync" | "history", label: string) {
    if (!window.confirm(`Ask WhatsApp to send the phone app's ${label}? Meta allows this only once, within 24 hours of linking the phone.`)) return;
    setNote("");
    try {
      await call("/api/integrations/app-sync", { type });
      setNote(`Requested. The ${label} will appear in the inbox as WhatsApp sends it.`);
    } catch (e: any) {
      setNote(e.message);
    }
  }

  return (
    <div className="card stack">
      <h2>WhatsApp phone app sync</h2>
      {co.error ? (
        <Check ok={false} label="Could not read the number's status from WhatsApp" hint={co.error} />
      ) : (
        <Check
          ok={on}
          label={on ? "Number is linked to the WhatsApp Business phone app" : "Number is not linked to the WhatsApp Business phone app"}
          hint={co.platform ?? undefined}
        />
      )}
      <Check ok={Boolean(status.lastPhoneAppAt)} label="Last message sent from the phone app" hint={fmt(status.lastPhoneAppAt)} />
      <span className="muted">
        {on
          ? "Replies sent from the phone show up in each chat as “WhatsApp app”. Group chats are not synced by WhatsApp."
          : "Replies sent from the phone can only show up here once WhatsApp links this number to the phone app (Coexistence), which a Meta Tech Provider sets up through Embedded Signup."}
      </span>
      {on && (
        <div className="row">
          <button className="secondary small" onClick={() => sync("history", "past chats")}>Import past chats</button>
          <button className="secondary small" onClick={() => sync("smb_app_state_sync", "contacts")}>Import contacts</button>
        </div>
      )}
      {note && <div className="muted">{note}</div>}
    </div>
  );
}

function fmt(iso: string | null) {
  return iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never";
}

export default function Integrations() {
  const [user, setUser] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    call("/api/conversations").then((d) => setUser(d.user)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user || user.role !== "ADMIN") return;
    const tick = () => call("/api/integrations/status").then(setStatus).catch((e) => setError(e.message));
    tick();
    const timer = setInterval(tick, 15000);
    return () => clearInterval(timer);
  }, [user]);

  if (!user) return <div className="empty">Loading…</div>;

  if (user.role !== "ADMIN") {
    return (
      <AppShell active="integrations" user={user} title="Integration Readiness">
        <div className="card empty">Only admins can view integration details.</div>
      </AppShell>
    );
  }

  return (
    <AppShell active="integrations" user={user} title="Integration Readiness">
      {error && <div className="alert">{error}</div>}
      {!status ? (
        <div className="empty">Loading…</div>
      ) : (
        <div className="panel-grid">
          <div className="card stack">
            <h2>WhatsApp Cloud API</h2>
            <Check ok={status.mode === "live"} label={status.mode === "live" ? "Running in live mode" : "Running in mock mode"} hint={`Graph API ${status.graphVersion}`} />
            <Check ok={status.env.accessToken} label="Access token configured" />
            <Check ok={status.env.phoneNumberId} label="Phone number configured" hint={status.phoneNumberIdMasked ?? undefined} />
            <Check ok={status.env.appSecret} label="Webhook signature secret configured" />
            <Check ok={status.env.verifyToken} label="Webhook verify token configured" />
          </div>

          <div className="card stack">
            <h2>Live activity</h2>
            <Check ok={Boolean(status.lastInboundAt)} label="Last message received" hint={fmt(status.lastInboundAt)} />
            <Check ok={Boolean(status.lastOutboundAt)} label="Last reply sent" hint={fmt(status.lastOutboundAt)} />
            <Check ok={status.failedDeliveries === 0} label={`${status.failedDeliveries} failed deliveries`} />
            <Check ok={status.totalLeads > 0} label={`${status.totalLeads} direct customer leads captured`} />
          </div>

          <PhoneAppSync status={status} />
        </div>
      )}
    </AppShell>
  );
}
