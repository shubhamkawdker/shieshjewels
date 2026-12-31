// Everything that depends on Meta's formats lives here and in parseWebhook (inbox.ts).
// NOTE: these shapes come from third-party documentation and have NOT been verified
// against a real Official Business Account yet.
import { randomUUID } from "node:crypto";
import { isSharedChat, newInviteLink, SHARED_PREFIX } from "./shared";

export const isLive = () => process.env.WHATSAPP_MODE === "live";

/** New groups are shared chats (see shared.ts) instead of real WhatsApp groups. */
export const groupsShared = () => process.env.WHATSAPP_GROUPS_MODE === "shared";

// Indian numbers are often typed without the country code; assume 91 for a bare 10-digit number.
export function normalizeWaId(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/** What is wrong with a normalized number, or null. An Indian number is always 91 plus 10 digits, so a missed digit is caught here. */
export function phoneProblem(waId: string): string | null {
  if (!/^\d{7,15}$/.test(waId)) return `"${waId}" is not a valid phone number. Use digits only, with country code`;
  if (waId.startsWith("91") && waId.length !== 12) return `${waId} has ${waId.length - 2} digits after 91, but Indian numbers have 10. Please check it`;
  return null;
}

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
  // Meta gives this code both for a template still in review and for a wrong template name or language.
  if (json?.error?.code === 132001) {
    throw new Error("Meta has not approved our first-contact message template yet, so we can only write to people who messaged us in the last 24 hours. Ask them to send us a \"Hi\" first");
  }
  if (!res.ok) throw new Error(json?.error?.message || `WhatsApp API error ${res.status}`);
  return json;
}

/** Our own number as customers dial it, digits only. */
async function businessNumber(): Promise<string> {
  if (!isLive()) return "15550000000";
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}?fields=display_phone_number`);
  return String(res.display_phone_number).replace(/\D/g, "");
}

export async function createGroup(subject: string): Promise<CreatedGroup> {
  if (groupsShared()) {
    return { waGroupId: `${SHARED_PREFIX}${randomUUID()}`, inviteLink: newInviteLink(await businessNumber(), subject) };
  }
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
  if (!isLive() || isSharedChat(waGroupId)) return waIds;
  await graph(`${waGroupId}/participants`, {
    messaging_product: "whatsapp",
    participants: waIds.map((wa_id) => ({ wa_id })),
  });
  return waIds;
}

export type RemoteGroup = { id: string; subject: string };

/** Groups that already exist on WhatsApp for this business number, e.g. created directly in the app. */
export async function listGroups(): Promise<RemoteGroup[]> {
  if (!isLive() || groupsShared()) return [];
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
  if (!isLive() || isSharedChat(waGroupId)) return;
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

/** Asks a customer to tap one of up to 10 options; the tapped option's id comes back in the webhook. */
export async function sendChoice(waId: string, question: string, options: { id: string; title: string }[]): Promise<void> {
  if (!isLive()) return;
  // WhatsApp allows at most 3 buttons (20 characters each); more options need a list (24 characters).
  const interactive = options.length <= 3
    ? { type: "button", action: { buttons: options.map((o) => ({ type: "reply", reply: { id: o.id, title: o.title.slice(0, 20) } })) } }
    : { type: "list", action: { button: "Choose a chat", sections: [{ title: "Chats", rows: options.map((o) => ({ id: o.id, title: o.title.slice(0, 24) })) }] } };
  await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    messaging_product: "whatsapp",
    to: waId,
    type: "interactive",
    interactive: { ...interactive, body: { text: question } },
  });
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

/** The approved template used to write to someone who has not messaged us in the last 24 hours, or null if none is set up. */
export const templateName = () => process.env.WHATSAPP_TEMPLATE_NAME || null;

export const MAX_TEMPLATE_TEXT = 900;

/** Sends text inside the approved template, whose body must have exactly one variable, {{1}}. Meta charges for these. */
export async function sendTemplate(waId: string, text: string): Promise<string> {
  // WhatsApp rejects line breaks, tabs and long runs of spaces inside a template variable.
  const value = text.replace(/\s+/g, " ").trim();
  if (value.length > MAX_TEMPLATE_TEXT) {
    throw new Error(`The first message to someone who has not written in the last 24 hours can have at most ${MAX_TEMPLATE_TEXT} characters`);
  }
  if (!isLive()) return `wamid.TEST-${randomUUID()}`;
  const res = await graph(`${env("WHATSAPP_PHONE_NUMBER_ID")}/messages`, {
    messaging_product: "whatsapp",
    to: waId,
    type: "template",
    template: {
      name: env("WHATSAPP_TEMPLATE_NAME"),
      language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
      components: [{ type: "body", parameters: [{ type: "text", text: value }] }],
    },
  });
  const id = res.messages?.[0]?.id;
  if (!id) throw new Error("WhatsApp did not return a message id");
  return id;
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
