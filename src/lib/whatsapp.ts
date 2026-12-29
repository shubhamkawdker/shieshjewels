// Everything that depends on Meta's formats lives here and in parseWebhook (inbox.ts).
// NOTE: these shapes come from third-party documentation and have NOT been verified
// against a real Official Business Account yet.
import { randomUUID } from "node:crypto";

export const isLive = () => process.env.WHATSAPP_MODE === "live";

export type CreatedGroup = { waGroupId?: string; requestId?: string; inviteLink?: string };

function env(name: string) {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function graph(path: string, body?: object, method?: string) {
  const version = process.env.WHATSAPP_GRAPH_VERSION || "v26.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${path}`, {
    method: method || (body ? "POST" : "GET"),
    headers: {
      Authorization: `Bearer ${env("WHATSAPP_ACCESS_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `WhatsApp API error ${res.status}`);
  return json;
}

export async function createGroup(subject: string): Promise<CreatedGroup> {
  if (!isLive()) {
    const id = randomUUID().replace(/-/g, "").slice(0, 18);
    return { waGroupId: `${id}@g.us`, inviteLink: `https://chat.whatsapp.com/TEST${id}` };
  }
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/groups`, {
    messaging_product: "whatsapp",
    subject,
    join_approval_mode: "auto_approve",
  });
  // The id may come back now, or later in a group_lifecycle_update webhook.
  const waGroupId: string | undefined = res.id ?? res.group_id ?? res.data?.groups?.[0]?.id;
  let inviteLink: string | undefined;
  if (waGroupId) inviteLink = (await graph(`${waGroupId}/invite_link`).catch(() => ({}))).invite_link;
  return { waGroupId, requestId: res.request_id, inviteLink };
}

/** Adds customers directly to a group by phone number, instead of waiting for them to tap the invite link. */
export async function addParticipants(waGroupId: string, waIds: string[]): Promise<string[]> {
  if (!waIds.length) return [];
  if (!isLive()) return waIds;
  await graph(`${waGroupId}/participants`, {
    messaging_product: "whatsapp",
    participants: waIds.map((wa_id) => ({ wa_id })),
  });
  return waIds;
}

export type RemoteGroup = { id: string; subject: string };

/** Groups that already exist on WhatsApp for this business number, e.g. created directly in the app. */
export async function listGroups(): Promise<RemoteGroup[]> {
  if (!isLive()) return [];
  const groups: RemoteGroup[] = [];
  let after: string | undefined;
  do {
    const qs = new URLSearchParams({ limit: "200", ...(after ? { after } : {}) });
    const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/groups?${qs}`);
    const page: any[] = res?.data?.groups ?? res?.data ?? res?.groups ?? [];
    for (const g of page) if (g?.id) groups.push({ id: g.id, subject: g.subject || "" });
    after = page.length ? res?.paging?.cursors?.after : undefined;
  } while (after);
  return groups;
}

/** Dissolves the group on WhatsApp itself, removing every participant including the business. */
export async function deleteGroup(waGroupId: string): Promise<void> {
  if (!isLive()) return;
  await graph(waGroupId, undefined, "DELETE");
}

export async function sendGroupText(waGroupId: string, text: string): Promise<string> {
  if (!isLive()) return `wamid.TEST-${randomUUID()}`;
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "group",
    to: waGroupId,
    type: "text",
    text: { body: text },
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new Error("WhatsApp did not return a message id");
  return id;
}

export type NumberStatus = { onBusinessApp: boolean; platform: string | null };

/** Whether the number is also active in the WhatsApp Business phone app (Coexistence), as Meta reports it. */
export async function numberStatus(): Promise<NumberStatus> {
  if (!isLive()) return { onBusinessApp: false, platform: null };
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}?fields=is_on_biz_app,platform_type`);
  return { onBusinessApp: Boolean(res.is_on_biz_app), platform: res.platform_type ?? null };
}

/** Coexistence only: asks Meta to send the phone app's contacts or past 1:1 chats to our webhook (allowed once, within 24h of onboarding). */
export async function requestAppSync(syncType: "smb_app_state_sync" | "history"): Promise<void> {
  if (!isLive()) return;
  await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/smb_app_data`, { messaging_product: "whatsapp", sync_type: syncType });
}

/** Sends a text message directly to a customer's phone number (a 1:1 chat, not a group). */
export async function sendText(waId: string, text: string): Promise<string> {
  if (!isLive()) return `wamid.TEST-${randomUUID()}`;
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    messaging_product: "whatsapp",
    to: waId,
    type: "text",
    text: { body: text },
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new Error("WhatsApp did not return a message id");
  return id;
}
