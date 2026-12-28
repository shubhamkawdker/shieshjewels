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
        </div>
      )}
    </AppShell>
  );
}
